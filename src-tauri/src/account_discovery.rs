//! Read-only discovery of locally authenticated Claude Code and Codex accounts.
//!
//! This module deliberately has a narrow boundary. It reads only the two clients' documented
//! local auth files, never walks a directory, never invokes a helper process, and never returns
//! token material. Discovery is explicit from the UI and can be disabled in settings or for one
//! process with `SYNAROUTE_DISABLE_ACCOUNT_DISCOVERY=1`.

use crate::store::Store;
use base64::{engine::general_purpose, Engine as _};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{collections::{BTreeMap, BTreeSet}, fs, path::PathBuf};
use zeroize::Zeroizing;

const MAX_AUTH_FILE_BYTES: u64 = 2 * 1024 * 1024;
const DISABLE_ENV: &str = "SYNAROUTE_DISABLE_ACCOUNT_DISCOVERY";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountDiscoveryResult {
    pub enabled: bool,
    pub disabled_by_environment: bool,
    pub accounts: Vec<DiscoveredAccount>,
    pub sources: Vec<DiscoverySource>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredAccount {
    /// A stable local identifier derived from non-secret account metadata.
    pub id: String,
    pub provider: String,
    pub email: Option<String>,
    pub subscription_type: Option<String>,
    pub expires_at: Option<String>,
    /// Stable source id for UI copy and future routing rules.
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverySource {
    pub source: String,
    pub status: SourceStatus,
    pub account_count: usize,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceStatus {
    Found,
    Missing,
    Unreadable,
}

#[derive(Debug, Clone, Copy)]
enum Provider {
    Claude,
    Codex,
}

impl Provider {
    fn wire_name(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
        }
    }
}

#[derive(Debug, Clone)]
struct Candidate {
    provider: Provider,
    source: &'static str,
    path: PathBuf,
}

pub fn discover(store: &Store) -> AccountDiscoveryResult {
    let enabled = store.get_settings().account_discovery_enabled;
    let disabled_by_environment = env_disables_discovery();
    if !enabled || disabled_by_environment {
        return AccountDiscoveryResult {
            enabled,
            disabled_by_environment,
            accounts: Vec::new(),
            sources: Vec::new(),
        };
    }

    discover_candidates(candidates())
}

fn env_disables_discovery() -> bool {
    matches!(
        std::env::var(DISABLE_ENV).ok().as_deref().map(str::trim),
        Some("1" | "true" | "TRUE" | "yes" | "YES")
    )
}

fn candidates() -> Vec<Candidate> {
    let Some(home) = dirs::home_dir() else { return Vec::new(); };
    let mut result = vec![
        Candidate {
            provider: Provider::Claude,
            source: "claude_code_credentials",
            path: home.join(".claude").join(".credentials.json"),
        },
        Candidate {
            provider: Provider::Claude,
            source: "claude_code_credentials_legacy",
            path: home.join(".claude").join("credentials.json"),
        },
    ];

    let codex_home = match std::env::var_os("CODEX_HOME") {
        Some(raw) if !raw.is_empty() => {
            let path = PathBuf::from(raw);
            path.is_absolute().then_some(path)
        }
        None => Some(home.join(".codex")),
        Some(_) => None,
    };
    if let Some(codex_home) = codex_home {
        result.push(Candidate {
            provider: Provider::Codex,
            source: "codex_auth",
            path: codex_home.join("auth.json"),
        });
    }
    result
}

fn discover_candidates(candidates: Vec<Candidate>) -> AccountDiscoveryResult {
    let mut seen_paths = BTreeSet::new();
    let mut sources = Vec::new();
    let mut accounts = BTreeMap::new();

    for candidate in candidates {
        if !seen_paths.insert(candidate.path.clone()) {
            continue;
        }
        if !candidate.path.exists() {
            sources.push(DiscoverySource {
                source: candidate.source.into(),
                status: SourceStatus::Missing,
                account_count: 0,
            });
            continue;
        }

        let parsed = read_json(&candidate.path).and_then(|value| parse_account(candidate.provider, candidate.source, &value));
        match parsed {
            Ok(Some(account)) => {
                let id = account.id.clone();
                accounts.entry(id).or_insert(account);
                sources.push(DiscoverySource {
                    source: candidate.source.into(),
                    status: SourceStatus::Found,
                    account_count: 1,
                });
            }
            Ok(None) | Err(()) => sources.push(DiscoverySource {
                source: candidate.source.into(),
                status: SourceStatus::Unreadable,
                account_count: 0,
            }),
        }
    }

    AccountDiscoveryResult {
        enabled: true,
        disabled_by_environment: false,
        accounts: accounts.into_values().collect(),
        sources,
    }
}

fn read_json(path: &PathBuf) -> Result<Value, ()> {
    let metadata = fs::metadata(path).map_err(|_| ())?;
    if !metadata.is_file() || metadata.len() > MAX_AUTH_FILE_BYTES {
        return Err(());
    }
    let bytes = Zeroizing::new(fs::read(path).map_err(|_| ())?);
    serde_json::from_slice(&bytes).map_err(|_| ())
}

fn parse_account(provider: Provider, source: &str, root: &Value) -> Result<Option<DiscoveredAccount>, ()> {
    match provider {
        Provider::Claude => parse_claude_account(source, root),
        Provider::Codex => parse_codex_account(source, root),
    }
}

fn parse_claude_account(source: &str, root: &Value) -> Result<Option<DiscoveredAccount>, ()> {
    let oauth = root.get("claudeAiOauth").or_else(|| root.get("oauth"));
    let Some(oauth) = oauth else { return Ok(None); };
    if !has_auth_value(oauth, &["accessToken", "access_token", "refreshToken", "refresh_token"]) {
        return Ok(None);
    }

    let email = pick_string(root, &[
        &["claudeAiOauth", "email"],
        &["oauth", "email"],
        &["email"],
    ]);
    let subscription_type = pick_string(root, &[
        &["claudeAiOauth", "subscriptionType"],
        &["oauth", "subscriptionType"],
        &["subscriptionType"],
        &["claudeAiOauth", "rateLimitTier"],
    ]);
    let expires_at = pick_timestamp(root, &[
        &["claudeAiOauth", "expiresAt"],
        &["oauth", "expiresAt"],
        &["expiresAt"],
    ]);
    let identity = pick_string(root, &[
        &["claudeAiOauth", "accountId"],
        &["claudeAiOauth", "account_id"],
        &["claudeAiOauth", "subject"],
        &["email"],
    ]).unwrap_or_else(|| source.to_owned());

    Ok(Some(DiscoveredAccount {
        id: stable_id(Provider::Claude.wire_name(), source, &identity),
        provider: Provider::Claude.wire_name().into(),
        email,
        subscription_type,
        expires_at,
        source: source.into(),
    }))
}

fn parse_codex_account(source: &str, root: &Value) -> Result<Option<DiscoveredAccount>, ()> {
    let tokens = root.get("tokens");
    let Some(tokens) = tokens else { return Ok(None); };
    if !has_auth_value(tokens, &["access_token", "accessToken", "refresh_token", "refreshToken", "id_token", "idToken"]) {
        return Ok(None);
    }

    let claims = tokens
        .get("id_token")
        .or_else(|| tokens.get("idToken"))
        .and_then(Value::as_str)
        .and_then(jwt_payload);
    let email = pick_string(root, &[
        &["email"],
        &["tokens", "email"],
    ]).or_else(|| claims.as_ref().and_then(|value| pick_string(value, &[
        &["email"],
        &["https://api.openai.com/profile", "email"],
    ])));
    let subscription_type = pick_string(root, &[
        &["subscriptionType"],
        &["tokens", "subscription_type"],
    ]).or_else(|| claims.as_ref().and_then(|value| pick_string(value, &[
        &["chatgpt_plan_type"],
        &["plan_type"],
        &["https://api.openai.com/auth", "chatgpt_plan_type"],
    ])));
    let expires_at = pick_timestamp(root, &[
        &["subscriptionExpiresAt"],
        &["tokens", "subscription_expires_at"],
    ]).or_else(|| claims.as_ref().and_then(|value| pick_timestamp(value, &[
        &["chatgpt_subscription_active_until"],
        &["https://api.openai.com/auth", "chatgpt_subscription_active_until"],
    ])));
    let identity = pick_string(root, &[
        &["accountId"],
        &["tokens", "account_id"],
    ]).or_else(|| claims.as_ref().and_then(|value| pick_string(value, &[
        &["sub"],
        &["https://api.openai.com/auth", "account_id"],
    ]))).unwrap_or_else(|| source.to_owned());

    Ok(Some(DiscoveredAccount {
        id: stable_id(Provider::Codex.wire_name(), source, &identity),
        provider: Provider::Codex.wire_name().into(),
        email,
        subscription_type,
        expires_at,
        source: source.into(),
    }))
}

fn has_auth_value(value: &Value, keys: &[&str]) -> bool {
    keys.iter().any(|key| value.get(*key).and_then(Value::as_str).map(|text| !text.trim().is_empty()).unwrap_or(false))
}

fn value_at<'a>(root: &'a Value, path: &[&str]) -> Option<&'a Value> {
    path.iter().try_fold(root, |value, key| value.get(*key))
}

