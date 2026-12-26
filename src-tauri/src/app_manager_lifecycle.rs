//! 「应用」页的生命周期动作：检查更新、升级、卸载与手动卸载命令。
//!
//! 这里只做 Tauri 命令编排：更新探测在 `app_manager_updates.rs`，升级计划在
//! `app_manager_plan_command.rs`，卸载计划在 `app_manager_uninstall.rs`。不接受前端
//! 传来的命令行，只执行根据当前探测结果重新推导出的静态命令。

use std::cmp::Ordering;
use std::collections::HashMap;
use std::future::Future;
use std::path::Path;
use std::process::Output;

use crate::app_manager::{self, AppKind, CliProbe, ManagedApp, CHANGE_TIMEOUT};
use crate::app_manager_plan_command::{openclaw::waiting_note, plan_update, run_shell_command};
use crate::app_manager_uninstall::{path_exists, plan_uninstall, AppUninstallPlan};
use crate::app_manager_updates::{check_updates, compare_semver, exact_target, latest_version, AppUpdateInfo};

fn command_failure(prefix: &str, output: &Output) -> String {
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

/// 有的升级命令只下载好新版本、没有换上，也照样报成功。原因多半在它自己的输出里，一起带上。
fn version_unchanged(app_id: &str, version: &str, output: &Output) -> String {
    let said = app_manager::output_text(output);
    let reason = if app_id == "openclaw" { waiting_note(&said) } else { "" };
    let detail = app_manager::tail(&said, 2000);
    format!("升级命令已正常结束，但版本没有变，还是 {version}。{reason}\n{detail}").trim_end().to_string()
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
) -> Result<AppUpdateInfo, String> {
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
    let local = app_manager::probe_installation(app, &selected).await;
    let target = exact_target(&app_id, &selected, local.version.as_deref()).await?;
    let plan = plan_update(&app_id, &selected, &local, target.as_deref()).await?;
    let output = run_shell_command(&plan.command, CHANGE_TIMEOUT).await?;
    let updated = app_manager::detect_app(&app_id)
        .await
        .ok_or_else(|| format!("升级后无法重新检测 {app_id}"))?;
    let latest = latest_version(&app_id, &selected, local.version.as_deref());
    finish_update(&updated, &selected, &local, &output, latest).await
}

/// 升级命令的退出码不能全信：npm 没下载到主程序也算成功，有的只下载好新版本、没有换上，
/// 还有的已经换上了，是后面那一步出的错。所以要再试运行一次所选的那一处，和升级前的版本对照。
/// 只有版本没变时才需要 `latest`。
pub(crate) async fn finish_update(
    app: &ManagedApp,
    selected: &str,
    before: &CliProbe,
    output: &Output,
    latest: impl Future<Output = Option<String>>,
) -> Result<AppUpdateInfo, String> {
    let failure = (!output.status.success()).then(|| command_failure("升级命令", output));
    if !app.has_command_line() {
        return Err(failure.unwrap_or_else(|| format!("升级命令已结束，但未检测到 {}。", app.name)));
    }
    // 升级可能换了位置，原来那一处没了就看默认的。
    let path = app_manager::select_installation(app, Some(selected))
        .ok()
        .or_else(|| app.path.clone())
        .unwrap_or_else(|| selected.to_string());
    let CliProbe { version: local_version, broken } = app_manager::probe_installation(app, &path).await;
    // 换了位置、跑不起来或读不到版本的，没法和升级前比。
    let versions = before.version.as_deref().zip(local_version.as_deref()).filter(|_| path == selected && !broken);
    let error = match (failure, versions) {
        (Some(failure), Some((old, new))) if old != new => Some(format!("版本已经换成 {new}，但{failure}")),
        (Some(failure), _) => return Err(failure),
        (None, _) if broken => return Err("升级命令已结束，但这一处一运行就报错，请重新安装。".to_string()),
        // 原来就坏了的，重装成同一个版本也算修好了。
        (None, Some((old, new))) if old == new && !before.broken => {
            // 查不到最新版本时也照说：点得到「升级」，就是之前查到过更新的版本。
            let newest = latest.await.is_some_and(|latest| compare_semver(&latest, new) != Some(Ordering::Greater));
            if !newest {
                return Err(version_unchanged(&app.id, new, output));
            }
            None
        }
        _ => None,
    };
    Ok(AppUpdateInfo {
        app_id: app.id.clone(),
        path: Some(path),
        local_version,
        latest_version: None,
        update_available: false,
        broken,
        error,
    })
}

/// 运行卸载命令，成功以后再删它留下的文件。
async fn carry_out(name: &str, plan: &AppUninstallPlan) -> Result<(), String> {
    if plan.command.is_none() && plan.leftovers.is_empty() {
        return Err(format!("未找到 {name} 的自动卸载方式，请使用手动卸载命令。"));
    }
    if let Some(command) = &plan.command {
        let output = run_shell_command(command, CHANGE_TIMEOUT).await?;
        if !output.status.success() {
            return Err(command_failure("卸载命令", &output));
        }
    }
    remove_leftovers(&plan.leftovers)
}

/// 删掉卸载命令留下的文件。正在运行的，Windows 不让删：那就停在它这里，后面的留着，下次还能接着删。
fn remove_leftovers(files: &[String]) -> Result<(), String> {
    for file in files {
        match std::fs::remove_file(file) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                return Err(format!("{file} 没删掉（{error}）。它可能正在运行，请关掉以后再卸载一次。"));
            }
            _ => {}
        }
    }
    Ok(())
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
    carry_out(&app.name, &plan_uninstall(app, &selected)).await?;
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
    Ok(plan_uninstall(app, &selected))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// 一条命令结束时的样子：退出码和它打印的内容。
    pub(crate) fn finished(code: u8, said: &str) -> Output {
        #[cfg(windows)]
        let status = std::os::windows::process::ExitStatusExt::from_raw(u32::from(code));
        #[cfg(unix)]
        let status = std::os::unix::process::ExitStatusExt::from_raw(i32::from(code) << 8);
        Output { status, stdout: said.as_bytes().to_vec(), stderr: Vec::new() }
    }

    /// 有一个删不掉时，要说出是哪个，并且留着它后面的：少了那些，下次就认不出这一处了。
    #[test]
    fn leftovers_stop_at_the_file_that_cannot_be_deleted() {
        let tmp = tempfile::tempdir().unwrap();
        let [first, gone, running, last] =
            ["first", "gone", "running", "last"].map(|name| tmp.path().join(name).to_string_lossy().into_owned());
        for file in [&first, &last] {
            std::fs::write(file, "").unwrap();
        }
        // 文件夹不能当文件删，用来顶替正在运行的程序。
        std::fs::create_dir(&running).unwrap();
        let error = remove_leftovers(&[first.clone(), gone, running.clone(), last.clone()]).unwrap_err();
        assert!(error.starts_with(&format!("{running} 没删掉（")), "{error}");
        assert_eq!([&first, &last].map(|file| Path::new(file).exists()), [false, true]);
        std::fs::remove_dir(&running).unwrap();
        assert_eq!(remove_leftovers(&[first, running, last.clone()]), Ok(()));
        assert!(!Path::new(&last).exists());
    }

    /// 命令没成功，包就还在，不能先删它要用的文件。没有命令、只剩下文件的，也能卸载。
    #[tokio::test]
    async fn leftovers_are_only_deleted_once_the_package_is_gone() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("left");
        let plan = |command: Option<&str>, leftovers: &[&Path]| AppUninstallPlan {
            command: command.map(str::to_string),
            leftovers: leftovers.iter().map(|file| file.to_string_lossy().into_owned()).collect(),
            manual: Vec::new(),
        };
        for (command, removed) in [(Some("exit 3"), false), (Some("exit 0"), true), (None, true)] {
            std::fs::write(&file, "").unwrap();
            let result = carry_out("Grok Build", &plan(command, &[&file])).await;
            assert_eq!((result.is_ok(), file.exists()), (removed, !removed), "{command:?} {result:?}");
        }
        let error = carry_out("Grok Build", &plan(None, &[])).await.unwrap_err();
        assert_eq!(error, "未找到 Grok Build 的自动卸载方式，请使用手动卸载命令。");
    }

    /// 顶替查最新版本的那一步：用不着查的时候查了，就报错。
    pub(crate) async fn not_asked() -> Option<String> {
        panic!("用不着再查最新版本");
    }

    /// 最后交出去的，必须是命令跑完以后重新检测、和升级前对照过的结果，不能直接报成功。
    #[test]
    fn an_update_ends_with_a_comparison_against_the_version_before_it() {
        let source = crate::proxy::custom_headers::production_code_only(include_str!("app_manager_lifecycle.rs"));
        let update = source.split("async fn update_managed_app").nth(1).unwrap();
        let after_command = update.split("run_shell_command(").nth(1).unwrap().split("\n}").next().unwrap();
        assert!(after_command.contains("let updated = app_manager::detect_app(&app_id)"), "{after_command}");
        assert!(after_command.contains("latest_version(&app_id, &selected, local.version.as_deref())"), "{after_command}");
        let last = after_command.trim_end();
        assert!(last.ends_with("finish_update(&updated, &selected, &local, &output, latest).await"), "{after_command}");
    }

    /// 升级把命令行版弄丢了，而桌面版还在：不能因为「还装着」就报升级成功。
    #[tokio::test]
    async fn an_update_is_only_done_when_the_command_line_copy_is_still_there() {
        let desktop = "C:/apps/Codex".to_string();
        let mut app = crate::app_manager_updates::tests::installed_cli("codex", "Codex", std::slice::from_ref(&desktop));
        app.desktop_copies.push(app_manager::DesktopCopy { path: desktop, version: None });
        let before = CliProbe { version: Some("0.150.0".into()), broken: false };
        for (code, reason) in [(0, "未检测到 Codex"), (1, "退出码 1")] {
            let result = finish_update(&app, "C:/apps/codex.cmd", &before, &finished(code, "changed 1 package"), not_asked()).await;
            assert!(result.unwrap_err().contains(reason), "{code}");
        }
    }

    /// OpenCode 1 和 2 的包名不同，预发布版也不能被正式版顶掉：命令要按所选那一处的版本来定，不能拿默认副本的。
    /// 预发布版还要先查到能升到哪个版本，查到的要真的交给升级命令。
    #[test]
    fn an_update_is_planned_for_the_version_of_the_selected_copy() {
        let source = crate::proxy::custom_headers::production_code_only(include_str!("app_manager_lifecycle.rs"));
        let update = source.split("async fn update_managed_app").nth(1).unwrap().split("async fn").next().unwrap();
        assert!(update.contains("let local = app_manager::probe_installation(app, &selected).await;"), "{update}");
        assert!(update.contains("let target = exact_target(&app_id, &selected, local.version.as_deref()).await?;"), "{update}");
        assert!(update.contains("plan_update(&app_id, &selected, &local, target.as_deref()).await?"), "{update}");
    }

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
            std::time::Duration::from_secs(10),
        )).unwrap();
        let message = command_failure("升级命令", &output);
        assert!(message.contains("退出码 3"), "{message}");
        assert!(message.contains("boom"), "{message}");
    }
}
