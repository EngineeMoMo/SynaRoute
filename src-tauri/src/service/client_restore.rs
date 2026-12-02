use crate::error::{AppError, AppResult};
use crate::{mcp::McpManager, model::CategoryType, store::Store};
use std::sync::Arc;

pub(super) async fn restore_client(
    store: Arc<Store>, mcp: Arc<McpManager>, category: CategoryType, phase: &mut RestorePhase,
) -> AppResult<String> {
    if !phase.pending() { *phase = RestorePhase::Config; }
    let mut progress = *phase;
    let (next, result) = tauri::async_runtime::spawn_blocking(move || {
        let result = progress.restore(|| crate::tools::restore(category), || {
            let registered = store.get_settings().mcp_registered_categories.contains(&category);
            register_if_active(registered, mcp.running_port(), |port| {
                let url = crate::mcp::client_url(port, category);
                let (message, _) = crate::tools::register_mcp_client(category, &url, super::mcp_client_timeout_ms(&store))?;
                store.append_event(category, "config", None, &message);
                Ok(())
            })
        });
        (progress, result)
    }).await.map_err(|error| AppError::ToolConfig(error.to_string()))?;
    *phase = next;
    crate::events::emit(crate::events::Topic::Proxy, Some(category));
    result
}

pub(super) fn register_if_active(registered: bool, port: Option<u16>, register: impl FnOnce(u16) -> AppResult<()>) -> AppResult<()> {
    if let (true, Some(port)) = (registered, port) {
        register(port)?;
    }
    Ok(())
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub(crate) enum RestorePhase {
    #[default]
    Ready,
    Config,
    Mcp,
}

impl RestorePhase {
    pub(crate) fn pending(self) -> bool {
        self != Self::Ready
    }

    pub(crate) fn allow_start(self) -> AppResult<()> {
        if self.pending() {
            return Err(AppError::ToolConfig("请先重试还原客户端配置 / Retry client restoration first".into()));
        }
        Ok(())
    }

    pub(super) fn restore(
        &mut self,
        restore_config: impl FnOnce() -> AppResult<String>,
        restore_mcp: impl FnOnce() -> AppResult<()>,
    ) -> AppResult<String> {
        let mut message = "客户端配置已还原".to_string();
        if *self != Self::Mcp {
            *self = Self::Config;
            message = restore_config()?;
            *self = Self::Mcp;
        }
        restore_mcp().map_err(|error| AppError::ToolConfig(format!("客户端配置已还原，MCP 重注册失败：{error}")))?;
        *self = Self::Ready;
        Ok(message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restore_retries_only_the_failed_stage() {
        let mut phase = RestorePhase::Ready;
        let fail = || AppError::Other("fixture failure".into());
        assert!(phase.restore(|| Err(fail()), || panic!("config failed")).is_err());
        assert_eq!(phase, RestorePhase::Config);
        assert!(phase.allow_start().is_err());
        let error = phase.restore(|| Ok("restored".into()), || Err(fail())).unwrap_err();
        assert!(error.to_string().contains("MCP"));
        assert_eq!(phase, RestorePhase::Mcp);
        assert!(phase.allow_start().is_err());
        phase.restore(|| panic!("configuration already restored"), || Ok(())).unwrap();
        assert!(phase.allow_start().is_ok());
    }
}
