//! 用系统默认的程序打开网页和文件夹。
//!
//! Linux 上自己运行 `xdg-open`，不交给插件：由插件启动的程序会拿到 AppImage 里的旧版库，用着新版库的
//! 文件管理器和浏览器可能一启动就报错退出，界面上却什么都看不到。

/// `target` 是网址，或者文件夹的完整路径。
pub(crate) fn open(app: &tauri::AppHandle, target: &str) -> Result<(), String> {
    use tauri_plugin_shell::ShellExt;
    #[cfg(target_os = "linux")]
    if xdg_open(target).is_ok() {
        return Ok(());
    }
    // 没有 `xdg-open` 时，插件还会试别的程序。它建议改用 tauri-plugin-opener，那要加新的依赖、权限和前端包，
    // 是另一件事。
    #[allow(deprecated)]
    app.shell().open(target, None).map_err(|error| error.to_string())
}

#[cfg(target_os = "linux")]
pub(crate) fn xdg_open(target: &str) -> std::io::Result<()> {
    use std::{os::unix::process::CommandExt, process::Stdio};
    let mut command = crate::proc::environment::Environment::now().command("xdg-open");
    let command = command.as_std_mut().arg(target).process_group(0);
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
    // 有的桌面上，它要等浏览器关掉才结束。
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// 在浏览器里打开网页。只有 Linux 的界面用它，另外两个系统由界面直接交给插件。
#[tauri::command]
pub(crate) fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    open(&app, web_address(&url)?)
}

/// 只开网址。从页面传来别的东西（本机的文件、别的程序登记的链接），一律不开。
fn web_address(url: &str) -> Result<&str, String> {
    let known = url::Url::parse(url).is_ok_and(|parsed| matches!(parsed.scheme(), "http" | "https"));
    known.then_some(url).ok_or_else(|| format!("不是网址，没有打开：{url}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_addresses_are_opened() {
        for url in ["https://synaroute.com/zh", "http://127.0.0.1:47100/", "HTTPS://example.com"] {
            assert_eq!(web_address(url), Ok(url));
        }
        for other in ["", "example.com", "/etc/passwd", "file:///etc/passwd", "synaroute://import", "javascript:alert(1)", "-h"] {
            assert!(web_address(other).unwrap_err().ends_with(other), "{other}");
        }
    }
}
