//! 「应用」页的版本检查：semver 比较、npm dist-tags 与多来源 latest 探测。
//!
//! 对齐 CC Switch 的 `tool_version.rs`：默认查 npm 的 dist-tags 轻量端点；原生安装
//! （Claude / Codex / OpenCode / Hermes / Copilot / CodeBuddy / Agy / Homebrew / Volta /
//! OMP 独立二进制）各自查官方发布源，并保留 npm / GitHub / PyPI 兜底。所有请求都带
//! 15 秒请求级超时；单个应用失败只体现在该条目的 `error`，不影响其它应用。

use std::cmp::Ordering;
use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use serde::Serialize;

use crate::app_manager::{self, AppKind, CliProbe, ManagedApp};
use crate::app_manager_releases::{
    fetch_agy_latest_version, fetch_claude_native_latest_version, fetch_codebuddy_installer_release,
    fetch_codex_installer_release, fetch_copilot_github_latest_version, fetch_hermes_latest_version,
    fetch_homebrew_release, fetch_omp_binary_release, fetch_opencode_v2_curl_latest_version,
    fetch_opencode_v2_npm_with_fallback,
};

pub(crate) const LATEST_PROBE_TIMEOUT: Duration = Duration::from_secs(15);
pub(crate) const LATEST_PROBE_HEDGE_DELAY: Duration = Duration::from_secs(2);
pub(crate) const NPM_PACKAGE_FOR_OPENCODE_V2: &str = "@opencode/cli";
const KIMI_V2_NPM_PACKAGE: &str = "@moonshot-ai/kimi";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub app_id: String,
    pub path: Option<String>,
    pub local_version: Option<String>,
    pub latest_version: Option<String>,
    pub update_available: bool,
    /// 这一处一运行就报错。
    pub broken: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// 检查更新时查的 npm 包名。hermes / agy 不走 npm，桌面应用也不在列。
const NPM_PACKAGES: &[(&str, &str)] = &[
    ("claude", "@anthropic-ai/claude-code"),
    ("codex", "@openai/codex"),
    ("gemini", "@google/gemini-cli"),
    ("grok", "@xai-official/grok"),
    ("opencode", "opencode-ai"),
    ("openclaw", "openclaw"),
    ("pi", "@earendil-works/pi-coding-agent"),
    ("mcode", "@minimax-ai/code"),
    ("kimi", "@moonshot-ai/kimi-code"),
    ("dsh", "@deepseek-ai/dsh"),
    ("omp", "@oh-my-pi/pi-coding-agent"),
    ("copilot", "@github/copilot"),
    ("codebuddy", "@tencent-ai/codebuddy-code"),
    ("qoder", "@qoder-ai/qodercli"),
];

pub(crate) fn npm_package_for_version(app_id: &str, version: Option<&str>) -> Option<&'static str> {
    if app_id == "opencode"
        && version
            .and_then(parse_semver)
            .is_some_and(|(core, _)| core[0] >= 2)
    {
        return Some(NPM_PACKAGE_FOR_OPENCODE_V2);
    }
    NPM_PACKAGES
        .iter()
        .find(|(id, _)| *id == app_id)
        .map(|(_, package)| *package)
}

/// 一个应用可能对应的全部 npm 包名（含 OpenCode 2 与 Kimi 新包名）。
pub(crate) fn npm_package_candidates(app_id: &str) -> Vec<&'static str> {
    let mut out: Vec<&'static str> = npm_package_for_version(app_id, None).into_iter().collect();
    if app_id == "opencode" {
        out.push(NPM_PACKAGE_FOR_OPENCODE_V2);
    }
    if app_id == "kimi" {
        out.push(KIMI_V2_NPM_PACKAGE);
    }
    out
}

// ---------------------------------------------------------------------------
// semver
// ---------------------------------------------------------------------------

