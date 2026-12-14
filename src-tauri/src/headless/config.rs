use crate::error::{AppError, AppResult};
use crate::model::{CategoryType, ModelInfo, Protocol, ProviderKey, Vendor};
use crate::store::Store;
use serde::Deserialize;
use std::{collections::HashSet, fs::File, io::Read, path::Path};
use zeroize::Zeroizing;

const CLIENT_FILE: &str = "client_token";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Provider {
    vendor: String,
    models: Vec<String>,
    secret_file: String,
    base_url: Option<String>,
    protocol: Option<Protocol>,
}

fn invalid(message: &str) -> AppError {
    AppError::Invalid(message.to_owned())
}

fn read_file(path: &Path, limit: u64) -> AppResult<Zeroizing<String>> {
    let file = File::open(path)
        .map_err(|err| AppError::Other(format!("cannot open {}: {err}", path.display())))?;
    if !file.metadata()?.is_file() {
        return Err(invalid("expected a regular file"));
    }
    let mut data = Zeroizing::new(String::new());
    file.take(limit + 1).read_to_string(&mut data)?;
    if data.len() as u64 > limit {
        return Err(invalid("input file exceeds size limit"));
    }
    Ok(data)
}

fn read_secret(directory: &Path, name: &str) -> AppResult<Zeroizing<String>> {
    if name.is_empty()
        || name.len() > 128
        || !name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err(invalid("secretFile must be a filename containing only letters, numbers, hyphens or underscores"));
    }
    let mut data = read_file(&directory.join(name), 8192)?;
    let length = data.trim_end_matches(['\r', '\n']).len();
    data.truncate(length);
    if data.is_empty() || !data.bytes().all(|byte| byte.is_ascii_graphic()) {
        return Err(invalid(
            "a secret must contain a single nonempty ASCII token",
        ));
    }
    Ok(data)
}

impl Provider {
    fn endpoint(&self, catalog: &[Vendor]) -> AppResult<(String, Protocol)> {
        if self.vendor == "custom" {
            let address = self
                .base_url
                .as_deref()
                .ok_or_else(|| invalid("custom provider requires baseUrl"))?;
            let url = url::Url::parse(address).map_err(|_| invalid("invalid custom baseUrl"))?;
            let loopback = matches!(url.host(), Some(url::Host::Domain("localhost")))
                || match url.host() {
                    Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
                    Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
                    _ => false,
                };
            if !url.has_host()
                || !url.username().is_empty()
                || url.password().is_some()
                || url.query().is_some()
                || url.fragment().is_some()
                || !(url.scheme() == "https" || url.scheme() == "http" && loopback)
            {
                return Err(invalid("custom baseUrl requires HTTPS (or loopback HTTP) without credentials, query or fragment"));
            }
            return Ok((
                url.as_str().trim_end_matches('/').to_owned(),
                self.protocol
                    .ok_or_else(|| invalid("custom provider requires protocol"))?,
            ));
        }
        if self.base_url.is_some() || self.protocol.is_some() {
            return Err(invalid("endpoint overrides require vendor=custom"));
        }
        let (endpoint, protocol) = catalog
            .iter()
            .find(|entry| entry.id == self.vendor)
            .map(|entry| (entry.default_base_url.as_str(), entry.default_protocol))
            .or_else(|| crate::vendors::retired::old_endpoint(&self.vendor))
            .ok_or_else(|| invalid("unknown vendor ID"))?;
        if endpoint.contains('{') {
            return Err(invalid(
                "this vendor requires a resource-specific endpoint; use custom",
            ));
        }
        Ok((endpoint.to_owned(), protocol))
    }
}

pub(super) fn load(store: &Store, path: &Path, secrets: &Path) -> AppResult<Zeroizing<String>> {
    let token = read_secret(secrets, CLIENT_FILE)?;
    if token.len() < 32 {
        return Err(invalid("client_token must contain at least 32 characters"));
    }
    let raw = read_file(path, 256 * 1024)?;
    let providers: Vec<Provider> = serde_json::from_str(&raw).map_err(|err| {
        invalid(&format!(
            "invalid provider configuration at line {}, column {}",
            err.line(),
            err.column()
        ))
    })?;
    if !(1..=64).contains(&providers.len()) {
        return Err(invalid("configure 1 to 64 providers"));
    }
    let catalog = store.list_vendors();
    for (index, provider) in providers.into_iter().enumerate() {
        let (base_url, protocol) = provider.endpoint(&catalog)?;
        if provider.secret_file == CLIENT_FILE {
            return Err(invalid("client_token cannot be an upstream credential"));
        }
        let credential = read_secret(secrets, &provider.secret_file)?;
        if credential.as_str() == token.as_str() {
            return Err(invalid("client and upstream tokens must differ"));
        }
        let mut seen = HashSet::new();
        if !(1..=128).contains(&provider.models.len())
            || !provider.models.iter().all(|name| {
                !name.is_empty()
                    && name.len() <= 256
                    && name.bytes().all(|byte| byte.is_ascii_graphic())
                    && seen.insert(name)
            })
        {
            return Err(invalid(
                "provide 1 to 128 distinct nonempty model IDs per provider",
            ));
        }
        let models = provider
            .models
            .into_iter()
            .map(|real_name| ModelInfo {
                real_name,
                source: "manual".into(),
                fetched_at: None,
                context_window: None,
                max_output_tokens: None,
            })
            .collect();
        let key = crate::service::save_key(
            store,
            ProviderKey {
                id: crate::store::new_key_id(),
                name: format!("{}-{}", provider.vendor, index + 1),
                category_id: CategoryType::Codex,
                vendor: provider.vendor,
                protocol,
                credential_ref: None,
                base_url,
                models,
                priority: index as i32,
                enabled: true,
                has_secret: false,
                allow_in_aggregate: false,
                headers_json: None,
                params: Default::default(),
                mappings: vec![],
                default_model: None,
                allow_named_model_fallback: false,
                tier_haiku: None,
                tier_sonnet: None,
                tier_opus: None,
                tier_fable: None,
                health: Default::default(),
                balance_query: None,
                cached_balance: None,
                cost_multiplier: None,
                budget_usd: None,
                icon: None,
            },
        )?;
        crate::service::save_secret(store, &key.id, &credential)?;
    }
    Ok(token)
}
