//! 命令行客户端的启动文件：每个系统认哪些文件名，哪些文件其实是同一份安装。
//!
//! npm、pnpm、yarn 在 Windows 上会给同一个命令写好几个启动文件：不带扩展名的给 Git Bash，
//! `.cmd` 给 cmd，`.ps1` 给 PowerShell。它们是同一份安装，所以一个文件夹最多算一处；
//! 同一个文件夹从两条路径都能进去（nvm 的链接目录、Linux 的 `/bin` 与 `/usr/bin`）也只算一处。

use std::path::{Path, PathBuf};

use super::{normalize_path_text, same_path};
use crate::app_manager_catalog::Platform;

/// Windows 能直接启动的扩展名，按优先顺序。
///
/// 没有 `.ps1` 和不带扩展名的：前者不能直接启动，后者是给 Git Bash 的脚本，cmd 会报
/// 「不是内部或外部命令」。文件夹里只剩它们时这个命令打不开，不能算装了。
const WINDOWS_STARTABLE: [&str; 3] = [".exe", ".cmd", ".bat"];

/// 这个命令能直接启动的文件名，按优先顺序。
fn launcher_names(platform: Platform, command: &str) -> Vec<String> {
    match platform {
        Platform::Windows => WINDOWS_STARTABLE.iter().map(|extension| format!("{command}{extension}")).collect(),
        Platform::Macos | Platform::Linux => vec![command.to_string()],
    }
}

/// Unix 上没有执行权限的同名文件不是启动文件。
fn can_start(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(path)
            .is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
    }
    #[cfg(not(unix))]
    {
        path.is_file()
    }
}

fn launcher_in(platform: Platform, command: &str, dir: &Path) -> Option<PathBuf> {
    launcher_names(platform, command)
        .into_iter()
        .map(|name| dir.join(name))
        .find(|path| can_start(path))
}

/// 按目录顺序找出这个命令的全部安装，每处一条。装在不同位置的多份各自保留。
pub(super) fn find(platform: Platform, command: &str, dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut found: Vec<(PathBuf, PathBuf)> = Vec::new();
    for dir in dirs {
        let Some(launcher) = launcher_in(platform, command, dir) else { continue };
        let launcher = resolve_nvm_windows_proxy(command, &launcher, dirs).unwrap_or(launcher);
        let real = std::fs::canonicalize(&launcher).unwrap_or_else(|_| launcher.clone());
        if !found.iter().any(|(_, known)| same_path(known, &real)) {
            found.push((launcher, real));
        }
    }
    found.into_iter().map(|(launcher, _)| launcher).collect()
}

/// 两个路径指的是不是同一处安装。除了路径相同，还认两种情况：
/// - 同一个文件夹里同一个命令的另一个启动文件（记住的是 `claude`，列表里是 `claude.cmd`）；
/// - 应用商店的包更新过：文件夹名里带版本号，更新后路径就变了。
pub(super) fn same_installation(a: &str, b: &str) -> bool {
    installation_key(a) == installation_key(b)
}

fn installation_key(path: &str) -> String {
    let path = normalize_path_text(path);
    if !cfg!(windows) {
        return path;
    }
    // 完整包名是「名字_版本_架构_资源_发布者」，去掉中间三段就是不随更新变化的系列名。
    if let Some(package) = path.split_once("/windowsapps/").and_then(|(_, inside)| inside.split('/').next()) {
        if let [name, _, _, _, publisher] = package.split('_').collect::<Vec<_>>()[..] {
            return format!("{name}_{publisher}");
        }
    }
    WINDOWS_STARTABLE
        .iter()
        .chain(&[".ps1"])
        .find_map(|extension| path.strip_suffix(extension))
        .unwrap_or(&path)
        .to_string()
}

/// 新版 nvm-windows 的入口是一个转发用的 `proxy.exe`，真正的启动文件在 `installs` 里。
#[cfg(windows)]
fn resolve_nvm_windows_proxy(command: &str, launcher: &Path, dirs: &[PathBuf]) -> Option<PathBuf> {
    if !launcher
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
    {
        return None;
    }
    let root = launcher.parent()?.parent()?;
    let proxy = root.join("proxy.exe");
    let real = std::fs::canonicalize(launcher).unwrap_or_else(|_| launcher.to_path_buf());
    let len = std::fs::metadata(&real).ok()?.len();
    if len == 0 || len > 64 * 1024 * 1024 || std::fs::metadata(&proxy).ok()?.len() != len {
        return None;
    }
    if std::fs::read(&real).ok()? != std::fs::read(&proxy).ok()? {
        return None;
    }
    let mut targets = std::fs::read_dir(root.join("installs"))
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .filter(|dir| dir.is_dir())
        .filter_map(|dir| launcher_in(Platform::Windows, command, &dir));
    let target = match (targets.next(), targets.next()) {
        (Some(target), None) => target,
        _ => return None,
    };
    let target_dir = std::fs::canonicalize(target.parent()?).ok()?;
    let dir = dirs
        .iter()
        .find(|dir| std::fs::canonicalize(dir).ok().as_ref() == Some(&target_dir))?;
    Some(dir.join(target.file_name()?))
}

