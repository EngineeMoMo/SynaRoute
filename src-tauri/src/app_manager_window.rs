//! 应用页「打开窗口」的共用实现：窗口打开命令文本与实际启动用同一套 cmd 引号规则。
//!
//! 从 `app_manager.rs` 抽出 —— 那边的生产段已贴着棘轮上限，这里只放窗口相关的东西。

use std::path::Path;
#[cfg(windows)]
use std::process::Stdio;

use crate::app_manager::AppKind;
#[cfg(windows)]
use crate::proc::hidden;

/// 给 cmd.exe 的单个路径参数加双引号；含 cmd 元字符时返回 None。
///
/// `%` 会被环境变量展开、`!` 在延迟展开下会被吞掉、`^` 是转义符、`"` 会提前闭合引号 ——
/// 这些没法靠加引号解决，所以直接拒绝。换行与空字符同理。
#[cfg(windows)]
pub(crate) fn cmd_quote(path: &Path) -> Option<String> {
    let text = path.to_str()?;
    if text.is_empty() || text.contains(['"', '%', '!', '^', '\r', '\n', '\0']) {
        return None;
    }
    Some(format!("\"{text}\""))
}

/// 「窗口打开命令」去掉 `cmd /c ` 前缀的部分：弹窗展示与 `launch_app_window` 共用同一份。
#[cfg(windows)]
fn window_command_tail(kind: AppKind, path: &Path) -> Option<String> {
    let quoted = cmd_quote(path)?;
    Some(match kind {
        AppKind::Cli => format!("start \"\" cmd /k {quoted}"),
        AppKind::Desktop => format!("start \"\" {quoted}"),
    })
}

/// 可直接粘贴的窗口打开命令；路径无法安全转义时为 None。
#[cfg(windows)]
pub(crate) fn window_command(kind: AppKind, path: &Path) -> Option<String> {
    window_command_tail(kind, path).map(|tail| format!("cmd /c {tail}"))
}

#[cfg(not(windows))]
pub(crate) fn window_command(_kind: AppKind, path: &Path) -> Option<String> {
    Some(path.display().to_string())
}

/// 新开窗口：CLI 用 `cmd /K` 开一个终端窗口运行它；桌面应用直接启动自己的窗口。
///
/// 中转的 `cmd /C start` 走 `proc::hidden`（不留黑窗），真正给用户的窗口由 `start` 新开 ——
/// 和 CC Switch 的「打开终端」是同一套做法。命令行与弹窗展示的 `window_command` 同源。
#[cfg(windows)]
pub(crate) async fn launch_app_window(kind: AppKind, path: &Path) -> Result<(), String> {
    let tail = window_command_tail(kind, path)
        .ok_or_else(|| format!("路径包含 cmd 无法安全转义的字符：{}", path.display()))?;
    let mut command = hidden("cmd");
    command.arg("/C").raw_arg(tail);
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let status = command
        .status()
        .await
        .map_err(|error| format!("打开窗口失败：{error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("打开窗口失败：系统返回退出码 {:?}", status.code()))
    }
}

#[cfg(not(windows))]
pub(crate) async fn launch_app_window(_kind: AppKind, _path: &Path) -> Result<(), String> {
    Err("当前平台暂不支持从应用页打开窗口".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn cmd_quote_quotes_plain_paths_and_rejects_metacharacters() {
        assert_eq!(
            cmd_quote(Path::new(r"C:\nvm4w\nodejs\claude.cmd")).as_deref(),
            Some(r#""C:\nvm4w\nodejs\claude.cmd""#)
        );
        assert_eq!(
            cmd_quote(Path::new(r"C:\Program Files\Claude\Claude.exe")).as_deref(),
            Some(r#""C:\Program Files\Claude\Claude.exe""#)
        );
        for bad in [
            r"C:\100%\claude.cmd",
            r"C:\a!b\claude.cmd",
            r"C:\a^b\claude.cmd",
            r#"C:\a"b\claude.cmd"#,
        ] {
            assert!(cmd_quote(Path::new(bad)).is_none(), "{bad}");
        }
        assert!(cmd_quote(Path::new("")).is_none());
    }

    #[cfg(windows)]
    #[test]
    fn window_command_wraps_cli_in_a_terminal_and_desktop_as_is() {
        let cli = window_command(AppKind::Cli, Path::new(r"C:\nvm4w\nodejs\claude.cmd"));
        assert_eq!(
            cli.as_deref(),
            Some(r#"cmd /c start "" cmd /k "C:\nvm4w\nodejs\claude.cmd""#)
        );
        let desktop = window_command(
            AppKind::Desktop,
            Path::new(r"C:\Program Files\Claude\Claude.exe"),
        );
        assert_eq!(
            desktop.as_deref(),
            Some(r#"cmd /c start "" "C:\Program Files\Claude\Claude.exe""#)
        );
        assert!(window_command(AppKind::Cli, Path::new(r"C:\100%\claude.cmd")).is_none());
    }
}
