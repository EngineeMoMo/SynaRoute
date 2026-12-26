//! npm 装的 OpenClaw 怎么升级：用它自己的命令，还是直接用 npm 装。
//!
//! 它自己的 `openclaw update` 会先检查再替换，还会重启后台服务，所以平时都用它。
//! 但 2026.12 起，它先把新版本下载到 `~/.openclaw`，等 Gateway 重启时才换上。没装后台服务、
//! 也没有 Gateway 在运行时，没有谁来换：命令照样报成功，版本却不变，每点一次还多占几百 MB。
//! 这时改用 npm 装它本来要升到的那个版本，再照官方文档让它整理旧数据（平时是它自己升级时顺带做的）。
//!
//! 问不出来、看不明白的，一律留给它自己的命令；真没换成，升级后核对版本时会说出来。

use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::Value;

#[cfg(not(windows))]
use super::shell_single_quote;
use super::{is_version_argument, run_shell_command};
#[cfg(windows)]
use super::{win_quote_path_for_batch, windows_shell_compatible_path};
use crate::app_manager_updates::compare_semver;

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

/// 升级命令。`npm_install` 给出用 npm 装某个版本的命令，找不到 npm 时是 `None`。
pub(super) async fn update_command(
    launcher: &Path,
    target_version: Option<&str>,
    npm_install: impl Fn(&str) -> Option<String>,
) -> Option<String> {
    let tag = target_version.map(|version| format!(" --tag {version}")).unwrap_or_default();
    if let Some((version, configured)) = left_waiting(launcher, &tag).await {
        if let Some(install) = npm_install(&version) {
            // 没配置过就没有旧数据；这时跑它，反而会多出一份配置文件。
            if !configured {
                return Some(install);
            }
            let tidy_up = own_command(launcher, "doctor --fix --non-interactive")?;
            let call = if cfg!(windows) { "call " } else { "" };
            return Some(format!("{install} && {call}{tidy_up}"));
        }
    }
    own_command(launcher, &format!("update --yes{tag}"))
}

/// 它自己的升级会不会停在「准备好了」。会的话，返回它要升到的版本，以及 OpenClaw 配置过没有。
async fn left_waiting(launcher: &Path, tag: &str) -> Option<(String, bool)> {
    // 只能一条一条问：同时跑两个 OpenClaw，它们会抢同一把数据库锁，其中一条就只回报错误。
    let gateway = ask(launcher, "gateway status --json").await.filter(no_gateway)?;
    let version = waiting_version(&ask(launcher, &format!("update --dry-run --json{tag}")).await?)?;
    Some((version, gateway["config"]["cli"]["exists"] != false))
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
        let without_npm = update_command(Path::new(&copy), None, |_| None).await.unwrap();
        assert!(without_npm.ends_with(" update --yes"), "{without_npm}");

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

    /// 预发布版要按查到的那个版本去问、去装。
    #[tokio::test]
    async fn a_prerelease_copy_is_asked_about_the_offered_version() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = npm_copy(tmp.path(), "openclaw", "openclaw", "2026.12.21-beta.1");
        let mut beta = with(preview(), "/currentVersion", json!("2026.12.21-beta.1"));
        beta["targetVersion"] = json!("2026.12.21-beta.3");
        let log = answer(Path::new(&copy), &idle(), &beta);
        let command = planned(&copy, "2026.12.21-beta.1", Some("2026.12.21-beta.3")).await;
        assert!(command.contains("openclaw@2026.12.21-beta.3"), "{command}");
        let asked = std::fs::read_to_string(&log).unwrap();
        assert!(asked.contains("update --dry-run --json --tag 2026.12.21-beta.3"), "{asked}");

        // 留给它自己升级时也一样。
        answer(Path::new(&copy), &with(idle(), "/port/status", json!("busy")), &beta);
        let command = planned(&copy, "2026.12.21-beta.1", Some("2026.12.21-beta.3")).await;
        assert!(command.ends_with(" update --yes --tag 2026.12.21-beta.3"), "{command}");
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