#[cfg(not(windows))]
fn resolve_nvm_windows_proxy(_command: &str, _launcher: &Path, _dirs: &[PathBuf]) -> Option<PathBuf> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager_catalog::{current_platform, AppKind, APPS};

    fn write(path: &Path) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, "launcher").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
    }

    /// npm 在 Windows 上给一个命令写的三个文件。
    fn write_npm_launchers(dir: &Path, command: &str) {
        for name in [command.to_string(), format!("{command}.cmd"), format!("{command}.ps1")] {
            write(&dir.join(name));
        }
    }

    #[test]
    fn npm_launchers_in_one_folder_are_one_installation_for_every_client() {
        let tmp = tempfile::tempdir().unwrap();
        for app in APPS.iter().filter(|app| app.kind == AppKind::Cli) {
            let dir = tmp.path().join(app.id);
            write_npm_launchers(&dir, app.binary);
            assert_eq!(
                find(Platform::Windows, app.binary, std::slice::from_ref(&dir)),
                [dir.join(format!("{}.cmd", app.binary))],
                "{}",
                app.id
            );
        }
    }

    #[test]
    fn copies_in_different_folders_stay_separate_and_keep_search_order() {
        let tmp = tempfile::tempdir().unwrap();
        let npm = tmp.path().join("npm");
        let official = tmp.path().join("official");
        write_npm_launchers(&npm, "claude");
        write(&official.join("claude.exe"));
        assert_eq!(
            find(Platform::Windows, "claude", &[npm.clone(), official.clone()]),
            [npm.join("claude.cmd"), official.join("claude.exe")]
        );
        assert_eq!(
            find(Platform::Windows, "claude", &[official.clone(), npm.clone()]),
            [official.join("claude.exe"), npm.join("claude.cmd")]
        );
    }

    #[test]
    fn each_system_only_accepts_files_it_can_start() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        write(&root.join("bash-only/claude"));
        write(&root.join("powershell-only/claude.ps1"));
        write_npm_launchers(&root.join("npm"), "claude");
        write(&root.join("native/claude.exe"));
        write(&root.join("native/claude.cmd"));
        let dirs: Vec<PathBuf> = ["bash-only", "powershell-only", "npm", "native"].map(|dir| root.join(dir)).into();
        assert_eq!(
            find(Platform::Windows, "claude", &dirs),
            [root.join("npm/claude.cmd"), root.join("native/claude.exe")]
        );
        for platform in [Platform::Macos, Platform::Linux] {
            assert_eq!(
                find(platform, "claude", &dirs),
                [root.join("bash-only/claude"), root.join("npm/claude")]
            );
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_file_without_execute_permission_is_not_a_launcher() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("claude");
        write(&file);
        let dirs = [tmp.path().to_path_buf()];
        assert_eq!(find(Platform::Linux, "claude", &dirs).len(), 1);
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert!(find(Platform::Linux, "claude", &dirs).is_empty());
    }

    /// nvm-windows 的 `nodejs` 是指向当前版本的链接，版本目录本身也在查找范围里。
    #[test]
    fn one_folder_reached_through_a_link_is_one_installation() {
        let tmp = tempfile::tempdir().unwrap();
        let real = tmp.path().join("v24.1.0");
        let link = tmp.path().join("nodejs");
        write_npm_launchers(&real, "claude");
        #[cfg(windows)]
        let linked = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(&real)
            .output()
            .is_ok_and(|output| output.status.success());
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&real, &link).is_ok();
        assert!(linked, "建不了目录链接，这条用例什么都没测到");
        let platform = current_platform();
        let found = find(platform, "claude", &[link.clone(), real.clone()]);
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].starts_with(&link), "先查到的那条路径才是默认副本：{found:?}");
    }

    /// 新版 nvm-windows 的 `.nodejs\claude.exe` 是 `proxy.exe` 的复制品，只负责转发。
    #[cfg(windows)]
    #[test]
    fn an_nvm_proxy_and_the_launcher_behind_it_are_one_installation() {
        let tmp = tempfile::tempdir().unwrap();
        let [shim, installed, other] = [".nodejs", "installs/v24.1.0", "installs/v22.0.0"].map(|dir| tmp.path().join(dir));
        write(&tmp.path().join("proxy.exe"));
        write(&shim.join("claude.exe"));
        write_npm_launchers(&installed, "claude");
        let dirs = [shim.clone(), installed.clone(), other.clone()];
        assert_eq!(find(Platform::Windows, "claude", &dirs), [installed.join("claude.cmd")]);
        // 两个 Node 版本都装了：看不出它转发到哪一个，不能猜。
        write_npm_launchers(&other, "claude");
        assert_eq!(
            find(Platform::Windows, "claude", &dirs),
            [shim.join("claude.exe"), installed.join("claude.cmd"), other.join("claude.cmd")]
        );
    }

    #[cfg(windows)]
    #[test]
    fn remembered_paths_map_to_the_merged_installation() {
        let merged = r"C:\npm\claude.cmd";
        for remembered in [r"C:\npm\claude", r"c:/npm/CLAUDE.ps1", r"C:\npm\claude.exe", merged] {
            assert!(same_installation(merged, remembered), "{remembered}");
        }
        for other in [r"D:\npm\claude", r"C:\npm\claude-code", r"C:\npm\bin\claude.cmd", r"C:\npm"] {
            assert!(!same_installation(merged, other), "{other}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_store_app_keeps_its_identity_across_updates() {
        let store = |package: &str| format!(r"C:\Program Files\WindowsApps\{package}");
        let before = store("OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0");
        for same in [
            store("OpenAI.Codex_27.105.12.0_x64__2p2nqsd0c76g0"),
            store(r"OpenAI.Codex_27.105.12.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe"),
        ] {
            assert!(same_installation(&before, &same), "{same}");
        }
        for other in [
            store("OpenAI.CodexBeta_26.1218.6710.0_x64__2p2nqsd0c76g0"),
            store("OpenAI.Codex_26.1218.6710.0_x64__someoneelse00"),
            r"C:\Users\me\AppData\Local\Microsoft\WindowsApps\codex.exe".to_string(),
        ] {
            assert!(!same_installation(&before, &other), "{other}");
        }
    }
}