/// 开发构建的本地段（git describe `238.g<sha>` 或 canary/nightly/dev/dirty/snapshot）
/// 与 release 不可比，解析时返回 None；普通 build metadata 按 semver 忽略。
fn is_dev_local(local: &str) -> bool {
    let lower = local.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    for index in 1..bytes.len() {
        if bytes[index] == b'.'
            && bytes.get(index + 1) == Some(&b'g')
            && bytes[index - 1].is_ascii_digit()
            && bytes.len() >= index + 6
            && bytes[index + 2..index + 6]
                .iter()
                .all(|byte| byte.is_ascii_hexdigit())
        {
            return true;
        }
    }
    lower
        .split(['.', '-'])
        .any(|segment| matches!(segment, "canary" | "nightly" | "dev" | "dirty" | "snapshot"))
}

/// 解析 `2.1.156` / `2.1.156-beta.1` → (主版本三段, 预发布段)。
pub(crate) fn parse_semver(version: &str) -> Option<([u64; 3], Vec<String>)> {
    let version = version.trim();
    if let Some((_, local)) = version.split_once('+') {
        if is_dev_local(local) {
            return None;
        }
    }
    let core_and_pre = version.split('+').next().unwrap_or("");
    let (core, pre) = match core_and_pre.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (core_and_pre, None),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next()?.parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    let pre_segments: Vec<String> = pre
        .map(|value| value.split('.').map(str::to_string).collect())
        .unwrap_or_default();
    if pre_segments.iter().any(|segment| segment.is_empty()) {
        return None;
    }
    Some(([major, minor, patch], pre_segments))
}

pub(crate) fn compare_semver(a: &str, b: &str) -> Option<Ordering> {
    let (a_core, a_pre) = parse_semver(a)?;
    let (b_core, b_pre) = parse_semver(b)?;
    for index in 0..3 {
        match a_core[index].cmp(&b_core[index]) {
            Ordering::Equal => continue,
            other => return Some(other),
        }
    }
    match (a_pre.is_empty(), b_pre.is_empty()) {
        (true, true) => return Some(Ordering::Equal),
        (true, false) => return Some(Ordering::Greater),
        (false, true) => return Some(Ordering::Less),
        (false, false) => {}
    }
    for (x, y) in a_pre.iter().zip(b_pre.iter()) {
        let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(xv), Ok(yv)) => xv.cmp(&yv),
            (Ok(_), Err(_)) => Ordering::Less,
            (Err(_), Ok(_)) => Ordering::Greater,
            (Err(_), Err(_)) => x.as_str().cmp(y.as_str()),
        };
        if ord != Ordering::Equal {
            return Some(ord);
        }
    }
    Some(a_pre.len().cmp(&b_pre.len()))
}

pub(crate) fn version_is_prerelease(version: &str) -> bool {
    parse_semver(version.split('+').next().unwrap_or(version))
        .is_some_and(|(_, pre)| !pre.is_empty())
}

/// 只接受能按语义版本解析、且首段不像年份（< 1000）的字符串作展示版本。
pub(crate) fn release_display_version(candidate: &str) -> Option<String> {
    match parse_semver(candidate) {
        Some(([major, ..], _)) if major < 1000 => Some(candidate.to_string()),
        _ => None,
    }
}

/// 从任意输出里抓第一个可解析的语义版本（支持 `v` 前缀与预发布后缀）。
pub(crate) fn extract_version(text: &str) -> String {
    for raw in text.split(|c: char| {
        c.is_whitespace() || matches!(c, '(' | ')' | '[' | ']' | ',' | ';' | ':' | '"' | '\'')
    }) {
        let token = raw.trim_matches(|c: char| !c.is_ascii_alphanumeric() && !matches!(c, '.' | '-' | '+'));
        let candidate = token.strip_prefix(['v', 'V']).unwrap_or(token);
        if parse_semver(candidate).is_some() {
            return candidate.to_string();
        }
    }
    String::new()
}

// ---------------------------------------------------------------------------
// npm dist-tags
// ---------------------------------------------------------------------------

fn npm_dist_tags_url(package: &str) -> String {
    format!(
        "https://registry.npmjs.org/-/package/{}/dist-tags",
        package.replace('/', "%2f")
    )
}

/// 拉取 npm 包的完整 dist-tags（单次请求即含 latest/next/beta/...）。
pub(crate) async fn fetch_npm_dist_tags(
    client: &reqwest::Client,
    package: &str,
) -> Option<serde_json::Map<String, serde_json::Value>> {
    let response = client
        .get(npm_dist_tags_url(package))
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    response
        .json::<serde_json::Map<String, serde_json::Value>>()
        .await
        .ok()
}

