use super::Store;
use crate::error::{AppError, AppResult};
use crate::model::{AppConfig, BalanceQuery, BalanceResult, ProviderKey};
use crate::secret::SecretStore;
use zeroize::{Zeroize, Zeroizing};

pub(crate) const ACCESS_PREFIX: &str = "__balance_access_";

pub(super) fn referenced_key_secrets(keys: &[ProviderKey]) -> std::collections::HashSet<String> {
    keys.iter()
        .flat_map(|key| {
            std::iter::once(key.id.clone())
                .chain(key.credential_ref.clone())
                .chain(
                    key.balance_query
                        .as_ref()
                        .and_then(|query| query.api_key_ref.clone()),
                )
                .chain(
                    key.balance_query
                        .as_ref()
                        .and_then(|query| query.access_token_ref.clone()),
                )
        })
        .collect()
}

pub(super) fn is_orphan(reference: &str, live: &std::collections::HashSet<String>) -> bool {
    !live.contains(reference)
        && (!crate::proxy::lan_guard::is_internal_secret_id(reference)
            || reference.starts_with(ACCESS_PREFIX))
}

pub(super) fn credential_id_from_config(keys: &[ProviderKey], key_id: &str) -> AppResult<String> {
    let mut current = key_id.to_owned();
    let mut seen = std::collections::HashSet::new();
    for _ in 0..=keys.len() {
        if !seen.insert(current.clone()) {
            return Err(AppError::Invalid("密钥引用形成循环，无法读取凭据".into()));
        }
        let Some(key) = keys.iter().find(|candidate| candidate.id == current) else {
            return if current == key_id {
                Ok(current)
            } else {
                Err(AppError::NotFound(format!("密钥引用目标不存在: {current}")))
            };
        };
        match key.credential_ref.as_deref().filter(|reference| !reference.trim().is_empty()) {
            Some(reference) => current = reference.to_owned(),
            None => return Ok(current),
        }
    }
    Err(AppError::Invalid("密钥引用层级过深，无法读取凭据".into()))
}

pub(super) fn protect_key(key: &mut ProviderKey, secrets: &mut SecretStore) -> AppResult<bool> {
    let Some(query) = key.balance_query.as_mut() else {
        return Ok(false);
    };
    let Some(token) = query.access_token.as_ref() else {
        return Ok(false);
    };
    let reference = if token.is_empty() {
        None
    } else if let Some(reference) = query.access_token_ref.as_ref().filter(|reference| {
        secrets
            .get(reference)
            .ok()
            .flatten()
            .is_some_and(|saved| saved.as_str() == token)
    }) {
        Some(reference.clone())
    } else {
        let reference = format!("{ACCESS_PREFIX}{}", uuid::Uuid::new_v4());
        secrets.set(&reference, token)?;
        Some(reference)
    };
    if let Some(token) = query.access_token.as_mut() {
        token.zeroize();
    }
    query.access_token = None;
    query.access_token_ref = reference;
    Ok(true)
}

pub(super) fn same_query(left: &ProviderKey, right: &ProviderKey) -> bool {
    left.base_url == right.base_url
        && left.protocol == right.protocol
        && left.balance_query == right.balance_query
}

pub(crate) struct Credentials {
    pub(crate) config: BalanceQuery,
    pub(crate) secret: Zeroizing<String>,
}

