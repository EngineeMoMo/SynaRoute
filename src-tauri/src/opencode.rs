use crate::{
    error::{AppError, AppResult},
    model::CategoryType,
    proxy::ProxyManager,
    store::{routing::catalog, Store},
    AppState,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::sync::Arc;

const POOL: CategoryType = CategoryType::Codex;

#[derive(Clone, Copy)]
pub(crate) enum ClientAuth {
    Local,
    #[cfg(target_os = "linux")]
    Container,
}

fn model_map(ids: Vec<String>) -> AppResult<Map<String, Value>> {
    let mut models = Map::new();
    for id in ids {
        if id.trim().is_empty()
            || id.contains(['{', '}', '#'])
            || id.chars().any(char::is_control)
            || matches!(id.as_str(), "__proto__" | "constructor" | "prototype")
        {
            return Err(AppError::Invalid("OpenCode 不支持池中的某个模型 ID，请设置安全的对外名 / Rename the unsupported advertised model ID before exporting".into()));
        }
        models.insert(id.clone(), json!({"name": id}));
    }
    if models.is_empty() {
        return Err(AppError::Invalid("请先在 Codex 池启用至少一个可发现的模型 / Enable an advertised model in the Codex pool first".into()));
    }
    Ok(models)
}

pub(crate) fn profile(store: &Store, port: u16, auth: ClientAuth) -> AppResult<Value> {
    let models = model_map(catalog::models(store, POOL))?;
    let mut provider = json!({
        "name": "SynaRoute",
        "package": "@opencode/ai/providers/openai-compatible",
        "settings": {"baseURL": format!("http://127.0.0.1:{port}/v1")},
        "models": models,
    });
    match auth {
        ClientAuth::Local => provider["settings"]["apiKey"] = json!("synaroute-local"),
        #[cfg(target_os = "linux")]
        ClientAuth::Container => provider["env"] = json!(["SYNAROUTE_CLIENT_TOKEN"]),
    }
    Ok(json!({"providers": {"synaroute": provider}}))
}

pub(crate) struct Gateway(ProxyManager);

impl Gateway {
    pub(crate) fn new(store: Arc<Store>) -> Self {
        Self(ProxyManager::with_client_port(store, Some(47103)))
    }

    pub(crate) fn stop(&self) {
        self.0.stop(POOL);
    }

    async fn start(&self, store: &Store) -> AppResult<u16> {
        model_map(catalog::models(store, POOL))?;
        self.0.start(POOL).await
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Action {
    Status,
    Start,
    Stop,
}

#[tauri::command]
pub(crate) async fn opencode_listener(
    state: tauri::State<'_, AppState>,
    gateway: tauri::State<'_, Gateway>,
    action: Action,
) -> AppResult<Option<u16>> {
    match action {
        Action::Status => (),
        Action::Start => return gateway.start(&state.store).await.map(Some),
        Action::Stop => gateway.stop(),
    }
    Ok(gateway.0.port_of(POOL))
}

#[tauri::command]
pub(crate) fn opencode_profile(
    state: tauri::State<AppState>,
    gateway: tauri::State<Gateway>,
) -> AppResult<Value> {
    let port = gateway
        .0
        .port_of(POOL)
        .ok_or_else(|| AppError::Proxy("OpenCode listener is stopped".into()))?;
    profile(&state.store, port, ClientAuth::Local)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_outward_ids_without_interpolating_client_config() {
        let id = "org/model:latest".to_owned();
        assert_eq!(model_map(vec![id.clone()]).unwrap()[&id]["name"], id);
        assert!(model_map(vec![]).is_err());
        for invalid in [
            "{env:TOKEN}",
            "{file:local}",
            "model#variant",
            "__proto__",
            "",
            "model\n",
        ] {
            assert!(model_map(vec![invalid.into()]).is_err());
        }
    }

    #[tokio::test]
    async fn local_listener_does_not_own_or_reconfigure_the_native_client() {
        let (store, directory) = crate::service::tests::temp_store("opencode_pool");
        let native = ProxyManager::new(store.clone());
        store.set_proxy_port(POOL, 0).unwrap();
        let original = native.start(POOL).await.unwrap();
        store.set_lan_exposure(true).unwrap();
        let gateway = Gateway(ProxyManager::with_client_port(store.clone(), Some(0)));
        assert!(gateway.start(&store).await.is_err());
        assert_eq!(gateway.0.port_of(POOL), None);
        let mut key = crate::service::tests::key(POOL);
        key.models.push(crate::model::ModelInfo {
            real_name: "org/model".into(),
            source: "manual".into(),
            fetched_at: None,
            context_window: None,
            max_output_tokens: None,
        });
        store.upsert_key(key).unwrap();
        let port = gateway.start(&store).await.unwrap();
        assert_ne!(port, original);
        let config = profile(&store, port, ClientAuth::Local).unwrap();
        let provider = &config["providers"]["synaroute"];
        assert_eq!(
            provider["settings"]["baseURL"],
            format!("http://127.0.0.1:{port}/v1")
        );
        assert_eq!(provider["settings"]["apiKey"], "synaroute-local");
        assert!(provider["models"]["org/model"].is_object());
        assert_eq!(gateway.start(&store).await.unwrap(), port);
        assert_eq!(store.get_settings().proxy_ports[&POOL], original);
        gateway.stop();
        assert_eq!(native.port_of(POOL), Some(original));
        assert_eq!(gateway.0.port_of(POOL), None);
        native.stop(POOL);
        std::fs::remove_dir_all(directory).unwrap();
    }
}