/// 默认取 `latest`；仅当本地版本严格领先 `latest`（用户主动在抢先通道）时，
/// 才把预发布 tag 纳入比较，取其中高于 latest 的最高者。
pub(crate) fn pick_latest_version(
    dist_tags: &serde_json::Map<String, serde_json::Value>,
    prerelease_tags: &[&str],
    local_version: Option<&str>,
) -> Option<String> {
    let latest = dist_tags.get("latest").and_then(|value| value.as_str())?;
    let local_ahead = local_version
        .and_then(|local| compare_semver(local, latest))
        .is_some_and(|ord| ord == Ordering::Greater);
    if prerelease_tags.is_empty() || !local_ahead {
        return Some(latest.to_string());
    }
    let mut best = latest.to_string();
    for tag in prerelease_tags {
        if let Some(candidate) = dist_tags.get(*tag).and_then(|value| value.as_str()) {
            if compare_semver(candidate, &best) == Some(Ordering::Greater) {
                best = candidate.to_string();
            }
        }
    }
    Some(best)
}

fn npm_prerelease_tags(app_id: &str) -> &'static [&'static str] {
    match app_id {
        "claude" => &["next"],
        "copilot" => &["prerelease"],
        _ => &[],
    }
}

pub(crate) fn claude_update_channel() -> Option<String> {
    let home = dirs::home_dir()?;
    let text = std::fs::read_to_string(home.join(".claude").join("settings.json")).ok()?;
    let settings: serde_json::Value = serde_json::from_str(&text).ok()?;
    settings
        .get("autoUpdatesChannel")
        .and_then(|value| value.as_str())
        .map(|channel| channel.trim().to_ascii_lowercase())
}

pub(crate) fn claude_release_channel(channel: Option<&str>) -> &'static str {
    if channel == Some("stable") {
        "stable"
    } else {
        "latest"
    }
}

fn pick_claude_latest_version(
    dist_tags: &serde_json::Map<String, serde_json::Value>,
    channel: Option<&str>,
    local_version: Option<&str>,
) -> Option<String> {
    if claude_release_channel(channel) == "stable" {
        if let Some(stable) = dist_tags.get("stable").and_then(|value| value.as_str()) {
            return Some(stable.to_string());
        }
    }
    pick_latest_version(dist_tags, npm_prerelease_tags("claude"), local_version)
}

pub(crate) async fn fetch_npm_latest_for_app(
    client: &reqwest::Client,
    app_id: &str,
    package: &str,
    local_version: Option<&str>,
) -> Option<String> {
    let dist_tags = fetch_npm_dist_tags(client, package).await?;
    if app_id == "claude" {
        let channel = tokio::task::spawn_blocking(claude_update_channel)
            .await
            .ok()
            .flatten();
        return pick_claude_latest_version(&dist_tags, channel.as_deref(), local_version);
    }
    pick_latest_version(&dist_tags, npm_prerelease_tags(app_id), local_version)
}

pub(crate) fn stable_npm_latest_from_dist_tags(
    dist_tags: &serde_json::Map<String, serde_json::Value>,
) -> Option<String> {
    dist_tags
        .get("latest")
        .and_then(|value| value.as_str())
        .and_then(release_display_version)
        .filter(|version| !version_is_prerelease(version))
}

pub(crate) async fn fetch_npm_stable_latest(client: &reqwest::Client, package: &str) -> Option<String> {
    let dist_tags = fetch_npm_dist_tags(client, package).await?;
    stable_npm_latest_from_dist_tags(&dist_tags)
}

// ---------------------------------------------------------------------------
// 多来源竞速
// ---------------------------------------------------------------------------

pub(crate) async fn race_first_some<A, B>(first: A, second: B) -> Option<String>
where
    A: std::future::Future<Output = Option<String>>,
    B: std::future::Future<Output = Option<String>>,
{
    tokio::select! {
        result = first => result,
        result = second => result,
    }
}

