//! 应用页「打开窗口」的共用实现：窗口打开命令文本与实际启动用同一套 cmd 引号规则。
//!
//! 从 `app_manager.rs` 抽出 —— 那边的生产段已贴着棘轮上限，这里只放窗口相关的东西。

use std::path::Path;
#[cfg(windows)]
use std::process::Stdio;

#[cfg(windows)]
use tokio::process::Command;

#[cfg(windows)]
use crate::proc::{environment::Environment, hidden};

/// 一处安装怎么打开。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Launch {
    /// 命令行程序：新开一个终端窗口运行它。
    Terminal,
    /// 桌面应用：直接运行它的程序文件。
    Window,
    /// 应用商店的桌面应用：按应用标识启动，包里的程序文件不能直接运行。
    StoreApp(String),
}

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
fn window_command_tail(launch: &Launch, path: &Path) -> Option<String> {
    Some(match launch {
        Launch::Terminal => format!("start \"\" cmd /k {}", cmd_quote(path)?),
        Launch::Window => format!("start \"\" {}", cmd_quote(path)?),
        // 标识里必有 `!`，不走 cmd_quote：`cmd /c` 默认不开延迟展开，`!` 会原样传过去。
        Launch::StoreApp(id) => format!("start \"\" \"shell:AppsFolder\\{id}\""),
    })
}

/// 可直接粘贴的窗口打开命令；路径无法安全转义时为 None。
#[cfg(windows)]
pub(crate) fn window_command(launch: &Launch, path: &Path) -> Option<String> {
    window_command_tail(launch, path).map(|tail| format!("cmd /c {tail}"))
}

#[cfg(not(windows))]
pub(crate) fn window_command(_launch: &Launch, path: &Path) -> Option<String> {
    Some(path.display().to_string())
}

/// 新开窗口：命令行程序用 `cmd /K` 开一个终端窗口运行它；桌面应用直接启动自己的窗口。
///
/// 中转的 `cmd /C start` 走 `proc::hidden`（不留黑窗），真正给用户的窗口由 `start` 新开 ——
/// 和 CC Switch 的「打开终端」是同一套做法。命令行与弹窗展示的 `window_command` 同源。
#[cfg(windows)]
fn open_command(launch: &Launch, path: &Path) -> Option<Command> {
    let mut command = hidden("cmd");
    command.arg("/C").raw_arg(window_command_tail(launch, path)?);
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    Environment::now().apply(&mut command);
    Some(command)
}

#[cfg(windows)]
pub(crate) async fn launch_app_window(launch: &Launch, path: &Path) -> Result<(), String> {
    let mut command = open_command(launch, path)
        .ok_or_else(|| format!("路径包含 cmd 无法安全转义的字符：{}", path.display()))?;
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
pub(crate) async fn launch_app_window(_launch: &Launch, _path: &Path) -> Result<(), String> {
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
        let cli = window_command(&Launch::Terminal, Path::new(r"C:\nvm4w\nodejs\claude.cmd"));
        assert_eq!(
            cli.as_deref(),
            Some(r#"cmd /c start "" cmd /k "C:\nvm4w\nodejs\claude.cmd""#)
        );
        let desktop = window_command(
            &Launch::Window,
            Path::new(r"C:\Program Files\Claude\Claude.exe"),
        );
        assert_eq!(
            desktop.as_deref(),
            Some(r#"cmd /c start "" "C:\Program Files\Claude\Claude.exe""#)
        );
        assert!(window_command(&Launch::Terminal, Path::new(r"C:\100%\claude.cmd")).is_none());
        let store = window_command(
            &Launch::StoreApp("Claude_pzs8sxrjxfjjc!Claude".into()),
            Path::new(r"C:\Program Files\WindowsApps\Claude_1.0.0.0_x64__pzs8sxrjxfjjc"),
        );
        assert_eq!(
            store.as_deref(),
            Some(r#"cmd /c start "" "shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude""#)
        );
    }

    /// SynaRoute 开着时才装的 node，在新窗口里也要能用。
    #[cfg(windows)]
    #[test]
    fn the_new_window_gets_the_folders_registered_since_we_started() {
        let command = open_command(&Launch::Terminal, Path::new(r"C:\nvm4w\nodejs\claude.cmd")).unwrap();
        assert!(command.as_std().get_envs().any(|(name, value)| name == "PATH" && value.is_some()));
    }
}