impl Store {
    /// 让每个 Key 的 `has_secret` 标记与密钥库实际内容对账，返回「标记有但实际没有」的条数。
    ///
    /// 导入后必做：文件不含密钥（或某条密钥写入失败）时，Key 的 `has_secret` 仍是导出机器上的
    /// `true`。若不对账，UI 显示「已配置密钥」而转发时报「密钥缺失」——正是
    /// [`crate::store`] 里反复防的那类「配置与实际不一致且用户无从察觉」。
    ///
    /// **主口令未解锁时直接跳过对账**（返回 0）。锁定态下 `get` 一律返回 Err，
    /// 若照常对账会把**每一条** `has_secret` 都判成 false 写盘 —— 解锁后 UI 说全都没密钥、
    /// 提示用户重录，而库里其实一条不少。这属于把「暂时读不到」误记成「确实没有」。
    pub fn reconcile_has_secret_flags(&self) -> AppResult<usize> {
        if self.secrets.read().is_locked() {
            tracing::info!("密钥库未解锁，跳过 has_secret 对账（避免把读不到误判成没有）");
            return Ok(0);
        }
        // 先在读锁下算出需要改的 id，避免在持配置写锁时再去拿密钥库读锁（降低锁序风险）。
        let ids: Vec<(String, bool)> = {
            let cfg = self.config.read();
            let guard = self.secrets.read();
            cfg.keys
                .iter()
                .map(|k| {
                    let reference = credential_id_from_config(&cfg.keys, &k.id)
                        .unwrap_or_else(|_| k.id.clone());
                    let actual = guard.get(&reference).ok().flatten().is_some();
                    (k.id.clone(), actual)
                })
                .collect()
        };
        let mut fixed = 0usize;
        self.mutate_and_persist(|cfg| {
            for (id, actual) in &ids {
                if let Some(k) = cfg.keys.iter_mut().find(|k| &k.id == id) {
                    if k.has_secret && !actual {
                        k.has_secret = false;
                        fixed += 1;
                    } else if !k.has_secret && *actual {
                        // 反向也修：库里有密钥却标记没有，会让 UI 提示用户重录（其实不必）。
                        k.has_secret = true;
                    }
                }
            }
            Ok(())
        })?;
        Ok(fixed)
    }

    pub(super) fn prepare_credential_ref(&self, key: &mut ProviderKey, was_linked: bool) -> AppResult<()> {
        if key.credential_ref.as_deref().is_some_and(|reference| reference.trim().is_empty()) {
            key.credential_ref = None;
        }
        if let Some(source) = key.credential_ref.as_deref().map(str::trim).filter(|id| !id.is_empty()) {
            if source == key.id {
                return Err(AppError::Invalid("不能把 Key 引用到自己".into()));
            }
            let mut prospective = self.config.read().keys.clone();
            if let Some(existing) = prospective.iter_mut().find(|candidate| candidate.id == key.id) {
                *existing = key.clone();
            } else {
                prospective.push(key.clone());
            }
            let source_key = prospective
                .iter()
                .find(|candidate| candidate.id == source)
                .ok_or_else(|| AppError::NotFound(format!("引用的 Key 不存在: {source}")))?;
            let source_has_secret = if self.secrets.read().is_locked() {
                source_key.has_secret
            } else {
                credential_id_from_config(&prospective, source)
                    .ok()
                    .and_then(|reference| self.secrets.read().get(&reference).ok().flatten())
                    .is_some()
            };
            if !source_has_secret {
                return Err(AppError::Invalid("引用的 Key 尚未配置密钥".into()));
            }
            credential_id_from_config(&prospective, source)?;
            key.credential_ref = Some(source.to_owned());
            key.has_secret = true;
        } else if was_linked {
            // A linked key has no local credential after linking. Unlinking it
            // therefore produces an explicit, empty credential state.
            key.credential_ref = None;
            let own_secret = !self.secrets.read().is_locked()
                && self.secrets.read().get(&key.id).ok().flatten().is_some();
            key.has_secret = own_secret;
        }
        Ok(())
    }

    pub(crate) fn migrate_balance_credentials(&self) -> AppResult<bool> {
        let vault = self.secrets.read();
        let mode = vault.master_state();
        let awaiting_password = mode.required && !mode.enabled && !vault.is_degraded();
        drop(vault);
        if mode.locked || awaiting_password
            || !self.config.read().keys.iter().any(|key| {
                key.balance_query
                    .as_ref()
                    .is_some_and(|query| query.access_token.is_some())
            })
        {
            return Ok(false);
        }
        self.mutate_and_persist(|config| {
            let mut secrets = self.secrets.write();
            let mut changed = false;
            for key in &mut config.keys {
                changed |= protect_key(key, &mut secrets)?;
            }
            Ok(changed)
        })
    }

    pub(crate) fn unlock_secrets(&self, password: &str) -> AppResult<()> {
        self.secrets.write().unlock(password)?;
        self.migrate_balance_credentials()?;
        Ok(())
    }

    pub(crate) fn save_credential(&self, reference: &str, secret: &str) -> AppResult<()> {
        self.change_credential(reference, |secrets| secrets.set(reference, secret))
    }

