use super::{model_map, opencode_v2, ClientAuth, LOCAL_KEY};
use crate::{
    client_dirs,
    error::{AppError, AppResult},
    model::CategoryType,
    store::{
        routing::{self, catalog},
        Store,
    },
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Agent {
    Opencode,
    OpencodeV1,
    Grok,
    Hermes,
    Pi,
    Mcode,
    Openclaw,
    Omp,
    Kimi,
}

#[derive(Clone, Copy)]
pub(super) enum Format {
    Json,
    Toml,
    Yaml,
}

fn from_env(name: &str, default: PathBuf) -> AppResult<PathBuf> {
    client_dirs::resolve(name, std::env::var_os(name), || Ok(default))
}

fn existing_or(dir: &Path, names: &[&str], fallback: &str) -> AppResult<PathBuf> {
    for name in names {
        let path = dir.join(name);
        if path.try_exists()? {
            return Ok(path);
        }
    }
    Ok(dir.join(fallback))
}

impl Agent {
    pub(super) const ALL: [Self; 9] = [Self::Opencode, Self::OpencodeV1, Self::Grok, Self::Hermes, Self::Pi, Self::Mcode, Self::Openclaw, Self::Omp, Self::Kimi];

    pub(super) fn category(self) -> CategoryType {
        match self {
            Self::Opencode | Self::OpencodeV1 => CategoryType::OpenCode,
            Self::Grok => CategoryType::Grok,
            Self::Hermes => CategoryType::Hermes,
            Self::Pi => CategoryType::Pi,
            Self::Mcode => CategoryType::Mcode,
            Self::Openclaw => CategoryType::OpenClaw,
            Self::Omp => CategoryType::Omp,
            Self::Kimi => CategoryType::Kimi,
        }
    }

    pub(super) fn path(self) -> AppResult<PathBuf> {
        let home = dirs::home_dir()
            .ok_or_else(|| AppError::Other("找不到用户目录 / Home directory unavailable".into()))?;
        Ok(match self {
            Self::Opencode | Self::OpencodeV1 => {
                let dir = from_env("XDG_CONFIG_HOME", home.join(".config"))?.join("opencode");
                let dir = from_env("OPENCODE_CONFIG_DIR", dir)?;
                from_env(
                    "OPENCODE_CONFIG",
                    existing_or(&dir, &["opencode.jsonc"], "opencode.json")?,
                )?
            }
            Self::Grok => home.join(".grok/config.toml"),
            Self::Hermes => {
                #[cfg(windows)]
                let default = dirs::data_local_dir()
                    .unwrap_or_else(|| home.join("AppData/Local"))
                    .join("hermes");
                #[cfg(not(windows))]
                let default = home.join(".hermes");
                from_env("HERMES_HOME", default)?.join("config.yaml")
            }
            Self::Pi => {
                from_env("PI_CODING_AGENT_DIR", home.join(".pi/agent"))?.join("models.json")
            }
            Self::Mcode => {
                let variable = if std::env::var_os("MINIMAX_DATA_DIR").is_some() {
                    "MINIMAX_DATA_DIR"
                } else {
                    "MAVIS_DATA_DIR"
                };
                from_env(variable, home.join(".minimax"))?.join("config.yaml")
            }
            Self::Openclaw => from_env(
                "OPENCLAW_CONFIG_PATH",
                from_env("OPENCLAW_STATE_DIR", home.join(".openclaw"))?.join("openclaw.json"),
            )?,
            Self::Omp => {
                if std::env::var_os("OMP_PROFILE").is_some()
                    || std::env::var_os("PI_PROFILE").is_some()
                    || std::env::var_os("PI_CONFIG_DIR").is_some()
                {
                    return Err(AppError::Invalid("Oh My Pi 使用了自定义配置目录或 profile，请手动接入 / Use manual setup for a custom Oh My Pi profile".into()));
                }
                let dir = from_env("PI_CODING_AGENT_DIR", home.join(".omp/agent"))?;
                let path = existing_or(&dir, &["models.yml", "models.yaml"], "models.yml")?;
                if !path.try_exists()? && dir.join("models.json").try_exists()? {
                    return Err(AppError::Invalid("请先启动 Oh My Pi 迁移旧 models.json / Start Oh My Pi to migrate its legacy config first".into()));
                }
                path
            }
            Self::Kimi => from_env("KIMI_CODE_HOME", home.join(".kimi-code"))?.join("config.toml"),
        })
    }

    /// OpenCode keeps two incompatible provider shapes in the same path. Use
    /// the existing document as the source of truth so the default preview
    /// does not silently write a V2 block into a V1 installation.
    pub(super) fn resolve(self) -> AppResult<Self> {
        if self != Self::Opencode {
            return Ok(self);
        }
        let path = self.path()?;
        let Ok(text) = std::fs::read_to_string(&path) else {
            return Ok(Self::Opencode);
        };
        let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
        let Ok(value) = jsonc_parser::parse_to_serde_value::<Value>(text, &Default::default()) else {
            return Ok(Self::Opencode);
        };
        Ok(Self::from_opencode_document(&value))
    }

    fn from_opencode_document(value: &Value) -> Self {
        let has_v2 = value.get("providers").and_then(Value::as_object).is_some();
        let has_v1 = value.get("provider").and_then(Value::as_object).is_some();
        if has_v1 && !has_v2 { Self::OpencodeV1 } else { Self::Opencode }
    }

    pub(super) fn format(self) -> Format {
        match self {
            Self::Grok | Self::Kimi => Format::Toml,
            Self::Hermes | Self::Mcode | Self::Omp => Format::Yaml,
            _ => Format::Json,
        }
    }

    pub(super) fn document(self, store: &Store, port: u16) -> AppResult<Value> {
        let keys = store.enabled_keys_sorted(self.category());
        let settings = routing::settings(store)?;
        let groups = catalog::groups(&settings, self.category());
        let ids = catalog::advertised_for(&keys, groups)
            .into_iter()
            .map(|model| model.outward)
            .collect();
        self.build(port, ids, |id| {
            if let Some(group) = catalog::resolve_group(groups, id) {
                return catalog::common_context(group, &keys);
            }
            let mut owners = keys
                .iter()
                .filter(|key| crate::proxy::model_pool::serves_natively(key, id));
            let first = owners.next()?.context_window_for_outward(id)?;
            owners.try_fold(first, |limit, key| {
                Some(limit.min(key.context_window_for_outward(id)?))
            })
        })
    }

    pub(super) fn build(
        self,
        port: u16,
        ids: Vec<String>,
        window: impl Fn(&str) -> Option<u32>,
    ) -> AppResult<Value> {
        let models = model_map(ids.clone())?;
        let first = &ids[0];
        let base = format!("http://127.0.0.1:{port}/v1");
        let api = "openai-completions";
        let entries = || {
            ids.iter()
                .map(|id| json!({"id":id,"name":id}))
                .collect::<Vec<_>>()
        };
        let context = |id: &str| window(id).filter(|size| *size > 0).unwrap_or(8192);
        Ok(match self {
            Self::Opencode => opencode_v2(models, port, ClientAuth::Local),
            Self::OpencodeV1 => {
                json!({"provider": {"synaroute": {
                    "name": "SynaRoute", "npm": "@ai-sdk/openai-compatible",
                    "options": {"baseURL": base, "apiKey": LOCAL_KEY}, "models": models
                }}})
            }
            Self::Pi | Self::Omp | Self::Openclaw => {
                let providers = json!({"providers":{"synaroute":{"baseUrl":base,"apiKey":LOCAL_KEY,"api":api,"models":entries()}}});
                if self == Self::Openclaw {
                    json!({"models":providers})
                } else {
                    providers
                }
            }
            Self::Hermes => {
                let models: Map<_, _> = ids.iter().map(|id| (id.clone(), json!({}))).collect();
                json!({"custom_providers": [{
                    "name": "synaroute", "base_url": base, "api_key": LOCAL_KEY,
                    "api_mode": "chat_completions", "model": first, "models": models
                }]})
            }
            Self::Mcode => {
                json!({"custom_provider": {"synaroute": {
                    "name": "SynaRoute", "kind": "custom", "enabled": true, "api": api,
                    "options": {"baseURL": base, "apiKey": LOCAL_KEY}, "models": models
                }}})
            }
            Self::Grok => {
                let models: Map<_, _> = ids.iter().map(|id| (format!("synaroute/{id}"), json!({
                    "name": format!("SynaRoute · {id}"), "model": id, "base_url": base,
                    "api_key": LOCAL_KEY, "api_backend": "responses", "context_window": context(id)
                }))).collect();
                json!({"models":{"default":format!("synaroute/{first}")},"model":models})
            }
            Self::Kimi => {
                let models: Map<_, _> = ids.iter().map(|id| (format!("synaroute/{id}"), json!({
                    "provider": "synaroute", "model": id, "max_context_size": context(id), "capabilities": ["tool_use"]
                }))).collect();
                json!({"providers": {"synaroute": {"type": "openai", "base_url": base, "api_key": LOCAL_KEY}},
                    "models": models, "default_model": format!("synaroute/{first}")})
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::Agent;
    use serde_json::json;

    #[test]
    fn opencode_format_detection_follows_the_existing_root_shape() {
        assert_eq!(Agent::from_opencode_document(&json!({"provider": {}})), Agent::OpencodeV1);
        assert_eq!(Agent::from_opencode_document(&json!({"providers": {}})), Agent::Opencode);
        assert_eq!(Agent::from_opencode_document(&json!({"provider": {}, "providers": {}})), Agent::Opencode);
        assert_eq!(Agent::from_opencode_document(&json!({})), Agent::Opencode);
    }
}
