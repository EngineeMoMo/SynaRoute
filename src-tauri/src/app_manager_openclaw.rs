//! OpenClaw 怎么升级：用它自己的命令，还是用装它的那个包管理器。
//!
//! 它自己的 `openclaw update` 会先检查再替换，还会重启后台服务，所以平时都用它。
//! 但 2026.12 起，它先把新版本下载到 `~/.openclaw`，等 Gateway 重启时才换上。没装后台服务、
//! 也没有 Gateway 在运行时，没有谁来换：命令照样报成功，版本却不变，每点一次还多占几百 MB。
//! 这时改用包管理器装它本来要升到的那个版本，再照官方文档让它整理旧数据（平时是它自己升级时顺带做的）。
//! Yarn、Volta 和 Vite+ 装的，还有 Windows 上 Bun 装的，它自己不会升级，也这样办。
//!
//! OpenClaw 正在运行时不能这样换：文件换掉以后，正在运行的 Gateway 会开始报错，也不会自己重启，
//! 整理数据那一步又要等它停下才肯做。所以它自己能升级的留给它，不能的请用户先停掉。
//!
//! 问不出来、看不明白的，一律留给它自己的命令；真没换成，升级后核对版本时会说出来。

use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::{Map, Value};

#[cfg(not(windows))]
use super::shell_single_quote;
use super::{install_with_owner, is_version_argument, run_shell_command};
#[cfg(windows)]
use super::{win_quote_path_for_batch, windows_shell_compatible_path};
use crate::app_manager_updates::{compare_semver, parse_semver};
use crate::proc::{environment::Environment, tree::is_running};

/// 每条查询的时限。平时两到五秒。
const QUERY_TIMEOUT: Duration = Duration::from_secs(60);

/// 运行它自己的一条命令。`arguments` 只能是写死的参数和核对过的版本号，所以不再加引号。
fn own_command(launcher: &Path, arguments: &str) -> Option<String> {
    #[cfg(windows)]
    {
        let launcher = windows_shell_compatible_path(launcher);
        Some(format!("{} {arguments}", win_quote_path_for_batch(launcher.to_str()?)))
    }
    #[cfg(not(windows))]
    {
        let bin = launcher.parent()?;
        let path_text = bin.to_string_lossy();
        let scoped_runtime = [
            "/.nvm/versions/node/",
            "/mise/installs/node/",
            "/fnm/node-versions/",
            "/.asdf/installs/nodejs/",
        ]
        .iter()
        .any(|marker| path_text.contains(marker))
            && bin.join("node").is_file();
        let runtime = if scoped_runtime {
            format!("PATH={}:\"$PATH\" ", shell_single_quote(bin.to_str()?))
        } else {
            String::new()
        };
        Some(format!("{runtime}{} {arguments}", shell_single_quote(launcher.to_str()?)))
    }
}

/// 用户给 OpenClaw 做的设置里，升级要看的几项。
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Settings {
    /// 选了哪条更新通道。没选就是空的。
    channel: Option<String>,
    /// 有没有配置文件。
    configured: bool,
    /// 它放数据的文件夹。
    state: PathBuf,
}

impl Settings {
    pub(crate) fn read() -> Self {
        // 测试不看这台电脑上真正的设置。
        if cfg!(test) {
            return Self::default();
        }
        let environment = Environment::now();
        Self::read_from(|name| environment.var(name), dirs::home_dir().unwrap_or_default())
    }

    /// 文件在哪里，照它自己的规则找。
    fn read_from(var: impl Fn(&str) -> Option<PathBuf>, home: PathBuf) -> Self {
        let state = var("OPENCLAW_STATE_DIR").unwrap_or_else(|| {
            let profile = var("OPENCLAW_PROFILE").filter(|name| !name.as_os_str().eq_ignore_ascii_case("default"));
            let suffix = profile.map(|name| format!("-{}", name.display())).unwrap_or_default();
            var("OPENCLAW_HOME").unwrap_or(home).join(format!(".openclaw{suffix}"))
        });
        let text = std::fs::read_to_string(var("OPENCLAW_CONFIG_PATH").unwrap_or_else(|| state.join("openclaw.json")));
        let config = text.as_deref().ok().and_then(|text| {
            jsonc_parser::parse_to_serde_value::<Value>(text.trim_start_matches('\u{feff}'), &Default::default()).ok()
        });
        let channel = config.as_ref().and_then(|config| config["update"]["channel"].as_str());
        Self { channel: channel.map(|name| name.trim().to_ascii_lowercase()), configured: text.is_ok(), state }
    }