    pub(crate) fn mark_secret_present(&self, key_id: &str) -> AppResult<()> {
        let changed = self.mutate_and_persist_when(|config| {
            let Some(key) = config.keys.iter_mut().find(|key| key.id == key_id) else {
                return (false, false);
            };
            // Entering a new secret switches this key back to its own credential.
            // The vault write has already succeeded before this method is called.
            let changed = !key.has_secret || key.credential_ref.is_some();
            key.credential_ref = None;
            key.has_secret = true;
            (changed, changed)
        })?;
        if changed {
            if let Some(key) = self.get_key(key_id) {
                self.routing_runtime.invalidate_upstream(key.category_id);
            }
        }
        Ok(())
    }

    /// Resolve a ProviderKey's effective encrypted-secret entry. References may
    /// point to another referenced key, but cycles and missing targets are rejected.
    pub(crate) fn credential_id_for_key(&self, key_id: &str) -> AppResult<String> {
        let config = self.config.read();
        credential_id_from_config(&config.keys, key_id)
    }

    /// Read the effective secret for a ProviderKey, following credential_ref.
    pub(crate) fn secret_for_key(&self, key: &ProviderKey) -> AppResult<Option<zeroize::Zeroizing<String>>> {
        self.secret_for_key_id(&key.id)
    }

    pub(crate) fn secret_for_key_id(&self, key_id: &str) -> AppResult<Option<zeroize::Zeroizing<String>>> {
        let reference = self.credential_id_for_key(key_id)?;
        self.secret_for(&reference)
    }

    /// Set or clear a shared credential reference. Clearing leaves the key without
    /// a credential until the user enters a new one, so a stale local secret is
    /// never silently reused.
    pub(crate) fn set_credential_ref(&self, key_id: &str, source_id: Option<&str>) -> AppResult<()> {
        let source_id = source_id.map(str::trim).filter(|id| !id.is_empty());
        if source_id == Some(key_id) {
            return Err(AppError::Invalid("不能把 Key 引用到自己".into()));
        }
        if let Some(source) = source_id {
            let mut prospective = self.config.read().keys.clone();
            let target = prospective
                .iter_mut()
                .find(|candidate| candidate.id == key_id)
                .ok_or_else(|| AppError::NotFound(key_id.into()))?;
            target.credential_ref = Some(source.to_owned());
            let reference = credential_id_from_config(&prospective, source)?;
            self.secret_for(&reference)?
                .ok_or_else(|| AppError::Invalid("引用的 Key 没有可读取的密钥".into()))?;
        }
        self.get_key(key_id)
            .ok_or_else(|| AppError::NotFound(key_id.into()))?;
        self.mutate_and_persist(|config| {
            let Some(key) = config.keys.iter_mut().find(|key| key.id == key_id) else {
                return Err(AppError::NotFound(key_id.into()));
            };
            key.credential_ref = source_id.map(str::to_owned);
            key.has_secret = source_id.is_some();
            Ok(())
        })?;
        if let Some(key) = self.get_key(key_id) {
            self.routing_runtime.invalidate_upstream(key.category_id);
        }
        // Config is committed first. A failed cleanup leaves a harmless orphan
        // that can be removed from the vault settings page. Clearing a reference
        // also removes any stale local credential instead of silently reviving it.
        if let Err(error) = self.remove_credential(key_id) {
            tracing::warn!("切换密钥来源后清理旧凭据失败: {error}");
        }
        Ok(())
    }

    pub(crate) fn remove_credential(&self, reference: &str) -> AppResult<()> {
        self.change_credential(reference, |secrets| secrets.remove(reference))
    }

    fn change_credential(
        &self,
        reference: &str,
        change: impl FnOnce(&mut SecretStore) -> AppResult<()>,
    ) -> AppResult<()> {
        let _edit = self.routing_runtime.edit.lock();
        let mut config = self.config.write();
        let mut secrets = self.secrets.write();
        let previous = secrets.get(reference).ok();
        change(&mut secrets)?;
        if previous.is_none() || previous != secrets.get(reference).ok() {
            let dependent_categories: Vec<_> = config
                .keys
                .iter()
                .filter(|key| {
                    key.id == reference
                        || credential_id_from_config(&config.keys, &key.id)
                            .ok()
                            .as_deref()
                            == Some(reference)
                })
                .map(|key| key.category_id)
                .collect();
            for category in dependent_categories {
                self.routing_runtime.invalidate_upstream(category);
            }
        }
        for key in &mut config.keys {
            if key.balance_query.as_ref().is_some_and(|query| {
                query.api_key_ref.as_deref().unwrap_or(&key.id) == reference
                    || query.access_token_ref.as_deref() == Some(reference)
            }) {
                key.cached_balance = None;
            }
        }
        Ok(())
    }

