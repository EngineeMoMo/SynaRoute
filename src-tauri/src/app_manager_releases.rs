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

pub(crate) async fn fetch_homebrew_release(install: crate::app_manager_plan::HomebrewInstallation) -> Option<String> {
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
    homebrew_release_version(&info, install.kind, &install.token)
}

fn homebrew_release_version(info: &serde_json::Value, kind: &str, token: &str) -> Option<String> {
    let matching = |key: &str, name: &str| {
        let mut entries = info
            .get(key)?
            .as_array()?
            .iter()
            .filter(|entry| entry.get(name).and_then(|value| value.as_str()) == Some(token));
        let entry = entries.next()?;
        entries.next().is_none().then_some(entry)
    };
    let version = if kind == "cask" {
        let entry = matching("casks", "token")?;
        let installed = entry.get("installed")?.as_str()?;
        if installed.is_empty() {
            return None;
        }
        entry.get("version")?.as_str()?.split(',').next()?
    } else {
        let entry = matching("formulae", "name")?;
        if entry.get("installed")?.as_array()?.is_empty() {
            return None;
        }
        entry.get("versions")?.get("stable")?.as_str()?
    };
    if token == "openclaw-cli" {
        return parse_semver(version).map(|_| version.to_string());
    }
    release_display_version(version)
}
