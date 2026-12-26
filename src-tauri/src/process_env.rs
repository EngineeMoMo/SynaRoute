//! 现在新开一个终端会拿到的环境变量。
//!
//! Windows 上，程序的环境变量在它启动时就定下了。安装程序把文件夹登记到系统的 PATH 里，新开的终端
//! 马上能用，一直开着的 SynaRoute 却看不到。所以查找和运行用户装的程序（客户端、npm、CodeGraph、
//! ripgrep……）之前，都重新读一遍登记的那一份。
//!
//! macOS 和 Linux 没有这样的登记，PATH 写在 shell 自己的配置文件里，那里用的还是启动时的那一份。

use std::ffi::{OsStr, OsString};
use std::path::PathBuf;

use tokio::process::Command;

use crate::app_manager::same_path;

type Variables = Vec<(OsString, OsString)>;

pub(crate) struct Environment {
    /// 自己启动时拿到的。
    own: Variables,
    /// 系统里现在登记的。
    registered: Variables,
}

impl Environment {
    pub(crate) fn now() -> Self {
        Self { own: std::env::vars_os().collect(), registered: registered() }
    }

    /// 自己有的不变，登记的只用来补缺。
    pub(crate) fn var(&self, name: &str) -> Option<PathBuf> {
        let name = OsStr::new(name);
        value(&self.own, name).or_else(|| value(&self.registered, name)).map(PathBuf::from)
    }

    /// PATH 里的文件夹，顺序和新终端一样。只有自己才有的，插到原来排在它后面的那一个前面。
    pub(crate) fn path(&self) -> Vec<PathBuf> {
        let mut out = folders(&self.registered);
        let mut next = out.len();
        for dir in folders(&self.own).into_iter().rev() {
            match out.iter().position(|known| same_path(known, &dir)) {
                Some(index) => next = index,
                None => out.insert(next, dir),
            }
        }
        out
    }

    /// 运行用户装的程序：按登记的 PATH 去找，它自己拿到的也是登记的这一份。
    pub(crate) fn command(&self, program: impl AsRef<OsStr>) -> Command {
        let mut command = super::hidden(program);
        self.apply(&mut command);
        command
    }

    /// 让要运行的程序也用上登记的这一份。调用方已经指定的不动。
    pub(crate) fn apply(&self, command: &mut Command) {
        if self.registered.is_empty() {
            return;
        }
        let specified: Vec<OsString> = command.as_std().get_envs().map(|(name, _)| name.to_os_string()).collect();
        let is_specified = |name: &OsStr| specified.iter().any(|known| same_name(known, name));
        for (name, text) in &self.registered {
            if value(&self.own, name).is_none() && !is_specified(name) {
                command.env(name, text);
            }
        }
        if let (false, Ok(path)) = (is_specified(OsStr::new("PATH")), std::env::join_paths(self.path())) {
            command.env("PATH", path);
        }
    }
}

/// 空的算没设。
fn value<'a>(variables: &'a Variables, name: &OsStr) -> Option<&'a OsStr> {
    let (_, value) = variables.iter().find(|(known, _)| same_name(known, name))?;
    Some(value.as_os_str()).filter(|value| !value.is_empty())
}

/// Windows 的变量名不分大小写：登记的是 `Path`，程序里写的是 `PATH`。
fn same_name(a: &OsStr, b: &OsStr) -> bool {
    if cfg!(windows) {
        a.eq_ignore_ascii_case(b)
    } else {
        a == b
    }
}

/// 拆开 PATH，去掉空的和重复的。
fn folders(variables: &Variables) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for dir in value(variables, OsStr::new("PATH")).map(std::env::split_paths).into_iter().flatten() {
        if !dir.as_os_str().is_empty() && !out.iter().any(|known| same_path(known, &dir)) {
            out.push(dir);
        }
    }
    out
}

