//! 官方发布源探测：Claude / Codex / CodeBuddy / Agy / OpenCode / Copilot / Hermes / OMP / Homebrew。

use std::cmp::Ordering;
use std::path::Path;
use std::time::Duration;

use crate::app_manager;
use crate::app_manager_updates::{
    claude_release_channel, claude_update_channel, compare_semver, drop_latest_behind_local,
    extract_version, fetch_github_latest_version, fetch_npm_dist_tags, fetch_npm_latest_for_app,
    fetch_npm_stable_latest, fetch_pypi_latest_version, github_release_version_from_json,
    hedge_with_fallback, parse_semver, prefer_primary_with_late_fallback,
    race_first_some, release_display_version, stable_npm_latest_from_dist_tags,
    version_is_prerelease, LATEST_PROBE_HEDGE_DELAY, LATEST_PROBE_TIMEOUT,
    NPM_PACKAGE_FOR_OPENCODE_V2,
};

async fn fetch_claude_official_release(
    client: &reqwest::Client,
    channel: Option<&str>,
) -> Option<String> {
    let response = client
        .get(format!(
            "https://downloads.claude.ai/claude-code-releases/{}",
            claude_release_channel(channel)
        ))
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let text = response.text().await.ok()?;
    release_display_version(text.trim())
}

fn claude_native_npm_fallback_version(
    dist_tags: &serde_json::Map<String, serde_json::Value>,
    channel: Option<&str>,
) -> Option<String> {
    dist_tags
        .get(claude_release_channel(channel))
        .and_then(|value| value.as_str())
        .and_then(release_display_version)
}

