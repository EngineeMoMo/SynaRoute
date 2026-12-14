use crate::{
    error::{AppError, AppResult},
    AppState,
};
use serde_json::{json, Map, Value};

mod files;
mod merge;
#[cfg(test)]
mod native_tests;
mod profiles;
use profiles::Agent;
use crate::{model::CategoryType, proxy::ProxyManager, store::{routing::catalog, Store}};

const LOCAL_KEY: &str = "synaroute-local";

pub(crate) async fn start_listener(store: &Store, proxy: &ProxyManager, category: CategoryType) -> AppResult<String> {
    model_map(catalog::models(store, category))?;
    let port = proxy.start(category).await?;
    let message = format!("{} · 127.0.0.1:{port}", category.display_name());
    store.append_event(category, "config", None, &message);
    Ok(message)
}

pub(crate) fn explicit_config_required() -> AppError {
    AppError::ToolConfig("请在该端页面预览并确认客户端配置 / Preview and confirm the native configuration on this client's page".into())
}

pub(crate) fn managed_current(store: &Store, category: CategoryType, port: u16) -> AppResult<Option<bool>> {
    let Some(agent) = Agent::ALL.into_iter().find(|profile| profile.category() == category) else { return Ok(None) };
    let agent = agent.resolve()?;
    files::managed_current(&agent.path()?, agent, |owner| owner.document(store, port))
}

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
            return Err(AppError::Invalid("模型 ID 含有客户端配置不支持的字符，请修改对外名 / Rename the unsupported advertised model ID before exporting".into()));
        }
        models.insert(id.clone(), json!({"name": id}));
    }
    if models.is_empty() {
        return Err(AppError::Invalid("请先在此端启用至少一个有对外模型名的 Key / Enable a key with an advertised model for this client first".into()));
    }
    Ok(models)
}

fn opencode_v2(models: Map<String, Value>, port: u16, auth: ClientAuth) -> Value {
    let mut provider = json!({
        "name": "SynaRoute",
        "package": "@opencode/ai/providers/openai-compatible",
        "settings": {"baseURL": format!("http://127.0.0.1:{port}/v1")},
        "models": models,
    });
    match auth {
        ClientAuth::Local => provider["settings"]["apiKey"] = json!(LOCAL_KEY),
        #[cfg(target_os = "linux")]
        ClientAuth::Container => provider["env"] = json!(["SYNAROUTE_CLIENT_TOKEN"]),
    }
    json!({"providers": {"synaroute": provider}})
}

#[cfg(target_os = "linux")]
pub(crate) fn container_profile(store: &crate::store::Store, port: u16) -> AppResult<Value> {
    Ok(opencode_v2(
        model_map(crate::store::routing::catalog::models(store, crate::model::CategoryType::Codex))?,
        port,
        ClientAuth::Container,
    ))
}

#[tauri::command]
pub(crate) async fn agent_config(
    state: tauri::State<'_, AppState>,
    agent: Agent,
    action: files::Action,
    revision: Option<String>,
) -> AppResult<files::View> {
    let store = state.store.clone();
    let _access = crate::service::proxy_access::lock(agent.category()).await;
    let port = state.proxy.port_of(agent.category());
    tauri::async_runtime::spawn_blocking(move || {
        let agent = match agent.resolve() {
            Ok(agent) => agent,
            Err(error) if action == files::Action::Preview => {
                let preview_error = AppError::Other(error.to_string());
                return files::manual_view(agent, None, &Err(preview_error), error);
            }
            Err(error) => return Err(error),
        };
        let profile = port.map(|port| agent.document(&store, port)).transpose();
        match agent.path() {
            Ok(path) => {
                let view = files::run(agent, &path, profile, action, revision.as_deref())?;
                match action {
                    files::Action::Apply => store.append_event(agent.category(), "config", None, "已确认写入客户端配置"),
                    files::Action::Restore => store.append_event(agent.category(), "config", None, "已还原客户端配置"),
                    files::Action::Preview => (),
                }
                Ok(view)
            }
            Err(error) if action == files::Action::Preview => {
                files::manual_view(agent, None, &profile, error)
            }
            Err(error) => Err(error),
        }
    })
    .await
    .map_err(|_| AppError::Other("Agent 配置任务失败 / Agent configuration task failed".into()))?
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

}
