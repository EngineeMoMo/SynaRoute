pub mod commands;
pub mod export;
mod files;
mod manager;
mod model;
mod remote;

#[cfg(test)]
mod tests;

#[cfg(test)]
mod export_tests;

#[cfg(test)]
#[path = "../../../output/skills-security-review/skills_audit.rs"]
mod audit_review;

use crate::error::{AppError, AppResult};
use std::sync::Mutex;

static LOCK: Mutex<()> = Mutex::new(());

async fn local<T: Send + 'static>(
    operation: impl FnOnce(manager::Manager) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = LOCK
            .lock()
            .map_err(|_| AppError::Other("Skills 状态锁不可用，请重启应用".into()))?;
        operation(manager::Manager::new()?)
    })
    .await
    .map_err(|error| AppError::Other(error.to_string()))?
}