pub(crate) async fn hedge_with_fallback<P, F, FutF>(
    primary: P,
    fallback: F,
    hedge_delay: Duration,
    total_timeout: Duration,
) -> Option<String>
where
    P: std::future::Future<Output = Option<String>>,
    F: FnOnce() -> FutF,
    FutF: std::future::Future<Output = Option<String>>,
{
    let work = async move {
        tokio::pin!(primary);
        let hedge_sleep = tokio::time::sleep(hedge_delay);
        tokio::pin!(hedge_sleep);
        tokio::select! {
            biased;
            result = &mut primary => {
                if result.is_some() {
                    return result;
                }
                return fallback().await;
            }
            _ = &mut hedge_sleep => {}
        }
        race_first_some(primary, fallback()).await
    };
    tokio::time::timeout(total_timeout, work).await.ok().flatten()
}

pub(crate) async fn prefer_primary_with_late_fallback<P, F, FutF>(
    primary: P,
    fallback: F,
    prefetch_delay: Duration,
    total_timeout: Duration,
) -> Option<String>
where
    P: std::future::Future<Output = Option<String>>,
    F: FnOnce() -> FutF,
    FutF: std::future::Future<Output = Option<String>>,
{
    tokio::pin!(primary);
    let total_sleep = tokio::time::sleep(total_timeout);
    tokio::pin!(total_sleep);
    let prefetch_sleep = tokio::time::sleep(prefetch_delay.min(total_timeout));
    tokio::pin!(prefetch_sleep);
    tokio::select! {
        biased;
        result = &mut primary => {
            if result.is_some() {
                return result;
            }
            return tokio::select! {
                biased;
                result = fallback() => result,
                _ = &mut total_sleep => None,
            };
        }
        _ = &mut total_sleep => return None,
        _ = &mut prefetch_sleep => {}
    }
    let fallback_fut = fallback();
    tokio::pin!(fallback_fut);
    let mut fallback_done = false;
    let mut fallback_result: Option<String> = None;
    loop {
        tokio::select! {
            biased;
            result = &mut primary => {
                if result.is_some() {
                    return result;
                }
                if fallback_done {
                    return fallback_result;
                }
                return tokio::select! {
                    biased;
                    result = &mut fallback_fut => result,
                    _ = &mut total_sleep => None,
                };
            }
            result = &mut fallback_fut, if !fallback_done => {
                fallback_done = true;
                fallback_result = result;
            }
            _ = &mut total_sleep => return fallback_result,
        }
    }
}

pub(crate) fn drop_latest_behind_local(latest: Option<String>, local_version: Option<&str>) -> Option<String> {
    let latest = latest?;
    let local_leads = local_version
        .and_then(|local| compare_semver(local, &latest))
        .is_some_and(|ord| ord == Ordering::Greater);
    (!local_leads).then_some(latest)
}

// ---------------------------------------------------------------------------
// 官方发布源 / GitHub / PyPI
// ---------------------------------------------------------------------------

pub(crate) async fn fetch_github_latest_version(client: &reqwest::Client, repo: &str) -> Option<String> {
    let response = client
        .get(format!("https://api.github.com/repos/{repo}/releases/latest"))
        .header("User-Agent", "SynaRoute")
        .header("Accept", "application/vnd.github+json")
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let json: serde_json::Value = response.json().await.ok()?;
    github_release_version_from_json(&json)
}

pub(crate) fn github_release_version_from_json(json: &serde_json::Value) -> Option<String> {
    let from_name = json
        .get("name")
        .and_then(|value| value.as_str())
        .map(extract_version)
        .and_then(|version| release_display_version(&version));
    from_name.or_else(|| {
        json.get("tag_name")
            .and_then(|value| value.as_str())
            .map(|tag| tag.trim_start_matches("rust-v").trim_start_matches('v'))
            .and_then(release_display_version)
    })
}