/// 读不到就是空的，等于只用自己的那一份。
#[cfg(windows)]
fn registered() -> Variables {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{TOKEN_DUPLICATE, TOKEN_QUERY};
    use windows::Win32::System::Environment::{CreateEnvironmentBlock, DestroyEnvironmentBlock};
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    let mut token = HANDLE::default();
    let mut block = std::ptr::null_mut();
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_DUPLICATE, &mut token).is_err() {
            return Variables::new();
        }
        let created = CreateEnvironmentBlock(&mut block, token, false);
        let _ = CloseHandle(token);
        if created.is_err() {
            return Variables::new();
        }
        // 每条以 0 结尾，连着两个 0 就是全部结束。
        let units = block as *const u16;
        let length = (0..).take_while(|&index| (*units.add(index), *units.add(index + 1)) != (0, 0)).count();
        let out = parse(std::slice::from_raw_parts(units, length));
        let _ = DestroyEnvironmentBlock(block);
        out
    }
}

/// 一条接一条的「名字=值」，中间用 0 隔开。以等号开头的记的是各个盘符的当前文件夹，不是变量。
#[cfg(windows)]
fn parse(block: &[u16]) -> Variables {
    use std::os::windows::ffi::OsStringExt;
    let entries = block.split(|&unit| unit == 0).filter_map(|entry| {
        let split = entry.iter().position(|&unit| unit == u16::from(b'=')).filter(|&split| split > 0)?;
        Some((OsString::from_wide(&entry[..split]), OsString::from_wide(&entry[split + 1..])))
    });
    entries.collect()
}

