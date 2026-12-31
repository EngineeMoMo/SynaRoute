use super::{catalog, config::{invalid, is_auto_id, RoutingConfig, Settings}, hash_bytes, library::{Catalog, Entry, Workspace}, Store};
use crate::{error::AppResult, model::{AppConfig, CategoryType, KeyParams, ModelInfo, ModelMapping, Protocol}, skills::files::check_ancestors};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};

const LIMIT: u64 = 8 * 1024 * 1024;
const KEEP: usize = 12;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct KeySettings {
    id: String,
    category: CategoryType,
    protocol: Protocol,
    priority: i32,
    enabled: bool,
    params: KeyParams,
    models: Vec<ModelInfo>,
    mappings: Vec<ModelMapping>,
    default_model: Option<String>,
    budget: Option<f64>,
    multiplier: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Snapshot {
    format: String,
    keys: Vec<KeySettings>,
    routing: Settings,
    library: Resources,
}

#[derive(Serialize, Deserialize)]
struct Resources { entries: Vec<Entry>, workspaces: Vec<Workspace> }

pub fn migrate_gemini(config: &mut AppConfig) -> bool {
    let RoutingConfig::Known(settings) = &mut config.routing else { return false; };
    if settings.version != 1 { return false; }
    let mut changed = false;
    for key in &mut config.keys {
        if let Some(profile) = settings.categories.get_mut(&key.category_id).and_then(|policy| policy.advanced.profiles.get_mut(&key.id)) {
            if profile.gemini && key.protocol == Protocol::OpenaiChat {
                key.protocol = Protocol::Gemini;
                profile.gemini = false;
                changed = true;
            }
        }
    }
    if changed { settings.revision = settings.revision.saturating_add(1); }
    changed
}

fn capture(store: &Store) -> AppResult<Snapshot> {
    let mut routing = super::settings(store)?;
    for policy in routing.categories.values_mut() {
        policy.privacy.terms_secret = None;
        policy.privacy.term_count = 0;
    }
    let keys = store.config.read().keys.iter().map(|key| KeySettings {
        id: key.id.clone(), category: key.category_id, protocol: key.protocol, priority: key.priority,
        enabled: key.enabled, params: key.params.clone(), models: key.models.clone(), mappings: key.mappings.clone(),
        default_model: key.default_model.clone(), budget: key.budget_usd, multiplier: key.cost_multiplier.clone(),
    }).collect();
    let catalog = store.routing_runtime.library.catalog()?;
    Ok(Snapshot { format: "synaroute-history-v1".into(), keys, routing, library: Resources { entries: catalog.entries, workspaces: catalog.workspaces } })
}

fn directory(store: &Store) -> PathBuf { store.config_path.with_file_name("local-history") }

fn snapshot_name(name: &str) -> bool {
    let Some(stem) = name.strip_prefix("sr-").and_then(|value| value.strip_suffix(".snap")) else { return false; };
    let mut parts = stem.splitn(3, '-');
    let (Some(time), Some(reason), Some(id)) = (parts.next(), parts.next(), parts.next()) else { return false; };
    time.len() == 13 && time.bytes().all(|byte| byte.is_ascii_digit())
        && matches!(reason, "keys" | "routing" | "library" | "scene" | "upgrade" | "import" | "manual" | "rollback")
        && uuid::Uuid::parse_str(id).is_ok_and(|value| value.get_version_num() == 4 && value.to_string() == id)
}

fn list(store: &Store) -> AppResult<Vec<String>> {
    let folder = directory(store);
    check_ancestors(&folder)?;
    if !folder.try_exists()? { return Ok(Vec::new()); }
    let mut names = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type()?.is_file() && snapshot_name(&name) { names.push(name); }
    }
    names.sort_unstable_by(|first, second| second.cmp(first));
    Ok(names)
}

fn write_snapshot(store: &Store, reason: &str, snapshot: &Snapshot) -> AppResult<PathBuf> {
    let folder = directory(store);
    check_ancestors(&folder)?;
    fs::create_dir_all(&folder)?;
    let latest = list(store)?.first().and_then(|name| name.split('-').nth(1)?.parse::<i64>().ok()).unwrap_or_default();
    let time = super::insights::now_ms().max(latest + 1);
    let name = format!("sr-{time}-{reason}-{}.snap", uuid::Uuid::new_v4());
    if !snapshot_name(&name) { return Err(invalid("快照名称无效")); }
    let bytes = zeroize::Zeroizing::new(serde_json::to_vec(snapshot)?);
    if bytes.len() > LIMIT as usize / 2 { return Err(invalid("快照超过 4 MiB")); }
    let sealed = store.secrets.read().seal_history(&bytes)?;
    let path = folder.join(name);
    crate::secret::atomic_write(&path, &sealed)?;
    Ok(path)
}