    pub(crate) fn balance_credentials(&self, key: &ProviderKey) -> AppResult<Credentials> {
        let mut config = key
            .balance_query
            .clone()
            .ok_or_else(|| AppError::Invalid("该 Key 未配置余额查询".into()))?;
        if self.secrets.read().is_locked() {
            return Err(AppError::Invalid("密钥库已锁定，请先用主口令解锁".into()));
        }
        let secret = match config.api_key_ref.as_deref() {
            Some(reference) => self.secret_for_key_id(reference)?,
            None => self.secret_for_key(key)?,
        }
            .ok_or_else(|| AppError::Invalid("未配置密钥".into()))?;
        if let Some(reference) = config.access_token_ref.as_deref() {
            let secrets = self.secrets.read();
            config.access_token = Some(
                secrets
                    .get(reference)?
                    .ok_or_else(|| AppError::Invalid("未配置余额 Access Token，请重新录入".into()))?
                    .to_string(),
            );
        }
        Ok(Credentials { config, secret })
    }

    pub(crate) fn commit_balance_result(
        &self,
        original: &ProviderKey,
        credentials: &Credentials,
        result: &BalanceResult,
    ) -> AppResult<Option<bool>> {
        let commit = |config: &mut AppConfig| {
            let reference = credentials
                .config
                .api_key_ref
                .as_deref()
                .unwrap_or(&original.id);
            let resolved_reference = credential_id_from_config(&config.keys, reference)
                .unwrap_or_else(|_| reference.to_owned());
            let Some(current) = config.keys.iter_mut().find(|key| key.id == original.id) else {
                return (None, false);
            };
            if !same_query(current, original) {
                return (None, false);
            }
            let secrets = self.secrets.read();
            if !secrets
                .get(&resolved_reference)
                .ok()
                .flatten()
                .is_some_and(|secret| secret.as_str() == credentials.secret.as_str())
            {
                return (None, false);
            }
            if let Some(reference) = credentials.config.access_token_ref.as_deref() {
                if !secrets.get(reference).ok().flatten().is_some_and(|token| {
                    Some(token.as_str()) == credentials.config.access_token.as_deref()
                }) {
                    return (None, false);
                }
            }
            let mut changed = false;
            if let (Some(template), Some(query)) = (
                &result.resolved_url_template,
                current.balance_query.as_mut(),
            ) {
                if query.url != *template {
                    query.url = template.clone();
                    changed = true;
                }
            }
            current.cached_balance = Some(result.clone());
            (Some(changed), changed)
        };
        if result.resolved_url_template.is_some() {
            self.mutate_and_persist_when(commit)
        } else {
            Ok(commit(&mut self.config.write()).0)
        }
    }