#[cfg(not(windows))]
fn registered() -> Variables {
    Variables::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn variables(list: &[(&str, &str)]) -> Variables {
        list.iter().map(|(name, value)| (name.into(), value.into())).collect()
    }

    /// Windows 上照登记的样子写成 `Path`。
    fn with_path(dirs: &[&str]) -> Variables {
        vec![(if cfg!(windows) { "Path" } else { "PATH" }.into(), std::env::join_paths(dirs).unwrap())]
    }

    #[test]
    fn folders_are_searched_in_the_order_of_a_new_terminal() {
        for (own, registered, expected) in [
            // 开着的时候装了 Node。
            (&["/system", "/tools"][..], &["/system", "/node", "/tools"][..], &["/system", "/node", "/tools"][..]),
            // 开着的时候换了位置：先查新的，旧的仍然查。
            (&["/old", "/system"], &["/new", "/system"], &["/new", "/old", "/system"]),
            // 登记的都有了：和自己的一模一样，从终端启动时多出来的那几个也还在原位。
            (&["/shell", "/system", "/venv", "/tools", "/last"], &["/system", "/tools"], &["/shell", "/system", "/venv", "/tools", "/last"]),
            // 没有登记的那一份：只去掉空的和重复的。
            (&["/b", "", "/a", "/b/"], &[], &["/b", "/a"]),
            (&[], &["/a"], &["/a"]),
        ] {
            let environment = Environment { own: with_path(own), registered: with_path(registered) };
            assert_eq!(environment.path(), expected.iter().map(PathBuf::from).collect::<Vec<_>>(), "{own:?} + {registered:?}");
        }
    }

    #[test]
    fn registered_variables_only_fill_the_gaps() {
        let environment = Environment {
            own: variables(&[("NVM_HOME", "/own"), ("VOLTA_HOME", "")]),
            registered: variables(&[("NVM_HOME", "/later"), ("VOLTA_HOME", "/volta"), ("PNPM_HOME", "/pnpm"), ("FNM_DIR", "")]),
        };
        for (name, expected) in [
            ("NVM_HOME", Some("/own")),
            ("VOLTA_HOME", Some("/volta")),
            ("PNPM_HOME", Some("/pnpm")),
            ("FNM_DIR", None),
            ("BUN_INSTALL", None),
            ("pnpm_home", cfg!(windows).then_some("/pnpm")),
        ] {
            assert_eq!(environment.var(name), expected.map(PathBuf::from), "{name}");
        }
    }

    #[test]
    fn a_program_gets_what_is_missing_and_the_caller_has_the_last_word() {
        let mut environment = Environment { own: variables(&[("NVM_HOME", "/own")]), registered: with_path(&["/node"]) };
        environment.registered.extend(variables(&[("NVM_HOME", "/later"), ("PNPM_HOME", "/pnpm"), ("COREPACK_ENABLE_NETWORK", "1")]));
        let mut command = Command::new("program");
        command.env("COREPACK_ENABLE_NETWORK", "0");
        let changed = |command: &Command| -> Vec<(String, Option<String>)> {
            let text = |value: &OsStr| value.to_string_lossy().into_owned();
            command.as_std().get_envs().map(|(name, value)| (text(name).to_uppercase(), value.map(text))).collect()
        };
        let set = |name: &str, value: &str| (name.to_string(), Some(value.to_string()));

        environment.apply(&mut command);
        assert_eq!(changed(&command), [set("COREPACK_ENABLE_NETWORK", "0"), set("PATH", "/node"), set("PNPM_HOME", "/pnpm")]);

        let mut command = Command::new("program");
        command.env("PATH", "/mine").env_remove("PNPM_HOME").env_remove("COREPACK_ENABLE_NETWORK");
        let before = changed(&command);
        environment.apply(&mut command);
        assert_eq!(changed(&command), before);

        // macOS 和 Linux 上一直是这样：什么都不动。
        environment.registered.clear();
        let mut command = Command::new("program");
        environment.apply(&mut command);
        assert!(changed(&command).is_empty());
    }

    /// 查找和运行用户装的程序，环境变量都从这里拿。绕开它，就又看不到后来登记的了。
    #[test]
    fn programs_of_the_user_are_never_looked_up_past_this() {
        for (source, bypass) in [
            (include_str!("app_manager_search.rs"), "env::var"),
            (include_str!("app_manager_plan.rs"), "env::var"),
            (include_str!("app_manager_plan_command.rs"), "env::var"),
            (include_str!("codegraph.rs"), "env::var"),
            (include_str!("decision/native_discovery.rs"), "env::var"),
            (include_str!("agent_tools.rs"), "hidden("),
            (include_str!("retrieval.rs"), "hidden("),
            (include_str!("decision/native.rs"), "hidden("),
            (include_str!("decision/laya_windows.rs"), "hidden("),
        ] {
            let code = crate::proxy::custom_headers::production_code_only(source);
            assert!(code.contains("Environment::now()") && !code.contains(bypass), "{}", source.lines().next().unwrap());
        }
    }

    #[cfg(windows)]
    #[test]
    fn entries_are_split_at_the_first_equals_sign() {
        let block: Vec<u16> = "=C:=C:\\dir\0OPTS=a=b\0EMPTY=\0LAST=1".encode_utf16().collect();
        assert_eq!(parse(&block), variables(&[("OPTS", "a=b"), ("EMPTY", ""), ("LAST", "1")]));
    }

    /// 直接看注册表里写着什么，和读到的对一遍：系统级、用户级都要在。
    #[cfg(windows)]
    #[test]
    fn every_registered_folder_is_read() {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        let read = folders(&registered());
        let mut checked = 0;
        for (root, key) in [
            (HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            (HKEY_CURRENT_USER, "Environment"),
        ] {
            let key = winreg::RegKey::predef(root).open_subkey(key).unwrap();
            let path: String = key.get_value("Path").unwrap_or_default();
            // 带百分号的要换成变量的值才能比，跳过。
            for dir in std::env::split_paths(&path).filter(|dir| !dir.as_os_str().is_empty() && !dir.to_string_lossy().contains('%')) {
                assert!(read.iter().any(|known| same_path(known, &dir)), "没读到 {}：{read:#?}", dir.display());
                checked += 1;
            }
        }
        assert!(checked > 0);
    }

    #[cfg(windows)]
    const OUTDATED: &str = "SYNAROUTE_OUTDATED_ENVIRONMENT_TEST";

    /// 装好客户端之前就开着的 SynaRoute：下面那条测试用一份过时的环境变量启动它。
    #[cfg(windows)]
    #[tokio::test]
    async fn outdated_process() {
        use crate::app_manager::{run_with_timeout, search};
        use crate::store::decision::native_discovery;
        use winreg::{enums::HKEY_USERS, RegKey, HKEY};
        #[link(name = "advapi32")]
        extern "system" {
            fn RegOverridePredefKey(key: HKEY, replacement: HKEY) -> i32;
        }

        let Some(dir) = std::env::var_os(OUTDATED).map(PathBuf::from) else {
            return;
        };
        let has_program = |dirs: &[PathBuf]| dirs.iter().any(|dir| dir.join("powershell.exe").is_file());
        let environment = Environment::now();
        assert!(!has_program(&folders(&environment.own)), "自己的 PATH 里没有，这条测试才有意义");
        assert_eq!(environment.var("LOCALAPPDATA"), dirs::data_local_dir());

        assert!(has_program(&search::dirs().await), "检测要查的文件夹");
        let manager = crate::app_manager_plan::manager_executable_near(std::path::Path::new("claude.cmd"), "powershell");
        assert!(manager.is_some(), "升级时要找的包管理器");
        // 要运行的程序找得到，它自己看到的也是新的。
        let mut command = crate::proc::hidden("powershell");
        command.args(["-NoProfile", "-NonInteractive", "-Command", "\"$env:LOCALAPPDATA|$env:Path\""]);
        let output = run_with_timeout(&mut command, std::time::Duration::from_secs(60)).await.unwrap();
        let text = String::from_utf8_lossy(&output.stdout).to_lowercase();
        assert!(!text.starts_with('|') && text.contains("windowspowershell"), "{text}");

        // 检测过之后又装了别的，也要找得到，所以每次都得重新读。这里换上一个只有本进程看得到的注册表文件，真正的不动。
        let hive = RegKey::load_app_key(dir.join("registry"), false).unwrap();
        let users: Vec<RegKey> = RegKey::predef(HKEY_USERS)
            .enum_keys()
            .map(|user| hive.create_subkey(format!(r"{}\Environment", user.unwrap())).unwrap().0)
            .collect();
        assert_eq!(unsafe { RegOverridePredefKey(HKEY_USERS, hive.raw_handle()) }, 0);
        for name in ["later", "even-later"] {
            let later = dir.join(name);
            std::fs::create_dir(&later).unwrap();
            std::fs::write(later.join("synaroute-later.exe"), "").unwrap();
            for user in &users {
                user.set_value("Path", &later.as_os_str()).unwrap();
            }
            assert!(search::dirs().await.contains(&later), "「应用」页：{name}");
            let client = native_discovery::executable("synaroute-later").map(PathBuf::from);
            assert_eq!(client, Some(later.join("synaroute-later.exe")), "原生自动思考");
        }

        // 大脑聚合要运行的程序，用一行脚本顶替。
        std::fs::write(dir.join("even-later/codegraph.cmd"), "@echo 1.5.0\r\n").unwrap();
        assert!(crate::proc::hidden("codegraph.cmd").output().await.is_err(), "自己的 PATH 里没有，下面两条才有意义");
        assert!(Environment::now().command("codegraph.cmd").output().await.is_ok());
        assert!(crate::codegraph::resolve().await.is_some_and(|found| found.on_path));
    }

    /// 用每台 Windows 都有的 PowerShell 顶替「后来才装的客户端」：它的文件夹登记在 PATH 里，启动时给的那一份里没有。
    #[cfg(windows)]
    #[test]
    fn what_was_installed_later_is_found_without_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let name = format!("{}::outdated_process", module_path!().split_once("::").unwrap().1);
        let output = crate::proc::hidden(std::env::current_exe().unwrap())
            .args(["--exact", &name, "--nocapture"])
            .env("PATH", dir.path())
            .env_remove("LOCALAPPDATA")
            .env(OUTDATED, dir.path())
            .as_std_mut()
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&output.stdout) + String::from_utf8_lossy(&output.stderr);
        assert!(text.contains("1 passed"), "{text}");
    }
}