fn prune(store: &Store) -> AppResult<()> {
    let folder = directory(store);
    for old in list(store)?.into_iter().skip(KEEP) {
        fs::remove_file(folder.join(old))?;
    }
    store.routing_runtime.history_failed.store(false, std::sync::atomic::Ordering::Release);
    Ok(())
}

fn save(store: &Store, reason: &str, snapshot: &Snapshot) -> AppResult<()> {
    write_snapshot(store, reason, snapshot)?;
    prune(store)
}

pub fn automatic(store: &Store, reason: &str) {
    let _edit = store.routing_runtime.edit.lock();
    if capture(store).and_then(|snapshot| save(store, reason, &snapshot)).is_err() {
        store.routing_runtime.history_failed.store(true, std::sync::atomic::Ordering::Release);
        tracing::warn!("无法创建本地加密快照；请检查密钥库和数据目录");
    }
}

fn load(store: &Store, name: &str) -> AppResult<Snapshot> {
    if !list(store)?.iter().any(|item| item == name) { return Err(invalid("快照不存在或已过期")); }
    read_snapshot(store, name)
}

fn read_snapshot(store: &Store, name: &str) -> AppResult<Snapshot> {
    let path = directory(store).join(name);
    check_ancestors(&path)?;
    let metadata = fs::symlink_metadata(&path)?;
    if !metadata.is_file() || metadata.len() > LIMIT { return Err(invalid("快照文件无效")); }
    let bytes = store.secrets.read().open_history(&fs::read(path)?)?;
    if bytes.len() > LIMIT as usize / 2 { return Err(invalid("快照超过 4 MiB")); }
    let snapshot: Snapshot = serde_json::from_slice(&bytes)?;
    if snapshot.format != "synaroute-history-v1" || snapshot.routing.version != 1 || snapshot.routing.scenes.len() > 32 { return Err(invalid("快照版本不支持或场景过多")); }
    Ok(snapshot)
}

enum Restore {
    Library(Catalog),
    Keys(Vec<(usize, KeySettings)>),
    Routing(Box<Settings>),
}

fn prepare_restore(store: &Store, scope: &str, mut target: Snapshot) -> AppResult<Restore> {
    match scope {
        "library" => {
            let mut catalog = store.routing_runtime.library.catalog()?;
            catalog.entries = target.library.entries;
            catalog.workspaces = target.library.workspaces;
            catalog.validate()?;
            Ok(Restore::Library(catalog))
        }
        "keys" => {
            let config = store.config.read();
            if target.keys.len() != config.keys.len() { return Err(invalid("Key 清单已变化，无法覆盖。不会重建已删除的 Key")); }
            let mut keys = Vec::with_capacity(target.keys.len());
            for item in target.keys {
                let index = config.keys.iter().position(|key| key.id == item.id && key.category_id == item.category && key.protocol == item.protocol)
                    .ok_or_else(|| invalid("Key 或协议已变化，不能恢复"))?;
                keys.push((index, item));
            }
            Ok(Restore::Keys(keys))
        }
        "routing" => {
            let config = store.config.read();
            let current = config.routing.settings()?;
            for (category, previous) in &current.categories {
                if previous.privacy.term_count > 0 {
                    let policy = target.routing.categories.entry(*category).or_default();
                    policy.privacy.terms_secret.clone_from(&previous.privacy.terms_secret);
                    policy.privacy.term_count = previous.privacy.term_count;
                }
            }
            for (category, policy) in &target.routing.categories {
                policy.validate()?;
                policy.advanced.validate_targets(&config.keys, *category)?;
                let keys: Vec<_> = config.keys.iter().filter(|key| key.category_id == *category).cloned().collect();
                if let Some(problem) = policy.issues(&keys).first() { return Err(invalid(problem)); }
            }
            for (category, model) in &config.settings.active_models {
                if is_auto_id(model) && catalog::resolve_group(catalog::groups(&target.routing, *category), model).is_none() {
                    return Err(invalid(&format!("恢复后 {} 的当前自动路由入口将不可用，请先切换模型", category.as_str())));
                }
            }
            for scene in &target.routing.scenes { scene.validate()?; }
            target.routing.revision = current.revision.saturating_add(1);
            Ok(Restore::Routing(Box::new(target.routing)))
        }
        _ => Err(invalid("未知恢复范围")),
    }
}