    /// 装着的这一版跟着哪条通道走：选过的优先，没选就看它是哪种版本。照它自己的规则。
    pub(crate) fn channel(&self, installed: Option<&str>) -> Channel {
        match self.channel.as_deref() {
            Some("extended-stable") => return Channel::ExtendedStable,
            Some("beta") => return Channel::Beta,
            // dev 用的是源码，没有发布的版本可以比。
            Some("stable" | "dev") => return Channel::Stable,
            _ => {}
        }
        match installed.and_then(parse_semver) {
            Some((_, pre)) if pre.iter().any(|part| part.split('-').any(|word| word == "beta")) => Channel::Beta,
            // 每个月的第 33 版起，是留给长期稳定版的。
            Some(([year, _, patch], pre)) if year >= 1000 && patch >= 33 && pre.is_empty() => Channel::ExtendedStable,
            _ => Channel::Stable,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Channel {
    Stable,
    ExtendedStable,
    Beta,
}

impl Channel {
    /// 这条通道现在的最新版本。`tags` 是 npm 上登记的各个标签。
    pub(crate) fn newest(self, tags: &Map<String, Value>) -> Option<String> {
        let tag = |name: &str| tags.get(name)?.as_str();
        let version = match self {
            Self::Stable => tag("latest")?,
            // 查不到就是查不到，不能换成别的通道的。
            Self::ExtendedStable => tag("extended-stable")?,
            // 测试版发布一阵子之后，可能反而比正式版旧。
            Self::Beta => match (tag("beta"), tag("latest")) {
                (Some(beta), Some(latest)) if compare_semver(beta, latest) == Some(Ordering::Less) => latest,
                (beta, latest) => beta.or(latest)?,
            },
        };
        Some(version.to_string())
    }
}

/// 升级命令。`install` 是让装它的那个包管理器 `owner` 装新版本的命令。
pub(super) async fn update_command(
    launcher: &Path,
    real: &Path,
    (owner, install): (&str, String),
    broken: bool,
    settings: &Settings,
) -> Result<String, String> {
    // 坏掉的那一份跑不了它自己的升级，只能重装。
    let updates_itself = !broken && matches!(owner, "npm" | "pnpm" | "bun") && (owner != "bun" || cfg!(not(windows)));
    let command = if updates_itself {
        match left_waiting(launcher, settings).await {
            Some((version, configured)) => install_with_owner("openclaw", launcher, real, &version)
                .await
                .and_then(|(_, install)| then_tidy_up(launcher, install, configured)),
            None => own_command(launcher, "update --yes"),
        }
    } else if in_use(&settings.state) {
        return Err("OpenClaw 正在运行，现在升级会让它出错。请先停掉它的 Gateway，再点升级，完成后重新启动。".to_string());
    } else {
        then_tidy_up(launcher, install, settings.configured)
    };
    command.ok_or_else(|| "无法生成 OpenClaw 的升级命令。".to_string())
}

/// 装完接着让它整理旧数据。没配置过就没有旧数据；这时跑它，反而会多出一份配置文件。
fn then_tidy_up(launcher: &Path, install: String, configured: bool) -> Option<String> {
    if !configured {
        return Some(install);
    }
    let tidy_up = own_command(launcher, "doctor --fix --non-interactive")?;
    let call = if cfg!(windows) { "call " } else { "" };
    Some(format!("{install} && {call}{tidy_up}"))
}

/// 它自己的升级会不会停在「准备好了」。会的话，返回它要升到的版本，以及 OpenClaw 配置过没有。
async fn left_waiting(launcher: &Path, settings: &Settings) -> Option<(String, bool)> {
    if in_use(&settings.state) {
        return None;
    }
    // 只能一条一条问：同时跑两个 OpenClaw，它们会抢同一把数据库锁，其中一条就只回报错误。
    let gateway = ask(launcher, "gateway status --json").await.filter(no_gateway)?;
    let config = &gateway["config"]["cli"];
    // 登录 shell 里可能另外指定了文件夹，我们读设置时看不到，它答得出来。
    if config["path"].as_str().and_then(|path| Path::new(path).parent()).is_some_and(in_use) {
        return None;
    }
    let version = waiting_version(&ask(launcher, "update --dry-run --json").await?)?;
    Some((version, config["exists"] != false))
}

async fn ask(launcher: &Path, arguments: &str) -> Option<Value> {
    let output = run_shell_command(&own_command(launcher, arguments)?, QUERY_TIMEOUT).await.ok()?;
    json_in(&String::from_utf8_lossy(&output.stdout))
}

/// 登录 shell 的配置可能先打印别的东西，只取 JSON 那一段。
fn json_in(text: &str) -> Option<Value> {
    serde_json::from_str(text.get(text.find('{')?..=text.rfind('}')?)?).ok()
}

/// 没装后台服务，也没有 Gateway 在它的端口上运行。查不清的不算。
fn no_gateway(status: &Value) -> bool {
    let service = &status["service"];
    service["loadState"]["status"] == "not-loaded"
        && service["command"].is_null()
        && status["port"]["status"] == "free"
}

/// 有没有 OpenClaw 正在用 `state` 里的数据。Gateway 启动时指定了别的端口的话，问状态时查的还是默认端口，
/// 看不出来；它运行时留着的锁文件里写着进程号。
fn in_use(state: &Path) -> bool {
    let folders = std::fs::read_dir(state.join("tmp")).into_iter().flatten().flatten();
    folders.filter(|folder| folder.file_name().to_string_lossy().starts_with("openclaw")).any(|folder| {
        match std::fs::read(folder.path().join("gateway.state.lock")) {
            Ok(text) => {
                let lock: Value = serde_json::from_slice(&text).unwrap_or_default();
                lock["pid"].as_u64().and_then(|pid| pid.try_into().ok()).is_some_and(is_running)
            }
            // Windows 上，别的程序锁着的文件读不出来。
            Err(error) => error.kind() != std::io::ErrorKind::NotFound,
        }
    })
}

/// 新版本要等 Gateway 重启才换上时，返回那个版本。旧一些的 OpenClaw 会当场换好，不在此列。
fn waiting_version(preview: &Value) -> Option<String> {
    let steps = preview["actions"].as_array()?;
    let waits = steps.iter().filter_map(Value::as_str).any(|step| step.contains("activate the prepared release"));
    let version = preview["targetVersion"].as_str()?;
    let newer = compare_semver(version, preview["currentVersion"].as_str()?) == Some(Ordering::Greater);
    // 它自己都会拒绝的升级，不能绕开它硬装。
    let refused = !preview["failures"].is_null();
    (waits && newer && !refused && is_version_argument(version)).then(|| version.to_string())
}

/// 它自己升级时不动 npm 包，只在包里留下 `.openclaw-launcher`，指向新的启动文件；旁边的 `openclaw`
/// 就是正在用的那一版。返回那一版的文件夹。没有转过去，或者那个启动文件没了，它用的还是包里这一版。
pub(crate) fn release_in_use(package: &Path) -> Option<PathBuf> {
    let marker = std::fs::read_to_string(package.join(".openclaw-launcher")).ok()?;
    let launcher = Path::new(marker.trim());
    launcher.is_file().then(|| launcher.with_file_name("openclaw"))
}

/// 它答版本号时只看包里登记的，别的命令都要用到 `dist/entry`。文件没装全时，问版本照样答得出来，
/// 别的什么都跑不了。
pub(crate) fn is_incomplete(package: &Path) -> bool {
    !["js", "mjs"].iter().any(|extension| package.join("dist/entry").with_extension(extension).is_file())
}

/// 版本没变时补一句原因，让人知道下一步该做什么。
pub(crate) fn waiting_note(said: &str) -> &'static str {
    if said.contains("is prepared") {
        "OpenClaw 已经下载好新版本，要等它的 Gateway 下次启动才会换上。"
    } else {
        ""
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager::{tests::write_script, CliProbe};
    use crate::app_manager_plan_command::{plan_update, tests::npm_copy};
    use serde_json::json;

    /// 没装服务、没在运行时，`openclaw gateway status --json` 里用得到的几项。
    fn idle() -> Value {
        json!({
            "service": { "loaded": false, "loadState": { "status": "not-loaded" }, "command": null },
            "config": { "cli": { "exists": true, "valid": true } },
            "port": { "port": 18789, "status": "free" },
        })
    }

    /// `openclaw update --dry-run --json` 里用得到的几项，照 2026.12.18 的样子。
    fn preview() -> Value {
        json!({
            "currentVersion": "2026.12.18",
            "targetVersion": "2026.12.21",
            "actions": [
                "Prepare package release openclaw@2026.12.21 under the state directory",
                "Restart the Gateway to activate the prepared release (without a Gateway service, at its next start)",
            ],
        })
    }

    fn with(mut value: Value, pointer: &str, replacement: Value) -> Value {
        *value.pointer_mut(pointer).unwrap() = replacement;
        value
    }

    /// 换成一个会照着文件回答的替身，并记下它被问了什么。返回记录文件。
    fn answer(launcher: &Path, gateway: &Value, preview: &Value) -> std::path::PathBuf {
        let program = std::fs::canonicalize(launcher).unwrap();
        let dir = program.parent().unwrap();
        std::fs::write(dir.join("gateway.json"), gateway.to_string()).unwrap();
        std::fs::write(dir.join("update.json"), preview.to_string()).unwrap();
        let log = dir.join("asked.txt");
        #[cfg(windows)]
        let script = "@rem node_modules\\openclaw\\\r\n@echo %*>>\"%~dp0asked.txt\"\r\n@type \"%~dp0%1.json\"\r\n".to_string();
        #[cfg(unix)]
        let script = format!("#!/bin/sh\necho \"$*\" >> '{0}/asked.txt'\ncat '{0}'/\"$1.json\"\n", dir.display());
        write_script(&program, &script);
        log
    }

    async fn planned(launcher: &str, version: &str, target: Option<&str>) -> String {
        let local = CliProbe { version: Some(version.into()), broken: false };
        plan_update("openclaw", launcher, &local, target).await.unwrap().command
    }

    /// 没有谁来换上新版本时，用 npm 装它要升到的那个版本，再让它整理旧数据。
    #[tokio::test]
    async fn without_a_gateway_npm_installs_the_version_openclaw_would_pick() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        let log = answer(Path::new(&copy), &idle(), &preview());
        let command = planned(&copy, "2026.12.18", None).await;
        let (install, tidy_up) = command.split_once(" && ").expect(&command);
        assert!(install.contains(" install -g --prefix ") && install.contains("openclaw@2026.12.21"), "{install}");
        assert!(install.ends_with(" --ignore-scripts=false --allow-scripts=openclaw"), "{install}");
        // Windows 上不写 call，装完就不会接着跑后面这一条。
        assert_eq!(tidy_up.starts_with("call "), cfg!(windows), "{tidy_up}");
        assert!(tidy_up.contains(&own_command(Path::new(&copy), "doctor --fix --non-interactive").unwrap()), "{tidy_up}");
        assert!(!command.contains("update --yes"), "{command}");

        let asked = std::fs::read_to_string(&log).unwrap();
        let asked: Vec<&str> = asked.lines().map(str::trim).collect();
        assert_eq!(asked, ["gateway status --json", "update --dry-run --json"], "只问，不动它的东西");

        // 从来没配置过的，不替它生成配置。
        let fresh = with(idle(), "/config/cli/exists", json!(false));
        answer(Path::new(&copy), &fresh, &preview());
        assert!(!planned(&copy, "2026.12.18", None).await.contains("doctor"));
    }

    /// 真的 OpenClaw 同时跑两条命令时，后一条拿不到数据库锁，只回报错误。替身也照这样做。
    #[tokio::test]
    async fn the_questions_are_asked_one_after_the_other() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        answer(Path::new(&copy), &idle(), &preview());
        let program = std::fs::canonicalize(&copy).unwrap();
        #[cfg(windows)]
        let script = "@rem node_modules\\openclaw\\\r\n@mkdir \"%~dp0lock\" 2>nul || exit /b 1\r\n\
            @ping -n 2 127.0.0.1 >nul\r\n@type \"%~dp0%1.json\"\r\n@rmdir \"%~dp0lock\"\r\n"
            .to_string();
        #[cfg(unix)]
        let script = format!(
            "#!/bin/sh\ncd '{}' && mkdir lock 2>/dev/null || exit 1\nsleep 1\ncat \"$1.json\"\nrmdir lock\n",
            program.parent().unwrap().display()
        );
        write_script(&program, &script);
        let command = planned(&copy, "2026.12.18", None).await;
        assert!(command.contains("openclaw@2026.12.21"), "{command}");
    }

    /// 装着测试版时，它按自己的规则就会升到测试版通道最新的那个，不用另外告诉它。
    #[tokio::test]
    async fn a_beta_copy_gets_the_version_openclaw_picks_itself() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.21-beta.1");
        // 正式版比测试版新时，它会带到正式版上。
        for offered in ["2026.12.21-beta.3", "2026.12.21"] {
            let mut beta = with(preview(), "/currentVersion", json!("2026.12.21-beta.1"));
            beta["targetVersion"] = json!(offered);
            let log = answer(Path::new(&copy), &idle(), &beta);
            let command = planned(&copy, "2026.12.21-beta.1", Some(offered)).await;
            assert!(command.split([' ', '\'']).any(|word| word == format!("openclaw@{offered}")), "{command}");
            let asked = std::fs::read_to_string(&log).unwrap();
            assert!(asked.lines().any(|line| line.trim() == "update --dry-run --json"), "{asked}");

            answer(Path::new(&copy), &with(idle(), "/port/status", json!("busy")), &beta);
            let command = planned(&copy, "2026.12.21-beta.1", Some(offered)).await;
            assert!(command.ends_with(" update --yes"), "{command}");
        }
    }