pub(crate) async fn fetch_claude_native_latest_version(
    client: &reqwest::Client,
    local: Option<&str>,
) -> Option<String> {
    let channel = tokio::task::spawn_blocking(claude_update_channel)
        .await
        .ok()
        .flatten();
    let channel_ref = channel.as_deref();
    hedge_with_fallback(
        fetch_claude_official_release(client, channel_ref),
        || async move {
            let dist_tags = fetch_npm_dist_tags(client, "@anthropic-ai/claude-code").await?;
            drop_latest_behind_local(
                claude_native_npm_fallback_version(&dist_tags, channel_ref),
                local,
            )
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

async fn fetch_codex_official_channel_release(client: &reqwest::Client) -> Option<String> {
    let response = client
        .get("https://releases.openai.com/codex/channels/latest")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let info: serde_json::Value = response.json().await.ok()?;
    info.get("tag_name")
        .and_then(|value| value.as_str())
        .map(|tag| tag.trim_start_matches("rust-v").trim_start_matches('v'))
        .and_then(release_display_version)
}

pub(crate) async fn fetch_codex_installer_release(
    client: &reqwest::Client,
    local: Option<&str>,
) -> Option<String> {
    hedge_with_fallback(
        fetch_codex_official_channel_release(client),
        || async move {
            let github = async move {
                drop_latest_behind_local(
                    fetch_github_latest_version(client, "openai/codex").await,
                    local,
                )
            };
            let npm = async move {
                drop_latest_behind_local(
                    fetch_npm_stable_latest(client, "@openai/codex").await,
                    local,
                )
            };
            race_first_some(github, npm).await
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

async fn fetch_codebuddy_cos_release(client: &reqwest::Client) -> Option<String> {
    let response = client
        .get("https://acc-1258344699.cos.accelerate.myqcloud.com/@tencent-ai/codebuddy-code/releases/latest")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let text = response.text().await.ok()?;
    release_display_version(text.trim())
}

pub(crate) async fn fetch_codebuddy_installer_release(
    client: &reqwest::Client,
    local: Option<&str>,
) -> Option<String> {
    hedge_with_fallback(
        fetch_codebuddy_cos_release(client),
        || async move {
            drop_latest_behind_local(
                fetch_npm_stable_latest(client, "@tencent-ai/codebuddy-code").await,
                local,
            )
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

pub(crate) async fn fetch_agy_latest_version(client: &reqwest::Client) -> Option<String> {
    let os = match std::env::consts::OS {
        "macos" => "darwin",
        "linux" => "linux",
        "windows" => "windows",
        _ => return None,
    };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "amd64",
        "aarch64" => "arm64",
        _ => return None,
    };
    let url = format!(
        "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/{os}_{arch}.json"
    );
    let response = client
        .get(url)
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let json: serde_json::Value = response.json().await.ok()?;
    json.get("version")
        .and_then(|value| value.as_str())
        .and_then(release_display_version)
}

async fn fetch_opencode_v2_installer_version(client: &reqwest::Client) -> Option<String> {
    let response = client
        .get("https://opencode.ai/update/api/latest/cli/npm")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let metadata: serde_json::Value = response.json().await.ok()?;
    let version = release_display_version(metadata.get("version")?.as_str()?)?;
    (parse_semver(&version).is_some_and(|(core, _)| core[0] >= 2)).then_some(version)
}

async fn fetch_opencode_v2_npm_fallback(client: &reqwest::Client) -> Option<String> {
    let version = fetch_npm_stable_latest(client, NPM_PACKAGE_FOR_OPENCODE_V2).await?;
    (parse_semver(&version).is_some_and(|(core, _)| core[0] >= 2)).then_some(version)
}

fn opencode_v2_release_version(releases: &[serde_json::Value]) -> Option<String> {
    releases
        .iter()
        .filter(|release| release.get("prerelease").and_then(|v| v.as_bool()) == Some(false))
        .filter_map(|release| release.get("tag_name")?.as_str())
        .filter_map(|tag| tag.strip_prefix('v'))
        .filter_map(|version| {
            let (core, pre) = parse_semver(version)?;
            (core[0] >= 2 && pre.is_empty()).then_some((core, version))
        })
        .max_by_key(|(core, _)| *core)
        .map(|(_, version)| version.to_string())
}

async fn fetch_opencode_v2_release(client: &reqwest::Client) -> Option<String> {
    let response = client
        .get("https://api.github.com/repos/anomalyco/opencode/releases?per_page=30")
        .header("User-Agent", "SynaRoute")
        .header("Accept", "application/vnd.github+json")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let releases: Vec<serde_json::Value> = response.json().await.ok()?;
    opencode_v2_release_version(&releases)
}

pub(crate) async fn fetch_opencode_v2_curl_latest_version(
    client: &reqwest::Client,
    local: Option<&str>,
) -> Option<String> {
    hedge_with_fallback(
        fetch_opencode_v2_installer_version(client),
        || async move {
            let npm = async move {
                drop_latest_behind_local(fetch_opencode_v2_npm_fallback(client).await, local)
            };
            let github = async move {
                drop_latest_behind_local(fetch_opencode_v2_release(client).await, local)
            };
            race_first_some(npm, github).await
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

pub(crate) async fn fetch_opencode_v2_npm_with_fallback(
    client: &reqwest::Client,
    local: Option<&str>,
) -> Option<String> {
    prefer_primary_with_late_fallback(
        fetch_npm_latest_for_app(client, "opencode", NPM_PACKAGE_FOR_OPENCODE_V2, local),
        || async move { drop_latest_behind_local(fetch_opencode_v2_release(client).await, local) },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

fn copilot_native_npm_fallback_version(
    dist_tags: &serde_json::Map<String, serde_json::Value>,
    local_version: Option<&str>,
) -> Option<String> {
    if !local_version.is_some_and(version_is_prerelease) {
        return stable_npm_latest_from_dist_tags(dist_tags);
    }
    ["latest", "prerelease"]
        .into_iter()
        .filter_map(|tag| dist_tags.get(tag)?.as_str())
        .filter_map(release_display_version)
        .max_by(|a, b| compare_semver(a, b).unwrap_or(Ordering::Equal))
}

fn copilot_github_release_version(
    releases: &[serde_json::Value],
    local_version: Option<&str>,
) -> Option<String> {
    let include_prerelease = local_version.is_some_and(version_is_prerelease);
    releases
        .iter()
        .filter(|release| release.get("draft").and_then(|v| v.as_bool()) != Some(true))
        .filter(|release| {
            include_prerelease || release.get("prerelease").and_then(|v| v.as_bool()) == Some(false)
        })
        .filter_map(github_release_version_from_json)
        .max_by(|a, b| compare_semver(a, b).unwrap_or(Ordering::Equal))
}

async fn fetch_copilot_github_release(
    client: &reqwest::Client,
    local_version: Option<&str>,
) -> Option<String> {
    if !local_version.is_some_and(version_is_prerelease) {
        return fetch_github_latest_version(client, "github/copilot-cli").await;
    }
    let response = client
        .get("https://api.github.com/repos/github/copilot-cli/releases?per_page=20")
        .header("User-Agent", "SynaRoute")
        .header("Accept", "application/vnd.github+json")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if response.status().is_success() {
        if let Ok(list) = response.json::<Vec<serde_json::Value>>().await {
            if let Some(version) = copilot_github_release_version(&list, local_version) {
                return Some(version);
            }
        }
    }
    fetch_github_latest_version(client, "github/copilot-cli").await
}

pub(crate) async fn fetch_copilot_github_latest_version(
    client: &reqwest::Client,
    local_version: Option<&str>,
) -> Option<String> {
    hedge_with_fallback(
        fetch_copilot_github_release(client, local_version),
        || async move {
            let dist_tags = fetch_npm_dist_tags(client, "@github/copilot").await?;
            drop_latest_behind_local(
                copilot_native_npm_fallback_version(&dist_tags, local_version),
                local_version,
            )
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

pub(crate) async fn fetch_hermes_latest_version(
    client: &reqwest::Client,
    local_version: Option<&str>,
) -> Option<String> {
    prefer_primary_with_late_fallback(
        fetch_github_latest_version(client, "NousResearch/hermes-agent"),
        || async move {
            let pypi = fetch_pypi_latest_version(client, "hermes-agent").await;
            drop_latest_behind_local(pypi, local_version)
        },
        LATEST_PROBE_HEDGE_DELAY,
        LATEST_PROBE_TIMEOUT,
    )
    .await
}

pub(crate) async fn fetch_omp_binary_release(launcher: &Path, current: Option<&str>) -> Option<String> {
    let mut command = crate::proc::hidden(launcher);
    command.args(["update", "--check"]);
    let output = app_manager::run_with_timeout(&mut command, LATEST_PROBE_TIMEOUT)
        .await
        .ok()?;
    let text = app_manager::output_text(&output);
    for line in text.lines() {
        if let Some((_, version)) = line.split_once("New version available:") {
            let candidate = extract_version(version);
            if let Some(display) = release_display_version(&candidate) {
                return Some(display);
            }
        }
    }
    if text.contains("Already up to date") {
        return current.and_then(release_display_version);
    }
    None
}

/// 用 Homebrew 装的这一份能升到的版本。
///
/// `brew info` 读的是这台电脑上次刷新的软件列表，可能是几天前的，所以只拿它核对装着什么、来自哪个源。
/// 现在的版本去发布它的地方看；看不到时才用本机列表里的。
pub(crate) async fn fetch_homebrew_release(
    client: &reqwest::Client,
    install: crate::app_manager_plan::HomebrewInstallation,
) -> Option<String> {
    let mut command = crate::proc::hidden(&install.brew);
    command.args([
        "info",
        "--json=v2",
        &format!("--{}", install.kind),
        &install.token,
    ]);
    command
        .env("HOMEBREW_NO_AUTO_UPDATE", "1")
        .env("HOMEBREW_NO_ANALYTICS", "1");
    let output = app_manager::run_with_timeout(&mut command, Duration::from_secs(10))
        .await
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let info: serde_json::Value = serde_json::from_slice(&output.stdout).ok()?;
    let (kind, token) = (install.kind, install.token.as_str());
    let package = homebrew_package(&info, kind, token)?;
    let published = match homebrew_source(package, kind, token) {
        Some(source) => fetch_homebrew_published(client, &source, kind, token).await,
        None => None,
    };
    published.or_else(|| homebrew_version(package, kind, token))
}

/// `brew info` 里装着的这个软件包。
fn homebrew_package<'a>(info: &'a serde_json::Value, kind: &str, token: &str) -> Option<&'a serde_json::Value> {
    let (list, name) = if kind == "cask" { ("casks", "token") } else { ("formulae", "name") };
    let mut entries = info[list].as_array()?.iter().filter(|entry| entry[name] == token);
    let entry = entries.next()?;
    let installed = match &entry["installed"] {
        serde_json::Value::String(version) => !version.is_empty(),
        serde_json::Value::Array(versions) => !versions.is_empty(),
        _ => false,
    };
    (installed && entries.next().is_none()).then_some(entry)
}

/// 现在的版本在哪个网址看。官方源每个软件包有一份 JSON；第三方源（tap）就是 GitHub 上的一个 Ruby 文件。
fn homebrew_source(package: &serde_json::Value, kind: &str, token: &str) -> Option<String> {
    let tap = package["tap"].as_str()?;
    if matches!(tap, "homebrew/core" | "homebrew/cask") {
        return Some(format!("https://formulae.brew.sh/api/{kind}/{token}.json"));
    }
    let (owner, name) = tap.split_once('/')?;
    let path = package["ruby_source_path"].as_str()?;
    let plain = |part: &str| {
        !part.is_empty()
            && !part.starts_with('.')
            && part.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_.@+".contains(&byte))
    };
    (plain(owner) && plain(name) && path.split('/').all(plain))
        .then(|| format!("https://raw.githubusercontent.com/{owner}/homebrew-{name}/HEAD/{path}"))
}

async fn fetch_homebrew_published(client: &reqwest::Client, source: &str, kind: &str, token: &str) -> Option<String> {
    let response = client.get(source).timeout(LATEST_PROBE_TIMEOUT).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let text = response.text().await.ok()?;
    if source.ends_with(".json") {
        homebrew_version(&serde_json::from_str(&text).ok()?, kind, token)
    } else {
        homebrew_display_version(formula_version(&text)?, token)
    }
}

fn homebrew_version(package: &serde_json::Value, kind: &str, token: &str) -> Option<String> {
    let version = if kind == "cask" { &package["version"] } else { &package["versions"]["stable"] };
    homebrew_display_version(version.as_str()?, token)
}

/// 第三方源的软件包文件里，版本单独占一行：`version "1.2.3"`。
fn formula_version(text: &str) -> Option<&str> {
    let version = text.lines().find_map(|line| line.trim().strip_prefix("version \""))?;
    version.split_once('"').map(|(version, _)| version)
}

/// 有的软件包在逗号后面还带着构建号，那不是版本的一部分。
fn homebrew_display_version(version: &str, token: &str) -> Option<String> {
    let version = version.split(',').next()?;
    if token == "openclaw-cli" {
        return parse_semver(version).map(|_| version.to_string());
    }
    release_display_version(version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// 照 `brew info --json=v2` 的样子，只留用得到的几项。
    fn cask(token: &str, tap: &str, path: &str) -> serde_json::Value {
        json!({ "casks": [{ "token": token, "tap": tap, "ruby_source_path": path, "installed": "1.2.0", "version": "1.2.6" }], "formulae": [] })
    }

    fn formula(name: &str, tap: &str, path: &str) -> serde_json::Value {
        json!({ "casks": [], "formulae": [{ "name": name, "tap": tap, "ruby_source_path": path, "installed": [{ "version": "2.6.4" }], "versions": { "stable": "2.6.5" } }] })
    }

    /// 本机的列表可能是几天前的。每个客户端都要找得到发布它的地方，否则出了新版本也显示「已是最新」。
    #[test]
    fn the_current_version_comes_from_where_the_package_is_published() {
        let official = "https://formulae.brew.sh/api";
        let github = "https://raw.githubusercontent.com";
        for (info, kind, token, source) in [
            (cask("claude-code@latest", "homebrew/cask", "Casks/c/claude-code@latest.rb"), "cask", "claude-code@latest", format!("{official}/cask/claude-code@latest.json")),
            (formula("opencode", "homebrew/core", "Formula/o/opencode.rb"), "formula", "opencode", format!("{official}/formula/opencode.json")),
            (formula("opencode-v2", "anomalyco/tap", "opencode-v2.rb"), "formula", "opencode-v2", format!("{github}/anomalyco/homebrew-tap/HEAD/opencode-v2.rb")),
            (formula("omp", "can1357/tap", "Formula/omp.rb"), "formula", "omp", format!("{github}/can1357/homebrew-tap/HEAD/Formula/omp.rb")),
            (cask("qodercli", "qoderai/qoder", "Casks/qodercli.rb"), "cask", "qodercli", format!("{github}/qoderai/homebrew-qoder/HEAD/Casks/qodercli.rb")),
        ] {
            let package = homebrew_package(&info, kind, token).unwrap();
            assert_eq!(homebrew_source(package, kind, token), Some(source));
            assert!(homebrew_version(package, kind, token).is_some(), "上不了网时用本机列表里的：{token}");
        }
        for (tap, path) in [("someone/tap", "../../other/HEAD/x.rb"), ("someone/tap", "x.rb?raw=1"), ("someone", "x.rb"), ("some one/tap", "x.rb"), ("someone/tap", "")] {
            assert_eq!(homebrew_source(&json!({ "tap": tap, "ruby_source_path": path }), "formula", "x"), None, "{tap} {path}");
        }
        assert_eq!(homebrew_source(&json!({ "tap": null }), "formula", "x"), None, "从本地文件装的没有源");
    }

    #[test]
    fn a_homebrew_package_must_be_installed_and_unambiguous() {
        let mut info = cask("codex", "homebrew/cask", "Casks/c/codex.rb");
        assert!(homebrew_package(&info, "cask", "codex").is_some());
        assert!(homebrew_package(&info, "formula", "codex").is_none());
        assert!(homebrew_package(&info, "cask", "claude-code").is_none());
        for absent in [json!(null), json!("")] {
            info["casks"][0]["installed"] = absent;
            assert!(homebrew_package(&info, "cask", "codex").is_none());
        }
        let mut info = formula("omp", "can1357/tap", "Formula/omp.rb");
        info["formulae"].as_array_mut().unwrap().push(json!({ "name": "omp", "installed": [{}] }));
        assert!(homebrew_package(&info, "formula", "omp").is_none(), "两个源里有同名的");
    }

    #[test]
    fn homebrew_versions_are_read_from_both_kinds_of_source() {
        let ruby = "# typed: false\nclass Omp < Formula\n  desc \"version \\\"x\\\"\"\n  version \"19.8.14\"\n  url \"https://example.com/v#{version}\"\n";
        assert_eq!(formula_version(ruby), Some("19.8.14"));
        assert_eq!(formula_version("cask \"x\" do\n  version :latest\nend\n"), None);
        assert_eq!(homebrew_display_version("1.6.4,4620199824064512", "antigravity-cli").as_deref(), Some("1.6.4"));
        assert_eq!(homebrew_display_version("2026.12.21", "openclaw-cli").as_deref(), Some("2026.12.21"));
        assert_eq!(homebrew_display_version("2026.12.21", "codex"), None, "别的客户端不用年份当版本");
    }

    /// 真的去发布的地方查一遍。网址或文件写法变了，只有这样才看得出来。
    /// `cargo test --lib homebrew_sources_answer -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "要联网"]
    async fn homebrew_sources_answer() {
        let client = reqwest::Client::new();
        for (tap, kind, token, path) in [
            ("homebrew/cask", "cask", "claude-code", ""),
            ("homebrew/cask", "cask", "claude-code@latest", ""),
            ("homebrew/cask", "cask", "codex", ""),
            ("homebrew/cask", "cask", "antigravity-cli", ""),
            ("homebrew/cask", "cask", "copilot-cli", ""),
            ("homebrew/core", "formula", "gemini-cli", ""),
            ("homebrew/core", "formula", "opencode", ""),
            ("anomalyco/tap", "formula", "opencode-v2", "opencode-v2.rb"),
            ("anomalyco/tap", "formula", "opencode", "opencode.rb"),
            ("can1357/tap", "formula", "omp", "Formula/omp.rb"),
            ("Tencent-CodeBuddy/tap", "formula", "codebuddy-code", "Formula/codebuddy-code.rb"),
            ("qoderai/qoder", "cask", "qodercli", "Casks/qodercli.rb"),
        ] {
            let source = homebrew_source(&json!({ "tap": tap, "ruby_source_path": path }), kind, token).unwrap();
            let mut version = None;
            for _ in 0..12 {
                version = fetch_homebrew_published(&client, &source, kind, token).await;
                if version.is_some() {
                    break;
                }
                // GitHub 忙的时候会答 503，等一下再问就好。
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
            println!("{token}: {version:?} <- {source}");
            assert!(version.is_some(), "{source}");
        }
    }
}