fn restore(store: &Store, change: Restore) -> AppResult<()> {
    match change {
        Restore::Library(catalog) => return store.routing_runtime.library.save(catalog).map(|_| ()),
        Restore::Routing(routing) => store.mutate_and_persist(|config| {
            config.routing = RoutingConfig::Known(routing);
            Ok(())
        })?,
        Restore::Keys(keys) => store.mutate_and_persist(|config| {
            for (index, item) in keys {
                let key = &mut config.keys[index];
                key.priority = item.priority;
                key.enabled = item.enabled;
                key.models = item.models;
                key.params = item.params;
                key.mappings = item.mappings;
                key.default_model = item.default_model;
                key.budget_usd = item.budget;
                key.cost_multiplier = item.multiplier;
            }
            Ok(())
        })?,
    }
    crate::portable::config::reset_runtime(store);
    Ok(())
}

fn run(store: &Store, action: &str, name: &str, scope: &str, expected: &str) -> AppResult<Value> {
    let _edit = store.routing_runtime.edit.lock();
    if action == "status" { return Ok(json!(store.routing_runtime.history_failed.load(std::sync::atomic::Ordering::Acquire))); }
    if action == "memory" {
        if !super::library::identifier(name) { return Err(invalid("记忆编号无效")); }
        let mut versions = Vec::new();
        let mut skipped = 0;
        for file in list(store)?.into_iter().take(KEEP) {
            let Ok(snapshot) = read_snapshot(store, &file) else { skipped += 1; continue; };
            if let Some(entry) = snapshot.library.entries.into_iter().find(|item| item.id == name && item.kind == super::library::Kind::Memory) {
                let content = json!({"title": entry.title, "markdown": entry.markdown});
                if versions.last().is_none_or(|last: &Value| last["content"] != content) {
                    versions.push(json!({"name":file,"content":content}));
                }
            }
        }
        return Ok(json!({"versions":versions,"skipped":skipped}));
    }
    if action == "list" { return Ok(json!(list(store)?)); }
    let current = capture(store)?;
    if action == "save" {
        save(store, "manual", &current)?;
        return Ok(json!(list(store)?));
    }
    if !matches!(scope, "keys" | "routing" | "library") { return Err(invalid("未知快照类型")); }
    let target = load(store, name)?;
    let before = serde_json::to_value(&current)?[scope].take();
    let after = serde_json::to_value(&target)?[scope].take();
    let token = hash_bytes(&serde_json::to_vec(&(name, scope, &before, &after))?);
    let change = prepare_restore(store, scope, target)?;
    if action == "preview" { return Ok(json!({"before":before,"after":after,"token":token})); }
    if action != "restore" || expected != token { return Err(invalid("快照或当前配置已变化，请重新预览")); }
    let rollback = write_snapshot(store, "rollback", &current)?;
    if let Err(error) = restore(store, change) {
        if fs::remove_file(rollback).is_err() { tracing::warn!("恢复失败，未能清理临时回滚快照"); }
        return Err(error);
    }
    if prune(store).is_err() {
        store.routing_runtime.history_failed.store(true, std::sync::atomic::Ordering::Release);
        tracing::warn!("恢复已完成，未能清理过期快照");
    }
    Ok(json!(list(store)?))
}

