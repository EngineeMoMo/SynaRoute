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
use crate::app_manager_plan_command::openclaw::{Channel, Settings};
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
        // 每天自动出的 nightly 不算：装了预览版的，不该被带到那条线上。
        "gemini" => &["preview"],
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

/// 用户给客户端选的更新通道。
struct Channels {
    claude: Option<String>,
    openclaw: Settings,
}

impl Channels {
    fn read() -> Self {
        Self { claude: claude_update_channel(), openclaw: Settings::read() }
    }

    /// 装着 `local` 的这一处，现在能升到哪个版本。`dist_tags` 是 npm 上登记的各个标签。
    fn newest(
        &self,
        app_id: &str,
        dist_tags: &serde_json::Map<String, serde_json::Value>,
        local: Option<&str>,
    ) -> Option<String> {
        match app_id {
            "claude" => pick_claude_latest_version(dist_tags, self.claude.as_deref(), local),
            "openclaw" => self.openclaw.channel(local).newest(dist_tags),
            _ => pick_latest_version(dist_tags, npm_prerelease_tags(app_id), local),
        }
    }

    /// 装 `@latest` 就会装到 [`Self::newest`] 说的那个版本。`latest` 是这个标签现在指的版本。
    fn latest_tag_is_newest(&self, app_id: &str, latest: Option<&str>, local: Option<&str>) -> bool {
        // 装着的比它还新，就是在用抢先发布的那条线。Claude Code 的这种版本没有预发布后缀，比过才知道。
        let ahead = local.zip(latest).and_then(|(local, latest)| compare_semver(local, latest)) == Some(Ordering::Greater);
        match app_id {
            "claude" => claude_release_channel(self.claude.as_deref()) == "latest" && !ahead,
            "openclaw" => self.openclaw.channel(local) == Channel::Stable,
            // 国内的 npm 镜像把它的 `latest` 标成了 0.1.4。
            "grok" => false,
            _ => npm_prerelease_tags(app_id).is_empty() || !ahead,
        }
    }
}