    fn settings(state: &Path, configured: bool) -> Settings {
        Settings { configured, state: state.to_path_buf(), ..Settings::default() }
    }

    /// 它运行时留着的锁文件。
    fn lock(state: &Path, content: &str) -> PathBuf {
        let folder = state.join("tmp").join(if cfg!(windows) { "openclaw" } else { "openclaw-501" });
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("gateway.state.lock"), content).unwrap();
        folder.join("gateway.state.lock")
    }

    /// Yarn、Volta 和 Vite+ 装的，它自己不会升级；坏掉的跑不了它自己的升级。装完都要让它整理旧数据。
    #[tokio::test]
    async fn a_copy_it_cannot_update_itself_is_installed_and_then_tidied_up() {
        let tmp = tempfile::tempdir().unwrap();
        let launcher = tmp.path().join("openclaw.cmd");
        let install = |owner| (owner, "add openclaw@latest".to_string());
        let doctor = own_command(&launcher, "doctor --fix --non-interactive").unwrap();
        let call = if cfg!(windows) { "call " } else { "" };
        for (owner, broken) in [("yarn", false), ("volta", false), ("vite", false), ("npm", true), ("pnpm", true), ("bun", true)] {
            let plan = |configured| {
                let settings = settings(tmp.path(), configured);
                let launcher = &launcher;
                async move { update_command(launcher, launcher, install(owner), broken, &settings).await.unwrap() }
            };
            assert_eq!(plan(true).await, format!("add openclaw@latest && {call}{doctor}"), "{owner}");
            assert_eq!(plan(false).await, "add openclaw@latest", "{owner}：没配置过的，不替它生成配置");
        }
        // Bun 装的，在 Windows 上它不会升级自己，在别的系统上会。
        let bun = update_command(&launcher, &launcher, install("bun"), false, &settings(tmp.path(), true)).await.unwrap();
        assert_eq!(bun.starts_with("add "), cfg!(windows), "{bun}");
    }

    /// 换了端口的 Gateway，问状态时看不出来。它在运行就不能动它的文件。
    #[tokio::test]
    async fn the_files_of_a_running_openclaw_are_never_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        answer(Path::new(&copy), &idle(), &preview());
        let (launcher, state) = (Path::new(&copy), tmp.path().join("state"));
        let real = std::fs::canonicalize(launcher).unwrap();
        let settings = settings(&state, true);
        let plan = |owner, broken| update_command(launcher, &real, (owner, "install".to_string()), broken, &settings);
        let owners = [("yarn", false), ("volta", false), ("vite", false), ("npm", true)];

        let running = json!({ "pid": std::process::id(), "port": 19101, "role": "gateway" }).to_string();
        // 它写短了的内容，会在后面补空白。刚启动时，写的还是别的角色。
        for held in [format!("{running}   \n\t "), running.replace("gateway", "agent-embedded")] {
            lock(&state, &held);
            assert!(plan("npm", false).await.unwrap().ends_with(" update --yes"), "{held}");
            for (owner, broken) in owners {
                let error = plan(owner, broken).await.unwrap_err();
                assert!(error.contains("请先停掉"), "{owner}: {error}");
            }
        }
        // 没停干净时留下的旧文件不算。
        for stale in [r#"{"pid":4294967292,"role":"gateway"}"#, r#"{"role":"gateway"}"#, "", "not json"] {
            lock(&state, stale);
            assert!(plan("npm", false).await.unwrap().contains("openclaw@2026.12.21"), "{stale}");
            for (owner, broken) in owners {
                assert!(plan(owner, broken).await.is_ok(), "{owner}: {stale}");
            }
        }
    }

    /// Windows 上，被别的程序锁着的文件读不出来。这正说明它在运行。
    #[cfg(windows)]
    #[test]
    fn a_lock_file_that_cannot_be_read_means_it_is_running() {
        use std::os::windows::fs::OpenOptionsExt;
        let state = tempfile::tempdir().unwrap();
        assert!(!in_use(state.path()));
        let file = lock(state.path(), "{}");
        assert!(!in_use(state.path()));
        let held = std::fs::OpenOptions::new().write(true).share_mode(0).open(file).unwrap();
        assert!(in_use(state.path()));
        drop(held);
        assert!(!in_use(state.path()));
    }

    /// 登录 shell 里指定的文件夹，我们读不到，它自己答得出来。
    #[tokio::test]
    async fn the_folder_openclaw_names_is_checked_too() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        let state = tmp.path().join("elsewhere");
        let mut status = idle();
        status["config"]["cli"]["path"] = json!(state.join("openclaw.json"));
        answer(Path::new(&copy), &status, &preview());
        assert!(planned(&copy, "2026.12.18", None).await.contains("openclaw@2026.12.21"));
        lock(&state, &json!({ "pid": std::process::id() }).to_string());
        assert!(planned(&copy, "2026.12.18", None).await.ends_with(" update --yes"));
    }

    /// 设置放在哪里、怎么写，都照 OpenClaw 自己的规则。
    #[test]
    fn settings_are_read_from_where_openclaw_keeps_them() {
        let tmp = tempfile::tempdir().unwrap();
        let (home, other) = (tmp.path().join("home"), tmp.path().join("other"));
        let write = |file: PathBuf, text: &str| {
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(file, text).unwrap();
        };
        let read = |set: &[(&str, &Path)]| {
            let var = |name: &str| set.iter().find(|(key, _)| *key == name).map(|(_, value)| value.to_path_buf());
            let found = Settings::read_from(var, home.clone());
            (found.channel, found.configured, found.state)
        };
        let default = home.join(".openclaw");
        assert_eq!(read(&[]), (None, false, default.clone()));
        // 可以写注释、省掉引号、多写逗号；记事本还会在开头加一个看不见的记号。
        write(default.join("openclaw.json"), "\u{feff}{ // 我的\n update: { 'channel': \" Beta\", }, }");
        assert_eq!(read(&[]), (Some("beta".into()), true, default.clone()));
        write(default.join("openclaw.json"), "{");
        assert_eq!(read(&[]), (None, true, default.clone()), "写坏了也算配置过");

        write(home.join(".openclaw-work/openclaw.json"), r#"{"update":{"channel":"extended-stable"}}"#);
        let work = (Some("extended-stable".to_string()), true, home.join(".openclaw-work"));
        assert_eq!(read(&[("OPENCLAW_PROFILE", Path::new("work"))]), work);
        assert_eq!(read(&[("OPENCLAW_PROFILE", Path::new("Default"))]).2, default);
        assert_eq!(read(&[("OPENCLAW_HOME", &other)]).2, other.join(".openclaw"));
        assert_eq!(read(&[("OPENCLAW_STATE_DIR", &other), ("OPENCLAW_PROFILE", Path::new("work"))]), (None, false, other.clone()));
        // 单独指定了配置文件的，数据还在原来的地方。
        write(other.join("my.json"), r#"{"update":{"channel":"stable"}}"#);
        assert_eq!(read(&[("OPENCLAW_CONFIG_PATH", &other.join("my.json"))]), (Some("stable".into()), true, default));
    }

    /// 选过通道的以选的为准；没选过，看装着的是哪种版本。和它自己的判断一样。
    #[test]
    fn the_channel_follows_the_setting_and_otherwise_the_installed_version() {
        let channel = |chosen: Option<&str>, installed: &str| {
            Settings { channel: chosen.map(str::to_string), ..Settings::default() }.channel(Some(installed))
        };
        for (installed, expected) in [
            ("2026.12.21", Channel::Stable),
            ("2026.11.32", Channel::Stable),
            ("2026.11.33", Channel::ExtendedStable),
            ("2026.11.35", Channel::ExtendedStable),
            ("2026.12.24-beta.1", Channel::Beta),
            ("2026.11.35-beta.1", Channel::Beta),
            // 重新发过一次的正式版，不是测试版。
            ("2026.11.35-2", Channel::Stable),
            ("1.0.40", Channel::Stable),
            ("nightly", Channel::Stable),
        ] {
            assert_eq!(channel(None, installed), expected, "{installed}");
            assert_eq!(channel(Some("something-new"), installed), expected, "{installed}");
            for (chosen, expected) in [
                ("stable", Channel::Stable),
                ("extended-stable", Channel::ExtendedStable),
                ("beta", Channel::Beta),
                ("dev", Channel::Stable),
            ] {
                assert_eq!(channel(Some(chosen), installed), expected, "{chosen} {installed}");
            }
        }
        assert_eq!(Settings::default().channel(None), Channel::Stable);
    }

    #[test]
    fn each_channel_offers_its_own_newest_version() {
        let newest = |channel: Channel, tags: Value| channel.newest(tags.as_object().unwrap());
        let tags = json!({ "latest": "2026.12.21", "extended-stable": "2026.11.35", "beta": "2026.12.24-beta.1" });
        assert_eq!(newest(Channel::Stable, tags.clone()).as_deref(), Some("2026.12.21"));
        assert_eq!(newest(Channel::ExtendedStable, tags.clone()).as_deref(), Some("2026.11.35"));
        assert_eq!(newest(Channel::Beta, tags.clone()).as_deref(), Some("2026.12.24-beta.1"));
        // 正式版已经比测试版新时，选了测试版的也升到正式版。
        assert_eq!(newest(Channel::Beta, with(tags, "/latest", json!("2026.12.24"))).as_deref(), Some("2026.12.24"));
        // 查不到长期稳定版时，不能拿别的通道的来充数。
        let only = json!({ "latest": "2026.12.21" });
        assert_eq!(newest(Channel::ExtendedStable, only.clone()), None);
        assert_eq!(newest(Channel::Beta, only).as_deref(), Some("2026.12.21"));
    }

    /// 装了服务、正在运行，或者查不清楚：都留给它自己。
    #[test]
    fn a_service_or_a_running_gateway_leaves_the_update_to_openclaw() {
        assert!(no_gateway(&idle()));
        for (pointer, value) in [
            ("/service/loadState/status", json!("loaded")),
            ("/service/loadState/status", json!("unknown")),
            ("/service/command", json!({ "programArguments": ["node"] })),
            ("/port/status", json!("busy")),
            ("/port/status", json!("unknown")),
            ("/service", json!({})),
        ] {
            assert!(!no_gateway(&with(idle(), pointer, value.clone())), "{pointer}: {value}");
        }
        assert!(!no_gateway(&json!({ "error": "config invalid" })));
    }

    /// 当场就能换好的、没有更新的、它自己会拒绝的，都不能改用 npm。
    #[test]
    fn only_a_newer_version_that_would_be_left_waiting_is_installed_directly() {
        assert_eq!(waiting_version(&preview()).as_deref(), Some("2026.12.21"));
        let in_place = json!(["Run global package manager update with spec openclaw@latest", "Restart the Gateway service"]);
        for (pointer, value) in [
            ("/actions", in_place),
            ("/actions", json!([])),
            ("/targetVersion", json!("2026.12.18")),
            ("/targetVersion", json!("2026.11.34")),
            ("/targetVersion", json!(null)),
            // 要写进命令行的，只能是版本号。
            ("/targetVersion", json!("2026.12.21-a&calc")),
        ] {
            assert_eq!(waiting_version(&with(preview(), pointer, value.clone())), None, "{pointer}: {value}");
        }
        let mut refused = preview();
        refused["failures"] = json!([{ "reason": "node-version" }]);
        assert_eq!(waiting_version(&refused), None);
    }

    #[test]
    fn json_is_found_behind_a_login_greeting() {
        assert_eq!(json_in("Welcome back!\n{\"a\":{\"b\":1}}\n"), Some(json!({ "a": { "b": 1 } })));
        for text in ["", "no such command", "} {", "{\"a\":"] {
            assert_eq!(json_in(text), None, "{text:?}");
        }
    }
}
