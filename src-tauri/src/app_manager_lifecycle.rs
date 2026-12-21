//! 「应用」页的生命周期动作：检查更新、升级、卸载与手动卸载命令。
//!
//! 这里只做 Tauri 命令编排：更新探测在 `app_manager_updates.rs`，升级计划在
//! `app_manager_plan_command.rs`，卸载计划在 `app_manager_uninstall.rs`。不接受前端
//! 传来的命令行，只执行根据当前探测结果重新推导出的静态命令。

use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use crate::app_manager::{self, AppKind, ManagedApp};
use crate::app_manager_plan_command::{plan_update, run_shell_command};
use crate::app_manager_uninstall::{path_exists, plan_uninstall, AppUninstallPlan};
use crate::app_manager_updates::{check_updates, AppUpdateInfo};

const LIFECYCLE_TIMEOUT: Duration = Duration::from_secs(600);

fn command_failure(prefix: &str, output: &std::process::Output) -> String {
    let detail = app_manager::tail(&app_manager::output_text(output), 2000);
    let code = output
        .status
        .code()
        .map(|code| code.to_string())
        .unwrap_or_else(|| "未知".to_string());
    if detail.is_empty() {
        format!("{prefix}结束，退出码 {code}，没有输出")
    } else {
        format!("{prefix}失败（退出码 {code}）：\n{detail}")
    }
}

#[tauri::command]
pub async fn check_managed_app_updates(
    paths: Option<HashMap<String, String>>,
) -> Result<Vec<AppUpdateInfo>, String> {
    let apps = app_manager::list_managed_apps().await?;
    Ok(check_updates(&apps, paths.as_ref()).await)
}

#[tauri::command]
pub async fn update_managed_app(
    app_id: String,
    path: Option<String>,
) -> Result<ManagedApp, String> {
    let apps = app_manager::list_managed_apps().await?;
    let app = apps
        .iter()
        .find(|app| app.id == app_id)
        .ok_or_else(|| format!("未知应用：{app_id}"))?;
    if !app.installed {
        return Err(format!("{} 尚未安装，无法升级。", app.name));
    }
    if app.kind == AppKind::Desktop {
        return Err(format!("{} 是桌面应用，请使用应用自带的更新。", app.name));
    }
    let selected = app_manager::select_installation(app, path.as_deref())?;
    let is_default = app
        .path
        .as_deref()
        .is_some_and(|default| app_manager::same_path_text(default, &selected));
    let local_version = if is_default {
        app.version.clone()
    } else {
        app_manager::probe_version(Path::new(&selected)).await
    };
    let plan = plan_update(&app_id, &selected, local_version.as_deref(), None).await?;
    let output = run_shell_command(&plan.command, LIFECYCLE_TIMEOUT).await?;
    if !output.status.success() {
        return Err(command_failure("升级命令", &output));
    }
    let updated = app_manager::detect_app(&app_id)
        .await
        .ok_or_else(|| format!("升级后无法重新检测 {app_id}"))?;
    if !updated.installed {
        return Err(format!("升级命令已结束，但未检测到 {}。", app.name));
    }
    Ok(updated)
}

#[tauri::command]
pub async fn uninstall_managed_app(
    app_id: String,
    path: Option<String>,
) -> Result<ManagedApp, String> {
    let apps = app_manager::list_managed_apps().await?;
    let app = apps
        .iter()
        .find(|app| app.id == app_id)
        .ok_or_else(|| format!("未知应用：{app_id}"))?;
    if !app.installed {
        return Err(format!("{} 尚未安装。", app.name));
    }
    let selected = app_manager::select_installation(app, path.as_deref())?;
    let plan = plan_uninstall(&app_id, Some(&selected));
    let command = plan
        .command
        .ok_or_else(|| format!("未找到 {} 的自动卸载方式，请使用手动卸载命令。", app.name))?;
    let output = run_shell_command(&command, LIFECYCLE_TIMEOUT).await?;
    if !output.status.success() {
        return Err(command_failure("卸载命令", &output));
    }
    if path_exists(Path::new(&selected)) {
        return Err(format!(
            "卸载命令已执行，但仍检测到所选副本：{selected}"
        ));
    }
    app_manager::detect_app(&app_id)
        .await
        .ok_or_else(|| format!("卸载后无法重新检测 {app_id}"))
}

#[tauri::command]
pub async fn get_app_uninstall_plan(
    app_id: String,
    path: Option<String>,
) -> Result<AppUninstallPlan, String> {
    let apps = app_manager::list_managed_apps().await?;
    let app = apps
        .iter()
        .find(|app| app.id == app_id)
        .ok_or_else(|| format!("未知应用：{app_id}"))?;
    if !app.installed {
        return Err(format!("{} 尚未安装。", app.name));
    }
    let selected = app_manager::select_installation(app, path.as_deref())?;
    Ok(plan_uninstall(&app_id, Some(&selected)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn command_failure_includes_exit_code_and_tail() {
        let mut command = if cfg!(windows) {
            let mut c = tokio::process::Command::new("cmd");
            c.args(["/C", "echo boom 1>&2 & exit 3"]);
            c
        } else {
            let mut c = tokio::process::Command::new("sh");
            c.args(["-c", "echo boom 1>&2; exit 3"]);
            c
        };
        let runtime = tokio::runtime::Runtime::new().unwrap();
        let output = runtime.block_on(app_manager::run_with_timeout(
            &mut command,
            Duration::from_secs(10),
        )).unwrap();
        let message = command_failure("升级命令", &output);
        assert!(message.contains("退出码 3"), "{message}");
        assert!(message.contains("boom"), "{message}");
    }
}
