//! 应用页的「打开终端」「打开窗口」，和「更多」里给用户复制的那条命令。
//!
//! Windows 上按钮运行的就是那条命令。macOS 和 Linux 上，命令直接在用户自己的终端里运行程序；按钮要另开
//! 一个窗口，写一个临时脚本，交给系统的「终端」（macOS）或者找到的第一个终端程序（Linux）。

use std::path::Path;
#[cfg(unix)]
use std::path::PathBuf;
use std::process::Stdio;

use tokio::process::Command;

#[cfg(any(unix, test))]
use crate::app_manager_catalog::Platform;
#[cfg(any(unix, test))]
use crate::app_manager_plan_command::shell_single_quote;
use crate::proc::environment::Environment;
#[cfg(windows)]
use crate::proc::hidden;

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

/// 打开命令去掉 `cmd /c ` 前缀的部分：弹窗展示与 `launch_app_window` 共用同一份。
#[cfg(windows)]
fn window_command_tail(launch: &Launch, path: &Path) -> Option<String> {
    Some(match launch {
        Launch::Terminal => format!("start \"\" cmd /k {}", cmd_quote(path)?),
        Launch::Window => format!("start \"\" {}", cmd_quote(path)?),
        // 标识里必有 `!`，不走 cmd_quote：`cmd /c` 默认不开延迟展开，`!` 会原样传过去。
        Launch::StoreApp(id) => format!("start \"\" \"shell:AppsFolder\\{id}\""),
    })
}

/// 贴进终端就能打开的命令；路径无法安全转义时为 None。
#[cfg(windows)]
pub(crate) fn window_command(launch: &Launch, path: &Path) -> Option<String> {
    window_command_tail(launch, path).map(|tail| format!("cmd /c {tail}"))
}

#[cfg(unix)]
pub(crate) fn window_command(launch: &Launch, path: &Path) -> Option<String> {
    Some(unix_command(crate::app_manager_catalog::current_platform(), launch, path))
}

/// macOS 的桌面应用是一个文件夹，要交给 `open`。
#[cfg(any(unix, test))]
fn unix_command(platform: Platform, launch: &Launch, path: &Path) -> String {
    let path = shell_single_quote(&path.to_string_lossy());
    if platform == Platform::Macos && *launch != Launch::Terminal {
        format!("open {path}")
    } else {
        path
    }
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
        .map_err(|error| error.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("系统返回退出码 {:?}", status.code()))
    }
}

#[cfg(unix)]
pub(crate) async fn launch_app_window(launch: &Launch, path: &Path) -> Result<(), String> {
    let terminal = *launch == Launch::Terminal;
    if cfg!(target_os = "macos") {
        // 系统的「终端」负责打开 `.command`；用户改成了别的终端程序，就由那个打开。
        return open(&if terminal { write_script(path, ".command")? } else { path.to_path_buf() }).await;
    }
    let environment = Environment::now();
    if !terminal {
        return start(&mut environment.command(path)).await.map_err(|error| error.to_string());
    }
    let script = write_script(path, ".sh")?;
    let mut problem = "没有找到终端程序".to_string();
    for (terminal, args) in LINUX_TERMINALS {
        match start(environment.command(terminal).args(*args).arg("sh").arg(&script)).await {
            Ok(()) => return Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => problem = format!("{terminal} 打不开（{error}）"),
        }
    }
    let _ = std::fs::remove_file(&script);
    Err(format!("{problem}。可以从「更多」里复制打开命令，贴进终端运行。"))
}

/// macOS 的 `open`：交给系统就返回，打不开时会说原因。
#[cfg(unix)]
async fn open(target: &Path) -> Result<(), String> {
    let output = Environment::now().command("open").arg(target).output().await.map_err(|error| error.to_string())?;
    if output.status.success() {
        return Ok(());
    }
    Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
}