pub(crate) async fn fetch_npm_latest_for_app(
    client: &reqwest::Client,
    app_id: &str,
    package: &str,
    local_version: Option<&str>,
) -> Option<String> {
    Channels::read().newest(app_id, &fetch_npm_dist_tags(client, package).await?, local_version)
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
        global_node_package, homebrew_installation, is_brew_managed_path,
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
        return fallback_latest_version(client, app_id, local).await;
    }
    if is_brew_managed_path(&real) {
        if let Some(install) = homebrew_installation(&real) {
            return fetch_homebrew_release(client, install).await;
        }
    }
    if let Some(package) = global_node_package(app_id, launcher, &real) {
        if let Some(name) = package.manifest.get("name").and_then(|value| value.as_str()) {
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

/// 这一处要升到哪个版本，要写进升级命令里。平时装 `@latest` 就行；装着预发布版的、选过更新通道的，
/// 得写明是哪个版本，不然装到的不是页面上说的那个。
pub(crate) async fn exact_target(
    app_id: &str,
    path: &str,
    local: Option<&str>,
) -> Result<Option<String>, String> {
    exact_target_with(&update_client()?, app_id, path, local).await
}

async fn exact_target_with(
    client: &reqwest::Client,
    app_id: &str,
    path: &str,
    local: Option<&str>,
) -> Result<Option<String>, String> {
    let prerelease = local.is_some_and(version_is_prerelease);
    if !prerelease {
        let tags = match npm_package_for_version(app_id, local) {
            Some(package) if !npm_prerelease_tags(app_id).is_empty() => fetch_npm_dist_tags(client, package).await,
            _ => None,
        }.unwrap_or_default();
        if Channels::read().latest_tag_is_newest(app_id, tags.get("latest").and_then(|tag| tag.as_str()), local) {
            return Ok(None);
        }
    }
    let target = latest_version_for_installation(client, app_id, path, local).await;
    if target.is_none() && !prerelease {
        return Err("没查到能升到哪个版本（网络不可用或来源未响应），请稍后再试。".to_string());
    }
    Ok(target)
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
    use std::sync::{Arc, Mutex};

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
    async fn an_ordinary_copy_needs_no_exact_target() {
        for local in [None, Some("0.3.0"), Some("2026.12.20"), Some("nightly")] {
            for app_id in ["dsh", "openclaw"] {
                assert_eq!(exact_target(app_id, "C:/missing/dsh.cmd", local).await, Ok(None), "{app_id} {local:?}");
            }
        }
    }

    /// 哪个网站都连不上的客户端，和它发出的每个请求的第一行。
    async fn offline() -> (reqwest::Client, Arc<Mutex<Vec<String>>>) {
        use tokio::io::AsyncReadExt;
        let proxy = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", proxy.local_addr().unwrap());
        let client = reqwest::Client::builder().proxy(reqwest::Proxy::all(address).unwrap()).build().unwrap();
        let asked = Arc::new(Mutex::new(Vec::new()));
        let log = asked.clone();
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = proxy.accept().await {
                let mut request = [0; 256];
                let read = socket.read(&mut request).await.unwrap_or(0);
                let first_line = String::from_utf8_lossy(&request[..read]).lines().next().map(str::to_string);
                log.lock().unwrap().extend(first_line);
            }
        });
        (client, asked)
    }

    /// Volta 装的来自 npm，要去那里查。它的启动文件是编译好的程序，看着像是从 GitHub 下载的。
    #[tokio::test]
    async fn a_volta_copy_is_looked_up_at_npm() {
        let tmp = tempfile::tempdir().unwrap();
        let bin = tmp.path().join("bin");
        std::fs::create_dir(&bin).unwrap();
        let file = |name: &str| bin.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
        for name in ["volta", "volta-shim", "copilot"] {
            std::fs::write(file(name), "MZ").unwrap();
        }
        let volta_2 = crate::app_manager_plan::tests::volta_copy(&tmp.path().join("2"), "copilot", "@github/copilot");
        crate::app_manager::tests::install_cli(volta_2.parent().unwrap(), "volta", "2.0.2");
        for copy in [file("copilot"), volta_2] {
            let (client, asked) = offline().await;
            assert_eq!(latest_version_for_installation(&client, "copilot", copy.to_str().unwrap(), Some("1.0.129")).await, None);
            let asked = asked.lock().unwrap();
            assert!(!asked.is_empty() && asked.iter().all(|line| line.contains("registry.npmjs.org")), "{asked:?}");
        }
    }

    /// 断网时，`@latest` 一定是最新版的照常升级。Grok 的不一定是，查不到就不能装：国内镜像上它是很旧的版本。
    #[tokio::test]
    async fn without_a_network_nothing_older_is_installed_by_mistake() {
        let (client, _) = offline().await;
        let target = |app_id, local| exact_target_with(&client, app_id, "C:/missing/program", Some(local));
        assert!(target("grok", "1.0.115").await.unwrap_err().contains("没查到能升到哪个版本"));
        assert_eq!(target("dsh", "0.3.0").await, Ok(None));
        // 预发布版为什么不能升，由生成升级命令的那一步来说。
        assert_eq!(target("dsh", "0.3.0-rc.3").await, Ok(None));
    }

    /// 国内镜像上 Grok 的 `latest` 是错的，所以每次都写明页面上说的那个版本。
    #[test]
    fn a_grok_upgrade_always_names_its_version() {
        let tags = json!({ "latest": "1.0.116", "alpha": "1.0.120" });
        let channels = Channels { claude: None, openclaw: Settings::default() };
        for local in [None, Some("1.0.115"), Some("1.0.116")] {
            assert!(!channels.latest_tag_is_newest("grok", Some("1.0.116"), local), "{local:?}");
            assert_eq!(channels.newest("grok", tags.as_object().unwrap(), local).as_deref(), Some("1.0.116"));
        }
    }

    /// 不写明版本、只装 `@latest` 时，装到的必须就是页面上说的那个最新版本。
    #[test]
    fn the_latest_tag_is_only_installed_when_the_page_offers_it() {
        let tags = json!({
            "latest": "2026.12.21", "stable": "2026.12.18", "next": "2026.12.23",
            "extended-stable": "2026.11.35", "beta": "2026.12.24-beta.1", "preview": "2026.12.24-preview.1",
        });
        let tags = tags.as_object().unwrap();
        let mut exact = Vec::new();
        for app_id in ["claude", "openclaw", "codex", "gemini", "dsh"] {
            for claude in [None, Some("latest"), Some("stable")] {
                for local in [None, Some("2026.12.17"), Some("2026.12.22"), Some("2026.11.34")] {
                    let channels = Channels { claude: claude.map(str::to_string), openclaw: Settings::default() };
                    let offered = channels.newest(app_id, tags, local);
                    if channels.latest_tag_is_newest(app_id, Some("2026.12.21"), local) {
                        assert_eq!(offered.as_deref(), Some("2026.12.21"), "{app_id} {claude:?} {local:?}");
                    } else {
                        exact.push((app_id, claude, local, offered));
                    }
                }
            }
        }
        let expected = |app_id, claude, local, offered: &str| (app_id, claude, local, Some(offered.to_string()));
        assert_eq!(exact, [
            // 装着抢先发布的版本，要继续升到更新的，不能换回 `latest`。
            expected("claude", None, Some("2026.12.22"), "2026.12.23"),
            expected("claude", Some("latest"), Some("2026.12.22"), "2026.12.23"),
            expected("claude", Some("stable"), None, "2026.12.18"),
            expected("claude", Some("stable"), Some("2026.12.17"), "2026.12.18"),
            expected("claude", Some("stable"), Some("2026.12.22"), "2026.12.18"),
            expected("claude", Some("stable"), Some("2026.11.34"), "2026.12.18"),
            expected("openclaw", None, Some("2026.11.34"), "2026.11.35"),
            expected("openclaw", Some("latest"), Some("2026.11.34"), "2026.11.35"),
            expected("openclaw", Some("stable"), Some("2026.11.34"), "2026.11.35"),
            expected("gemini", None, Some("2026.12.22"), "2026.12.24-preview.1"),
            expected("gemini", Some("latest"), Some("2026.12.22"), "2026.12.24-preview.1"),
            expected("gemini", Some("stable"), Some("2026.12.22"), "2026.12.24-preview.1"),
        ]);
    }

    /// 装着预览版的，要能看到下一个预览版；每天自动出的那条线不算。
    #[test]
    fn a_gemini_preview_is_offered_the_next_preview() {
        let tags = json!({ "latest": "0.74.0", "preview": "0.75.0-preview.2", "nightly": "0.76.0-nightly.20261218.gd2cc59adf" });
        let channels = Channels { claude: None, openclaw: Settings::default() };
        let newest = |local| channels.newest("gemini", tags.as_object().unwrap(), Some(local));
        assert_eq!(newest("0.75.0-preview.1").as_deref(), Some("0.75.0-preview.2"));
        assert_eq!(newest("0.73.0").as_deref(), Some("0.74.0"));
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