    #[cfg(test)]
    pub fn update_balance_cache(&self, key_id: &str, result: BalanceResult) -> AppResult<()> {
        if let Some(key) = self
            .config
            .write()
            .keys
            .iter_mut()
            .find(|key| key.id == key_id)
        {
            key.cached_balance = Some(result);
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn set_balance_query_url(&self, key_id: &str, template: &str) -> AppResult<bool> {
        self.mutate_and_persist_when(|config| {
            let Some(key) = config.keys.iter_mut().find(|key| key.id == key_id) else {
                return (false, false);
            };
            let Some(query) = key.balance_query.as_mut() else {
                return (false, false);
            };
            if query.url == template {
                return (false, false);
            }
            query.url = template.to_owned();
            key.cached_balance = None;
            (true, true)
        })
    }

    pub fn get_balance_cache(&self, key_id: &str) -> Option<BalanceResult> {
        let config = self.config.read();
        let key = config.keys.iter().find(|key| key.id == key_id)?;
        let cached = key.cached_balance.as_ref()?;
        let interval = key
            .balance_query
            .as_ref()
            .map(|query| query.auto_interval_min)
            .unwrap_or(0);
        let lifetime = if interval > 0 {
            i64::from(interval) * 60 * 9 / 10
        } else {
            5 * 60
        };
        let age = (jiff::Timestamp::now().as_millisecond() - cached.queried_at) / 1000;
        (age >= 0 && age < lifetime).then(|| cached.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::tests::credential_store;

    fn configured(store: &Store) -> ProviderKey {
        let key = store
            .upsert_key(ProviderKey {
                id: "balance-owner".into(),
                balance_query: Some(BalanceQuery {
                    access_token: Some("panel-secret".into()),
                    ..Default::default()
                }),
                ..Default::default()
            })
            .unwrap();
        store.save_credential(&key.id, "api-secret").unwrap();
        key
    }

    fn result() -> BalanceResult {
        BalanceResult {
            ok: true,
            remaining: Some(0.0),
            queried_at: jiff::Timestamp::now().as_millisecond(),
            ..BalanceResult::failed("")
        }
    }

    #[test]
    fn panel_tokens_are_encrypted_and_can_be_replaced_or_cleared() {
        let (store, directory) = credential_store("balance_secrets");
        let mut key = configured(&store);
        let reference = key
            .balance_query
            .as_ref()
            .unwrap()
            .access_token_ref
            .clone()
            .unwrap();
        assert!(key.balance_query.as_ref().unwrap().access_token.is_none());
        assert_eq!(
            store
                .secrets
                .read()
                .get(&reference)
                .unwrap()
                .unwrap()
                .as_str(),
            "panel-secret"
        );
        assert!(!std::fs::read_to_string(directory.join("config.json"))
            .unwrap()
            .contains("panel-secret"));
        assert!(!std::fs::read_to_string(directory.join("secrets.enc"))
            .unwrap()
            .contains("panel-secret"));
        key.balance_query.as_mut().unwrap().access_token = Some("replacement".into());
        key = store.upsert_key(key).unwrap();
        assert_ne!(
            key.balance_query
                .as_ref()
                .unwrap()
                .access_token_ref
                .as_deref(),
            Some(reference.as_str())
        );
        assert_eq!(
            store
                .balance_credentials(&key)
                .unwrap()
                .config
                .access_token
                .as_deref(),
            Some("replacement")
        );
        key.balance_query.as_mut().unwrap().access_token = Some(String::new());
        key = store.upsert_key(key).unwrap();
        assert!(key
            .balance_query
            .as_ref()
            .unwrap()
            .access_token_ref
            .is_none());
    }

    #[test]
    fn cache_survives_metadata_edits_but_not_query_or_secret_edits() {
        let (store, _) = credential_store("balance_invalidation");
        let mut key = configured(&store);
        store.update_balance_cache(&key.id, result()).unwrap();
        key.name = "renamed".into();
        key = store.upsert_key(key).unwrap();
        assert!(store.get_balance_cache(&key.id).is_some());
        key.base_url = "https://changed.example".into();
        key = store.upsert_key(key).unwrap();
        assert!(store.get_balance_cache(&key.id).is_none());
        store.update_balance_cache(&key.id, result()).unwrap();
        store.save_credential(&key.id, "new-api-secret").unwrap();
        assert!(store.get_balance_cache(&key.id).is_none());
    }

    #[test]
    fn shared_credentials_invalidate_all_dependent_balances() {
        let (store, _) = credential_store("balance_shared_secret");
        let key = configured(&store);
        let mut dependent = key.clone();
        dependent.id = "balance-dependent".into();
        dependent.balance_query.as_mut().unwrap().api_key_ref = Some(key.id.clone());
        store.upsert_key(dependent.clone()).unwrap();
        for candidate in [&key, &dependent] {
            store.update_balance_cache(&candidate.id, result()).unwrap();
        }
        store.save_credential(&key.id, "changed").unwrap();
        for candidate in [&key, &dependent] {
            assert!(store.get_balance_cache(&candidate.id).is_none());
        }
    }

    #[test]
    fn old_queries_cannot_restore_cache_or_overwrite_a_new_url() {
        let (store, _) = credential_store("balance_stale");
        let key = configured(&store);
        let credentials = store.balance_credentials(&key).unwrap();
        let mut stale = result();
        stale.resolved_url_template = Some("{{origin}}/old-probe".into());
        let mut updated = key.clone();
        updated.balance_query.as_mut().unwrap().url = "{{origin}}/new-url".into();
        store.upsert_key(updated).unwrap();
        assert_eq!(
            store
                .commit_balance_result(&key, &credentials, &stale)
                .unwrap(),
            None
        );
        assert!(store.get_balance_cache(&key.id).is_none());
        assert_eq!(
            store.get_key(&key.id).unwrap().balance_query.unwrap().url,
            "{{origin}}/new-url"
        );
        let current = store.get_key(&key.id).unwrap();
        let credentials = store.balance_credentials(&current).unwrap();
        store
            .save_credential(&key.id, "changed-during-request")
            .unwrap();
        assert_eq!(
            store
                .commit_balance_result(&current, &credentials, &stale)
                .unwrap(),
            None
        );
    }

    #[test]
    fn unreferenced_panel_tokens_can_be_pruned_without_removing_the_current_token() {
        let (store, _) = credential_store("balance_token_cleanup");
        let mut key = configured(&store);
        let previous = key
            .balance_query
            .as_ref()
            .unwrap()
            .access_token_ref
            .clone()
            .unwrap();
        key.balance_query.as_mut().unwrap().access_token = Some("replacement".into());
        let current = store
            .upsert_key(key)
            .unwrap()
            .balance_query
            .unwrap()
            .access_token_ref
            .unwrap();
        assert_eq!(store.count_orphan_secrets(), 1);
        assert_eq!(store.prune_orphan_secrets(), 1);
        assert!(store.secrets.read().get(&previous).unwrap().is_none());
        assert_eq!(
            store
                .secrets
                .read()
                .get(&current)
                .unwrap()
                .unwrap()
                .as_str(),
            "replacement"
        );
    }

    #[test]
    fn failed_configuration_write_preserves_the_original_encrypted_token() {
        let (store, directory) = credential_store("balance_failed_write");
        let mut key = configured(&store);
        let previous = key.balance_query.as_ref().unwrap().access_token_ref.clone();
        std::fs::remove_file(directory.join("config.json")).unwrap();
        std::fs::create_dir(directory.join("config.json")).unwrap();
        key.balance_query.as_mut().unwrap().access_token = Some("replacement".into());
        assert!(store.upsert_key(key).is_err());
        let actual = store.get_key("balance-owner").unwrap();
        assert_eq!(
            actual.balance_query.as_ref().unwrap().access_token_ref,
            previous
        );
        assert_eq!(
            store
                .balance_credentials(&actual)
                .unwrap()
                .config
                .access_token
                .as_deref(),
            Some("panel-secret")
        );
    }

    #[test]
    fn removing_a_shared_api_credential_clears_dependent_balances() {
        let (store, _) = credential_store("balance_remove_credential");
        let mut key = configured(&store);
        key.balance_query.as_mut().unwrap().api_key_ref = Some("shared-credential".into());
        let key = store.upsert_key(key).unwrap();
        store
            .save_credential("shared-credential", "shared-value")
            .unwrap();
        store.update_balance_cache(&key.id, result()).unwrap();
        store.remove_credential("shared-credential").unwrap();
        assert!(store.get_balance_cache(&key.id).is_none());
    }

    #[test]
    fn provider_keys_can_reuse_a_credential_without_sharing_runtime_config() {
        let (store, _) = credential_store("provider_credential_ref");
        let source = ProviderKey {
            id: "source-key".into(),
            category_id: crate::model::CategoryType::Pi,
            has_secret: true,
            ..Default::default()
        };
        let target = ProviderKey {
            id: "target-key".into(),
            category_id: crate::model::CategoryType::Hermes,
            ..Default::default()
        };
        store.upsert_key(source.clone()).unwrap();
        store.upsert_key(target).unwrap();
        store.save_credential(&source.id, "shared-secret").unwrap();

        store.set_credential_ref("target-key", Some("source-key")).unwrap();
        let linked = store.get_key("target-key").unwrap();
        assert_eq!(linked.credential_ref.as_deref(), Some("source-key"));
        assert!(linked.has_secret);
        assert_eq!(store.secret_for_key(&linked).unwrap().unwrap().as_str(), "shared-secret");
        assert!(store.secrets.read().get("target-key").unwrap().is_none());

        store.save_credential("source-key", "rotated-secret").unwrap();
        assert_eq!(
            store.secret_for_key(&store.get_key("target-key").unwrap()).unwrap().unwrap().as_str(),
            "rotated-secret"
        );
        assert!(store.delete_key("source-key").is_err(), "被引用的来源 Key 不得删除");

        store.set_credential_ref("target-key", None).unwrap();
        assert!(!store.get_key("target-key").unwrap().has_secret);
        store.delete_key("source-key").unwrap();
    }
}