/// 各个终端程序，和「后面整个都是要运行的命令」这个意思在它那里怎么写。前两个会打开用户设的默认终端。
#[cfg(unix)]
const LINUX_TERMINALS: &[(&str, &[&str])] = &[
    ("xdg-terminal-exec", &[]),
    ("x-terminal-emulator", &["-e"]),
    ("gnome-terminal", &["--"]),
    ("ptyxis", &["--"]),
    ("kgx", &["--"]),
    ("konsole", &["-e"]),
    ("xfce4-terminal", &["-x"]),
    ("mate-terminal", &["-x"]),
    ("lxterminal", &["-e"]),
    ("kitty", &[]),
    ("alacritty", &["-e"]),
    ("ghostty", &["-e"]),
    ("wezterm", &["start", "--"]),
    ("foot", &[]),
    ("xterm", &["-e"]),
];

/// 新窗口里运行的脚本：先删掉自己，再到用户的 shell 里运行程序，这样他在 shell 里设的 PATH 也有效；
/// 程序退出后留在 shell 里，报的错不会一闪而过。
#[cfg(any(unix, test))]
fn terminal_script(program: &Path, shell: &Path) -> String {
    // 别的 shell 参数和引号的写法不一样。
    let known = ["bash", "zsh", "fish", "ksh", "dash", "sh"].iter().any(|name| shell.ends_with(name));
    let shell = if known { shell } else { Path::new("/bin/sh") };
    let [program, shell] = [program, shell].map(|path| shell_single_quote(&path.to_string_lossy()));
    let line = shell_single_quote(&format!("{program}; exec {shell}"));
    format!("#!/bin/sh\nrm -f -- \"$0\"\nexec {shell} -lic {line}\n")
}

#[cfg(unix)]
fn write_script(program: &Path, extension: &str) -> Result<PathBuf, String> {
    use std::os::unix::fs::PermissionsExt;
    let text = terminal_script(program, &Environment::now().var("SHELL").unwrap_or_default());
    let write = || {
        let file = tempfile::Builder::new().prefix("synaroute-").suffix(extension).tempfile()?.into_temp_path();
        std::fs::write(&file, text)?;
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o700))?;
        Ok(file.keep()?)
    };
    write().map_err(|error: std::io::Error| format!("无法创建临时脚本：{error}"))
}

/// 运行一个自己会开窗口的程序，不等它关。马上就报错退出的，才算没打开。
#[cfg(unix)]
async fn start(command: &mut Command) -> std::io::Result<()> {
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0);
    if let Some(home) = dirs::home_dir() {
        command.current_dir(home);
    }
    if let Some(folder) = std::env::var("APPDIR").ok().filter(|folder| folder.starts_with('/')) {
        for (name, value) in without_folder(std::env::vars(), &folder) {
            match value {
                Some(value) => command.env(name, value),
                None => command.env_remove(name),
            };
        }
    }
    let mut child = command.spawn()?;
    if let Ok(status) = tokio::time::timeout(std::time::Duration::from_secs(2), child.wait()).await {
        let status = status?;
        if !status.success() {
            return Err(std::io::Error::other(format!("一打开就退出了，{status}")));
        }
    }
    Ok(())
}