#[tauri::command]
pub async fn config_history(state: tauri::State<'_, crate::AppState>, action: String, name: String, scope: String, expected: String) -> AppResult<Value> {
    let store = state.store.clone();
    tauri::async_runtime::spawn_blocking(move || run(&store, &action, &name, &scope, &expected)).await.map_err(|_| invalid("快照任务中断"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn failed_restore_at_capacity_preserves_every_snapshot_until_commit() {
        let root = tempfile::tempdir().unwrap();
        let store = Store::credential_fixture(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
        for _ in 0..KEEP { run(&store, "save", "", "", "").unwrap(); }
        let names = list(&store).unwrap();
        let oldest = names.last().unwrap();
        store.upsert_key(crate::model::ProviderKey { id: "later".into(), ..Default::default() }).unwrap();
        assert!(run(&store, "preview", oldest, "keys", "").is_err());
        assert_eq!(list(&store).unwrap(), names);
        let preview = run(&store, "preview", oldest, "library", "").unwrap();
        let token = preview["token"].as_str().unwrap();
        let blocked = root.path().join("agent-library.json");
        fs::create_dir(&blocked).unwrap();
        assert!(run(&store, "restore", oldest, "library", token).is_err());
        assert_eq!(list(&store).unwrap(), names);
        fs::remove_dir(blocked).unwrap();
        run(&store, "restore", oldest, "library", token).unwrap();
        let after = list(&store).unwrap();
        assert_eq!(after.len(), KEEP);
        assert!(after[0].contains("-rollback-") && !after.contains(oldest));
    }

    #[test]
    fn preview_and_restore_reject_a_missing_active_group_even_if_selected_after_preview() {
        use super::super::config::{CategoryPolicy, ModelRef, RouteGroup};
        let root = tempfile::tempdir().unwrap();
        let store = Store::credential_fixture(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
        let category = CategoryType::ClaudeCli;
        let key = crate::model::ProviderKey { id: "key".into(), category_id: category, enabled: true,
            models: vec![ModelInfo { real_name: "model".into(), source: "manual".into(), fetched_at: None, context_window: None, max_output_tokens: None }], ..Default::default() };
        store.upsert_key(key).unwrap();
        let saved = run(&store, "save", "", "", "").unwrap();
        let name = saved[0].as_str().unwrap();
        let group = RouteGroup { id: uuid::Uuid::new_v4().to_string(), name: "group".into(), default_model: "model".into(), enabled: true,
            judge: Some(ModelRef { key_id: "key".into(), model: "model".into() }), ..Default::default() };
        let model = group.model_id();
        super::super::save_policy(&store, category, CategoryPolicy { groups: vec![group], ..Default::default() }, None, 0).unwrap();
        let preview = run(&store, "preview", name, "routing", "").unwrap();
        store.set_active_model(category, &model).unwrap();
        let names = list(&store).unwrap();
        assert!(run(&store, "preview", name, "routing", "").is_err());
        assert!(run(&store, "restore", name, "routing", preview["token"].as_str().unwrap()).is_err());
        assert_eq!(list(&store).unwrap(), names);
        assert!(catalog::models(&store, category).contains(&model));
        store.set_active_model(category, "model").unwrap();
        run(&store, "restore", name, "routing", preview["token"].as_str().unwrap()).unwrap();
    }

    #[test]
    fn retention_only_prunes_our_files_and_rejects_unreadable_snapshots() {
        let root = tempfile::tempdir().unwrap();
        let store = Store::credential_fixture(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
        let folder = directory(&store);
        fs::create_dir_all(&folder).unwrap();
        let foreign = folder.join("sr-not-a-synaroute-backup.snap");
        fs::write(&foreign, "keep").unwrap();
        for _ in 0..KEEP + 2 { run(&store, "save", "", "", "").unwrap(); }
        let names = list(&store).unwrap();
        assert_eq!(names.len(), KEEP);
        assert_eq!(fs::read_to_string(foreign).unwrap(), "keep");
        fs::write(folder.join(&names[0]), "invalid").unwrap();
        assert!(run(&store, "preview", &names[0], "library", "").is_err());
        let mut wrong_version = capture(&store).unwrap();
        wrong_version.format = "unknown".into();
        save(&store, "manual", &wrong_version).unwrap();
        assert!(load(&store, &list(&store).unwrap()[0]).is_err());
        assert_eq!(run(&store, "memory", "example", "", "").unwrap()["skipped"], 2);
    }

    #[test]
    fn legacy_native_profile_migrates_once_and_preserves_limits() {
        let mut config = AppConfig::default();
        let key = crate::model::ProviderKey { id: "legacy".into(), protocol: Protocol::OpenaiChat, ..Default::default() };
        let mut settings = Settings::default();
        settings.categories.entry(key.category_id).or_default().advanced.profiles.insert(key.id.clone(), super::super::dispatch::Profile { gemini: true, hours: 24, capacity: 1000, ..Default::default() });
        config.routing = RoutingConfig::Known(Box::new(settings));
        config.keys.push(key);
        assert!(migrate_gemini(&mut config));
        assert!(!migrate_gemini(&mut config));
        let key = &config.keys[0];
        assert_eq!(key.protocol, Protocol::Gemini);
        let profile = &config.routing.settings().unwrap().categories[&key.category_id].advanced.profiles[&key.id];
        assert!(!profile.gemini && profile.capacity == 1000);
    }
    #[test]
    fn encrypted_history_excludes_headers_and_rejects_stale_restore() {
        let root = tempfile::tempdir().unwrap();
        let store = Store::credential_fixture(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
        let mut key = crate::model::ProviderKey { id: "route".into(), headers_json: Some("never-store".into()), enabled: true, ..Default::default() };
        store.upsert_key(key.clone()).unwrap();
        let saved = run(&store, "save", "", "", "").unwrap();
        let name = saved[0].as_str().unwrap();
        let preview = run(&store, "preview", name, "keys", "").unwrap();
        assert!(!preview.to_string().contains("never-store"));
        key.enabled = false;
        store.upsert_key(key).unwrap();
        assert!(run(&store, "restore", name, "keys", preview["token"].as_str().unwrap()).is_err());
        let preview = run(&store, "preview", name, "keys", "").unwrap();
        run(&store, "restore", name, "keys", preview["token"].as_str().unwrap()).unwrap();
        assert!(store.get_key("route").unwrap().enabled);
    }
}