fn pick_string(root: &Value, paths: &[&[&str]]) -> Option<String> {
    paths.iter().find_map(|path| {
        value_at(root, path).and_then(Value::as_str).map(str::trim).filter(|value| !value.is_empty()).map(|value| value.chars().take(256).collect())
    })
}

fn pick_timestamp(root: &Value, paths: &[&[&str]]) -> Option<String> {
    paths.iter().find_map(|path| value_at(root, path).and_then(timestamp_value))
}

fn timestamp_value(value: &Value) -> Option<String> {
    if let Some(text) = value.as_str() {
        if let Ok(timestamp) = crate::clock::parse(text) {
            return Some(crate::clock::rfc3339(timestamp));
        }
        if let Ok(number) = text.parse::<i64>() {
            return timestamp_millis(number);
        }
        return None;
    }
    value.as_i64().and_then(timestamp_millis)
}

fn timestamp_millis(value: i64) -> Option<String> {
    let millis = if value.abs() < 100_000_000_000 { value.checked_mul(1_000)? } else { value };
    crate::clock::from_millis(millis).map(crate::clock::rfc3339)
}

fn jwt_payload(token: &str) -> Option<Value> {
    let payload = token.split('.').nth(1)?;
    let bytes = general_purpose::URL_SAFE_NO_PAD
        .decode(payload)
        .or_else(|_| general_purpose::URL_SAFE.decode(payload))
        .ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn stable_id(provider: &str, source: &str, identity: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(provider.as_bytes());
    hasher.update([0]);
    hasher.update(source.as_bytes());
    hasher.update([0]);
    hasher.update(identity.as_bytes());
    let digest = hasher.finalize();
    let suffix = digest.iter().take(12).map(|byte| format!("{byte:02x}")).collect::<String>();
    format!("{provider}-{suffix}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn claude_discovery_returns_metadata_without_credentials() {
        let token = "secret-token";
        let root = json!({
            "claudeAiOauth": {
                "accessToken": token,
                "subscriptionType": "max",
                "expiresAt": 1_900_000_000_000_i64
            },
            "email": "person@example.com"
        });
        let account = parse_claude_account("claude_code_credentials", &root).unwrap().unwrap();
        assert_eq!(account.provider, "claude");
        assert_eq!(account.email.as_deref(), Some("person@example.com"));
        assert_eq!(account.subscription_type.as_deref(), Some("max"));
        assert!(account.expires_at.is_some());
        assert!(!account.id.contains(token));
    }

    #[test]
    fn codex_discovery_reads_claims_but_never_returns_token_values() {
        let payload = general_purpose::URL_SAFE_NO_PAD.encode(r#"{"sub":"acct-1","email":"codex@example.com","https://api.openai.com/auth":{"chatgpt_plan_type":"plus","chatgpt_subscription_active_until":"2030-01-01T00:00:00Z"}}"#);
        let token = format!("header.{payload}.signature");
        let root = json!({"tokens": {"id_token": token, "access_token": "secret-access"}});
        let account = parse_codex_account("codex_auth", &root).unwrap().unwrap();
        assert_eq!(account.email.as_deref(), Some("codex@example.com"));
        assert_eq!(account.subscription_type.as_deref(), Some("plus"));
        assert!(account.expires_at.as_deref().unwrap_or_default().starts_with("2030-01-01"));
        assert!(!account.id.contains("secret-access"));
        assert!(!serde_json::to_string(&account).unwrap().contains("secret-access"));
    }

    #[test]
    fn invalid_or_missing_auth_is_not_reported_as_an_account() {
        assert!(parse_claude_account("claude_code_credentials", &json!({})).unwrap().is_none());
        assert!(parse_codex_account("codex_auth", &json!({"tokens": {"email": "x@example.com"}})).unwrap().is_none());
    }
}