/// 以 AppImage 运行时，它的启动脚本把库、主题的路径都指到自己的文件夹里。别的程序照着用会打不开，
/// 要从这些变量里去掉；去掉就空了的，不传（`None`）。
#[cfg(any(unix, test))]
fn without_folder(variables: impl Iterator<Item = (String, String)>, folder: &str) -> Vec<(String, Option<String>)> {
    variables
        .filter(|(_, value)| value.contains(folder))
        .map(|(name, value)| {
            let kept: Vec<&str> = value.split(':').filter(|part| !Path::new(part).starts_with(folder)).collect();
            (name, Some(kept.join(":")).filter(|kept| !kept.is_empty()))
        })
        .collect()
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

    /// 复制的命令贴进终端就得能运行：macOS 的桌面应用是文件夹，要有 `open`。
    #[test]
    fn the_command_to_copy_runs_in_the_users_own_terminal() {
        let command = |platform, launch, path: &str| unix_command(platform, &launch, Path::new(path));
        for platform in [Platform::Macos, Platform::Linux] {
            assert_eq!(command(platform, Launch::Terminal, "/opt/my tools/claude"), "'/opt/my tools/claude'");
        }
        assert_eq!(command(Platform::Macos, Launch::Window, "/Applications/Claude.app"), "open '/Applications/Claude.app'");
        assert_eq!(command(Platform::Linux, Launch::Window, "/usr/bin/claude-desktop"), "'/usr/bin/claude-desktop'");
    }

    /// 用户的 shell 认不出来时，用系统自带的 sh。
    #[test]
    fn an_unusual_shell_is_replaced_by_sh() {
        let script = |shell: &str| terminal_script(Path::new("/opt/claude"), Path::new(shell));
        assert!(script("/usr/bin/fish").contains("\nexec '/usr/bin/fish' -lic "));
        for unusual in ["", "/usr/bin/nu", "/bin/tcsh"] {
            assert!(script(unusual).contains("\nexec '/bin/sh' -lic "), "{unusual}");
        }
    }

    /// 脚本运行指定的程序，路径里有空格和引号也行；运行完留在 shell 里，脚本自己不留下。
    #[cfg(unix)]
    #[test]
    fn the_script_runs_the_program_and_leaves_a_shell_open() {
        use std::os::unix::{fs::PermissionsExt, process::CommandExt};
        let tmp = tempfile::tempdir().unwrap();
        let program = tmp.path().join("it's my claude");
        std::fs::write(&program, "#!/bin/sh\necho the program ran\nexit 3\n").unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let script = write_script(&program, ".sh").unwrap();
        let mut command = std::process::Command::new("sh");
        command.arg(&script).env("HOME", tmp.path());
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        // 交互式的 shell 会去占用当前终端，把在里面跑的测试整个停住。让它自成一个会话，就没有终端可占。
        // SAFETY: setsid 可以在 fork 之后、exec 之前调用。
        unsafe {
            command.pre_exec(|| {
                libc::setsid();
                Ok(())
            });
        }
        // 留下的 shell 从标准输入读到下一条命令，说明它真的还开着。
        let mut child = command.spawn().unwrap();
        std::io::Write::write_all(&mut child.stdin.take().unwrap(), b"echo the shell is open\nexit\n").unwrap();
        let said = String::from_utf8(child.wait_with_output().unwrap().stdout).unwrap();
        assert!(said.contains("the program ran") && said.contains("the shell is open"), "{said}");
        assert!(!script.exists());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_program_that_fails_at_once_did_not_open() {
        start(&mut Command::new("true")).await.unwrap();
        start(Command::new("sleep").arg("5")).await.unwrap();
        let failed = start(&mut Command::new("false")).await.unwrap_err().to_string();
        assert_eq!(failed, "一打开就退出了，exit status: 1");
        let missing = start(&mut Command::new("synaroute-no-such-terminal")).await.unwrap_err();
        assert_eq!(missing.kind(), std::io::ErrorKind::NotFound);
    }

    /// AppImage 自己的路径都要去掉，用户原来的留着。
    #[test]
    fn paths_inside_the_appimage_are_not_passed_on() {
        let variables = [
            ("XDG_DATA_DIRS", "/tmp/.mount_x/usr/share:/usr/share"),
            ("GTK_PATH", "/tmp/.mount_x/usr/lib/gtk-3.0"),
            ("PATH", "/usr/bin:/tmp/.mount_x/usr/bin:/home/a/.mount_x"),
            ("HOME", "/home/a"),
        ];
        let variables = variables.iter().map(|(name, value)| (name.to_string(), value.to_string()));
        let cleaned = without_folder(variables, "/tmp/.mount_x");
        let cleaned: Vec<_> = cleaned.iter().map(|(name, value)| (name.as_str(), value.as_deref())).collect();
        assert_eq!(cleaned, [("XDG_DATA_DIRS", Some("/usr/share")), ("GTK_PATH", None), ("PATH", Some("/usr/bin:/home/a/.mount_x"))]);
    }
}
