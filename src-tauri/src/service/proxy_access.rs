use super::{client_restore::RestorePhase, connect_client, disconnect_client};
use crate::error::AppResult;
use crate::mcp::McpManager;
use crate::model::CategoryType;
use crate::proxy::ProxyManager;
use crate::store::Store;
use std::collections::HashMap;
use std::sync::{Arc, LazyLock};
use tokio::sync::{Mutex, MutexGuard};

static GATES: LazyLock<HashMap<CategoryType, Mutex<RestorePhase>>> = LazyLock::new(|| {
    CategoryType::ALL.into_iter().map(|category| (category, Mutex::default())).collect()
});

pub(crate) async fn lock(category: CategoryType) -> MutexGuard<'static, RestorePhase> {
    GATES[&category].lock().await
}

pub(super) async fn lock_all() -> Vec<MutexGuard<'static, RestorePhase>> {
    let mut guards = Vec::with_capacity(CategoryType::ALL.len());
    for category in CategoryType::ALL {
        guards.push(lock(category).await);
    }
    guards
}

pub(crate) async fn apply_tool_config(
    store: &Arc<Store>, proxy: &Arc<ProxyManager>, category: CategoryType,
) -> AppResult<String> {
    let guard = lock(category).await;
    guard.allow_start()?;
    connect_client(store, proxy, category).await
}

pub(crate) async fn switch_to_official(
    store: &Arc<Store>, proxy: &Arc<ProxyManager>, mcp: &Arc<McpManager>, category: CategoryType,
) -> AppResult<()> {
    let mut guard = lock(category).await;
    disconnect_client(store, proxy, mcp, category, &mut guard).await
}

pub(crate) async fn toggle(
    store: &Arc<Store>, proxy: &Arc<ProxyManager>, mcp: &Arc<McpManager>, category: CategoryType,
) -> AppResult<()> {
    let mut guard = lock(category).await;
    if guard.pending() || proxy.is_running(category) {
        disconnect_client(store, proxy, mcp, category, &mut guard).await
    } else {
        connect_client(store, proxy, category).await.map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn an_apply_failure_rolls_back_only_a_new_listener() {
        let (store, directory) = crate::service::tests::temp_store("connect_rollback");
        let proxy = Arc::new(ProxyManager::new(store.clone()));
        let category = CategoryType::Codex;
        store.set_proxy_port(category, 0).unwrap();
        let connect = || super::super::connect_with_config(&store, &proxy, category, |_, _, _| {
            Err(crate::error::AppError::Other("fixture write failure".into()))
        });
        assert!(connect().await.is_err());
        assert!(!proxy.is_running(category));
        let original = proxy.start(category).await.unwrap();
        assert!(connect().await.is_err());
        assert_eq!(proxy.port_of(category), Some(original));
        proxy.stop(category);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn access_waits_for_the_same_category_only() {
        let restore = lock(CategoryType::ClaudeCli).await;
        let mut start = Box::pin(lock(CategoryType::ClaudeCli));
        tokio::select! {
            biased;
            _ = &mut start => panic!("start overtook restore"),
            _ = lock(CategoryType::Codex) => (),
        }
        drop(restore);
        let _completed = start.await;
    }
}