pub(crate) async fn fetch_pypi_latest_version(client: &reqwest::Client, package: &str) -> Option<String> {
    let response = client
        .get(format!("https://pypi.org/pypi/{package}/json"))
        .timeout(LATEST_PROBE_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let json: serde_json::Value = response.json().await.ok()?;
    json.get("info")?
        .get("version")?
        .as_str()
        .map(str::to_string)
}


async fn fallback_latest_version(
    client: &reqwest::Client,
    app_id: &str,
    local: Option<&str>,
) -> Option<String> {
    match app_id {
        "hermes" => fetch_hermes_latest_version(client, local).await,
        "agy" => fetch_agy_latest_version(client).await,
        _ => {
            let package = npm_package_for_version(app_id, local)?;
            if package == NPM_PACKAGE_FOR_OPENCODE_V2 {
                return fetch_opencode_v2_npm_with_fallback(client, local).await;
            }
            fetch_npm_latest_for_app(client, app_id, package, local).await
        }
    }
}

pub(crate) async fn latest_version_for_installation(
    client: &reqwest::Client,
    app_id: &str,
    path: &str,
    local: Option<&str>,
) -> Option<String> {
    use crate::app_manager_plan::{
        global_node_package_manifest, homebrew_installation, is_brew_managed_path,
        is_native_executable, is_omp_standalone_install, is_standalone_codex,
        is_standard_curl_install, verified_volta_manager,
    };

    let launcher = Path::new(path);
    let real = std::fs::canonicalize(launcher).unwrap_or_else(|_| launcher.to_path_buf());

    if app_id == "codex" && is_standalone_codex(launcher, &real) {
        return fetch_codex_installer_release(client, local).await;
    }
    if is_standard_curl_install(app_id, &real) {
        return match app_id {
            "claude" => fetch_claude_native_latest_version(client, local).await,
            "opencode"
                if npm_package_for_version(app_id, local) == Some(NPM_PACKAGE_FOR_OPENCODE_V2) =>
            {
                fetch_opencode_v2_curl_latest_version(client, local).await
            }
            "opencode" => {
                hedge_with_fallback(
                    fetch_github_latest_version(client, "anomalyco/opencode"),
                    || async move {
                        let npm =
                            fetch_npm_latest_for_app(client, "opencode", "opencode-ai", local)
                                .await;
                        drop_latest_behind_local(npm, local)
                    },
                    LATEST_PROBE_HEDGE_DELAY,
                    LATEST_PROBE_TIMEOUT,
                )
                .await
            }
            _ => None,
        };
    }
    if verified_volta_manager(launcher).is_some() {
        let package = npm_package_for_version(app_id, local)?;
        let tags = fetch_npm_dist_tags(client, package).await?;
        return pick_latest_version(&tags, &[], None)
            .filter(|version| !version_is_prerelease(version));
    }
    if is_brew_managed_path(&real) {
        if let Some(install) = homebrew_installation(&real) {
            return fetch_homebrew_release(install).await;
        }
    }
    if let Some(manifest) = global_node_package_manifest(app_id, launcher, &real) {
        if let Some(name) = manifest.get("name").and_then(|value| value.as_str()) {
            if npm_package_candidates(app_id).contains(&name) {
                if name == NPM_PACKAGE_FOR_OPENCODE_V2 {
                    return fetch_opencode_v2_npm_with_fallback(client, local).await;
                }
                return fetch_npm_latest_for_app(client, app_id, name, local).await;
            }
        }
    }
    if app_id == "omp" && is_omp_standalone_install(launcher, &real) {
        return fetch_omp_binary_release(launcher, local).await;
    }
    if is_native_executable(&real) {
        match app_id {
            "codebuddy" => return fetch_codebuddy_installer_release(client, local).await,
            "copilot" => return fetch_copilot_github_latest_version(client, local).await,
            _ => {}
        }
    }
    fallback_latest_version(client, app_id, local).await
}

/// 有没有新版本。两个版本号都拿到才比得出来；缺了哪个就说缺哪个，不能当成「已是最新」。
fn compare_with_latest(local: Option<&str>, latest: Option<&str>) -> (bool, Option<&'static str>) {
    match (local, latest) {
        (_, None) => (false, Some("无法获取最新版本（网络不可用或来源未响应）")),
        (None, Some(_)) => (false, Some("读不到这一处的版本，无法判断要不要升级。")),
        (Some(local), Some(latest)) => (compare_semver(latest, local) == Some(Ordering::Greater), None),
    }
}

fn update_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("SynaRoute/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| format!("无法创建更新检查客户端：{error}"))
}

/// 这一处现在能升到的最新版本。
pub(crate) async fn latest_version(app_id: &str, path: &str, local: Option<&str>) -> Option<String> {
    latest_version_for_installation(&update_client().ok()?, app_id, path, local).await
}

/// 这一处要升到哪个版本。只有预发布版需要指明，正式版照常装最新的，不用查。
pub(crate) async fn prerelease_target(
    app_id: &str,
    path: &str,
    local: Option<&str>,
) -> Result<Option<String>, String> {
    if !local.is_some_and(version_is_prerelease) {
        return Ok(None);
    }
    Ok(latest_version_for_installation(&update_client()?, app_id, path, local).await)
}

pub(crate) async fn check_updates(
    apps: &[ManagedApp],
    selected_paths: Option<&HashMap<String, String>>,
) -> Vec<AppUpdateInfo> {
    let client = update_client();
    let tasks = apps
        .iter()
        .filter(|app| app.installed && app.kind == AppKind::Cli)
        .filter_map(|app| {
            let requested = selected_paths.and_then(|paths| paths.get(&app.id)).or(app.path.as_ref());
            if requested.is_some_and(|path| app.desktop_managed(path) || app.is_desktop_copy(path)) {
                return None;
            }
            let client = client.as_ref();
            Some(async move {
                let failure = |message| AppUpdateInfo {
                    app_id: app.id.clone(),
                    path: requested.cloned(),
                    local_version: None,
                    latest_version: None,
                    update_available: false,
                    broken: false,
                    error: Some(message),
                };
                let path = match app_manager::select_installation(app, requested.map(String::as_str)) {
                    Ok(path) => path,
                    Err(error) => return failure(error),
                };
                let client = match client {
                    Ok(client) => client,
                    Err(error) => return failure(error.clone()),
                };
                let CliProbe { version: local, broken } = app_manager::probe_installation(app, &path).await;
                let latest =
                    latest_version_for_installation(client, &app.id, &path, local.as_deref())
                        .await;
                let (update_available, error) = compare_with_latest(local.as_deref(), latest.as_deref());
                AppUpdateInfo {
                    app_id: app.id.clone(),
                    path: Some(path),
                    local_version: local,
                    latest_version: latest,
                    update_available,
                    broken,
                    error: error.map(str::to_string),
                }
            })
        });
    futures_util::future::join_all(tasks).await
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;

    pub(crate) fn installed_cli(id: &str, name: &str, installations: &[String]) -> ManagedApp {
        ManagedApp {
            id: id.into(),
            name: name.into(),
            installed: true,
            kind: AppKind::Cli,
            category: None,
            version: None,
            broken: false,
            path: installations.first().cloned(),
            guide_url: String::new(),
            methods: Vec::new(),
            window_command: None,
            installations: installations.to_vec(),
            desktop_managed_paths: Vec::new(),
            desktop_copies: Vec::new(),
        }
    }

    #[tokio::test]
    async fn a_desktop_app_is_not_checked_for_updates() {
        let desktop = "C:/apps/Codex".to_string();
        let mut app = installed_cli("codex", "Codex", std::slice::from_ref(&desktop));
        app.desktop_copies.push(app_manager::DesktopCopy { path: desktop, version: Some("26.1218.6710".into()) });
        assert!(check_updates(&[app], None).await.is_empty());
    }

    #[tokio::test]
    async fn desktop_cli_is_not_checked_or_mutated_and_stale_paths_never_fall_back() {
        let bundled = "C:/desktop/opencode-cli.exe".to_string();
        let standalone = "C:/bin/opencode.exe".to_string();
        let mut app = installed_cli("opencode", "OpenCode", &[bundled.clone(), standalone.clone()]);
        app.desktop_managed_paths = vec![bundled.clone()];
        assert!(app_manager::select_installation(&app, None).unwrap_err().contains("Desktop"));
        assert!(check_updates(std::slice::from_ref(&app), None).await.is_empty());
        app.path = Some(standalone.clone());
        assert_eq!(app_manager::select_installation(&app, None).unwrap(), standalone);
        assert!(app_manager::select_installation(&app, Some(&bundled)).is_err());
        let mut selected = HashMap::from([(app.id.clone(), bundled)]);
        assert!(check_updates(std::slice::from_ref(&app), Some(&selected)).await.is_empty());
        selected.insert(app.id.clone(), "C:/missing/opencode.exe".into());
        let items = check_updates(&[app], Some(&selected)).await;
        assert_eq!(items.len(), 1);
        assert!(items[0].error.as_deref().unwrap().contains("失效"));
        assert!(!items[0].update_available);
    }

    /// 正式版照常装最新的。不用指明版本，也就不为它联网。
    #[tokio::test]
    async fn only_a_prerelease_copy_needs_an_exact_target() {
        for local in [None, Some("0.3.0"), Some("2026.12.20"), Some("nightly")] {
            assert_eq!(prerelease_target("dsh", "C:/missing/dsh.cmd", local).await, Ok(None), "{local:?}");
        }
    }

    #[test]
    fn a_missing_version_is_never_reported_as_up_to_date() {
        assert_eq!(compare_with_latest(Some("2.1.232"), Some("2.1.352")), (true, None));
        assert_eq!(compare_with_latest(Some("2.1.352"), Some("2.1.352")), (false, None));
        for (local, latest, reason) in [(None, Some("2.1.352"), "读不到这一处"), (Some("2.1.352"), None, "无法获取最新版本"), (None, None, "无法获取最新版本")] {
            let (update_available, error) = compare_with_latest(local, latest);
            assert!(!update_available && error.is_some_and(|error| error.contains(reason)), "{local:?} {latest:?}");
        }
    }

    #[test]
    fn semver_orders_core_and_prerelease() {
        assert_eq!(compare_semver("2.10.0", "2.9.9"), Some(Ordering::Greater));
        assert_eq!(compare_semver("1.0.0", "1.0.0-beta.2"), Some(Ordering::Greater));
        assert_eq!(compare_semver("1.0.0-beta.10", "1.0.0-beta.2"), Some(Ordering::Greater));
        assert_eq!(compare_semver("1.0.0-beta.1", "1.0.0-beta.1"), Some(Ordering::Equal));
        assert!(parse_semver("1.2.3+238.gabcdef0").is_none());
        assert!(parse_semver("1.2.3+dev").is_none());
        assert_eq!(parse_semver("1.2.3+build.5").map(|(core, _)| core), Some([1, 2, 3]));
    }

    #[test]
    fn extract_version_handles_cli_output_shapes() {
        assert_eq!(extract_version("claude 2.1.44 (Claude Code)"), "2.1.44");
        assert_eq!(extract_version("codex-cli v0.98.0"), "0.98.0");
        assert_eq!(extract_version("version: 2.10.1-beta.1"), "2.10.1-beta.1");
        assert_eq!(extract_version("command not found"), "");
        assert_eq!(release_display_version("2026.1.0"), None);
    }

    #[test]
    fn npm_package_mapping_tracks_opencode_v2_and_kimi_aliases() {
        assert_eq!(npm_package_for_version("opencode", Some("2.0.0")), Some("@opencode/cli"));
        assert_eq!(npm_package_for_version("opencode", Some("1.9.9")), Some("opencode-ai"));
        assert_eq!(npm_package_for_version("opencode", None), Some("opencode-ai"));
        assert!(npm_package_candidates("kimi").contains(&"@moonshot-ai/kimi"));
        assert!(npm_package_candidates("kimi").contains(&"@moonshot-ai/kimi-code"));
    }

    #[test]
    fn prerelease_tags_only_apply_when_local_is_ahead_of_latest() {
        let tags = json!({ "latest": "1.0.0", "next": "1.1.0-beta.1" });
        let tags = tags.as_object().unwrap();
        assert_eq!(
            pick_latest_version(tags, &["next"], Some("1.1.0-beta.0")).as_deref(),
            Some("1.1.0-beta.1")
        );
        assert_eq!(
            pick_latest_version(tags, &["next"], Some("1.0.0")).as_deref(),
            Some("1.0.0")
        );
        assert_eq!(drop_latest_behind_local(Some("1.0.0".into()), Some("1.1.0")), None);
        assert_eq!(
            drop_latest_behind_local(Some("1.0.0".into()), Some("0.9.0")).as_deref(),
            Some("1.0.0")
        );
    }
}
