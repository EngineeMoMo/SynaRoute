//! 「应用」页后端：19 个客户端的状态探测与安装。
//!
//! 应用清单、品牌图标、安装方式与 CC Switch「应用」页保持一致（前端见 `src/lib/apps.ts` /
//! `src/components/AppIcon.tsx`）。这里只查本机、只运行静态表里写死的命令；联网的更新检查与升级/卸载在 app_manager_lifecycle.rs。
//!
//! 探测分系统：`search` 是命令行客户端去哪些文件夹找，`launcher` 是认哪些文件、哪些算同一处，
//! `desktop` 是桌面应用从哪里认出来。命令行的版本取 `<exe> --version` 输出里第一个 x.y[.z]，
//! 程序跑不起来时取安装清单里登记的。
//! 所有子进程都走 `proc::hidden`（Windows 不弹控制台窗口），超时会连同进程树一起杀掉。

use serde::Serialize;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::{Output, Stdio};
use std::time::Duration;

use crate::app_manager_catalog::{
    current_platform, find_app, find_method, methods_for, visible_methods, AppDef, MethodDef, Shell, APPS,
};
use crate::app_manager_plan::{global_node_package, homebrew_installation, volta_record, Package};
use crate::app_manager_uninstall::brew_owner_matches;
use crate::app_manager_plan_command::openclaw;
use crate::app_manager_window::{self, Launch};
use crate::model::CategoryType;
use crate::proc::{environment::Environment, hidden};
use tokio::process::Command;

pub use crate::app_manager_catalog::AppKind;

#[path = "app_manager_desktop.rs"]
mod desktop;
#[path = "app_manager_grok.rs"]
pub(crate) mod grok;
#[path = "app_manager_launcher.rs"]
mod launcher;
#[cfg(windows)]
#[path = "app_manager_opencode.rs"]
mod opencode;
#[path = "app_manager_search.rs"]
pub(crate) mod search;

const VERSION_TIMEOUT: Duration = Duration::from_secs(5);
/// 安装、升级和卸载命令最多跑多久。网络慢时十几分钟下不完是常事，所以只用来兜住真正卡死的。
pub(crate) const CHANGE_TIMEOUT: Duration = Duration::from_secs(90 * 60);
// OpenClaw 升级时，光准备就给了自己 45 分钟，之后每一步 30 分钟。我们先停掉它，就会停在换了一半的地方。
const _: () = assert!(CHANGE_TIMEOUT.as_secs() >= (45 + 30) * 60);
const CAPTURE_LIMIT: usize = 4 * 1024 * 1024;
/// detect_all 的并发上限：19 个应用里很多要等 `--version` 的 5 秒超时，串行太慢。
const DETECT_CONCURRENCY: usize = 4;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInstallMethod {
    pub id: String,
    pub label: String,
    pub command: String,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedApp {
    pub id: String,
    pub name: String,
    /// 客户端类型（cli / desktop）：前端据此决定按钮文案，不再维护硬编码名单。
    pub kind: AppKind,
    pub category: Option<CategoryType>,
    pub installed: bool,
    pub version: Option<String>,
    /// 默认的那一处一运行就报错。其余的在检测时没有试过。
    pub broken: bool,
    pub path: Option<String>,
    pub guide_url: String,
    pub methods: Vec<AppInstallMethod>,
    /// 已安装时可直接复制的「窗口打开命令」；未安装为 None。
    pub window_command: Option<String>,
    /// 探测到的全部安装路径（第一条即 `path`），一处一条；多于一条 = 多副本安装。
    pub installations: Vec<String>,
    /// `installations` 里随桌面版一起装的命令行程序：能在终端里用，升级和卸载归桌面版管。
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub desktop_managed_paths: Vec<String>,
    /// `installations` 里的桌面应用。Codex 的命令行版和桌面版在同一行，要靠它分清。
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub desktop_copies: Vec<DesktopCopy>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopCopy {
    pub path: String,
    pub version: Option<String>,
}

impl ManagedApp {
    pub(crate) fn desktop_managed(&self, path: &str) -> bool {
        self.desktop_managed_paths.iter().any(|known| same_path_text(known, path))
    }

    pub(crate) fn is_desktop_copy(&self, path: &str) -> bool {
        self.desktop_copies.iter().any(|copy| launcher::same_installation(&copy.path, path))
    }

    /// 有没有命令行程序。Codex 只装了桌面版时也算「已安装」，但它的命令行版还没装。
    pub(crate) fn has_command_line(&self) -> bool {
        self.installations.iter().any(|path| !self.is_desktop_copy(path))
    }
}

/// 探测到的一处安装。
struct Installation {
    path: PathBuf,
    launch: Launch,
    /// 桌面应用在查找时就能读到；命令行程序要运行 `--version`，只对用得上的那一处跑。
    version: Option<String>,
}

// ---------------------------------------------------------------------------
// Tauri 命令
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn list_managed_apps() -> Result<Vec<ManagedApp>, String> {
    Ok(detect_all().await)
}

#[tauri::command]
pub async fn install_managed_app(app_id: String, method_id: String) -> Result<ManagedApp, String> {
    let def = find_app(&app_id).ok_or_else(|| format!("未知应用：{app_id}"))?;
    let method = find_method(def, &method_id)
        .ok_or_else(|| format!("当前平台不支持该安装方式：{method_id}"))?;
    if !visible_methods(def).iter().any(|visible| visible.id == method.id) {
        return Err(format!("当前平台不支持该安装方式：{method_id}"));
    }

    let mut command = install_command(method);
    let output = run_with_timeout(&mut command, CHANGE_TIMEOUT)
        .await
        .map_err(|error| not_finished("安装命令", CHANGE_TIMEOUT, &error))?;

    if !output.status.success() {
        let detail = tail(&output_text(&output), 2000);
        let code = output
            .status
            .code()
            .map(|code| code.to_string())
            .unwrap_or_else(|| "未知".to_string());
        return Err(if detail.is_empty() {
            format!("安装命令结束，退出码 {code}，没有输出")
        } else {
            format!("安装命令失败（退出码 {code}）：\n{detail}")
        });
    }

    // 命令成功不代表可执行文件已经能被找到（有的 installer 只改 PATH 的作用域），
    // 所以重新跑一遍探测；找不到就原样返回 installed=false，由前端提示「重新检测」。
    Ok(detect_one(def, &search::dirs().await).await)
}

#[tauri::command]
pub async fn open_managed_app_window(app_id: String, path: Option<String>) -> Result<(), String> {
    let def = find_app(&app_id).ok_or_else(|| format!("未知应用：{app_id}"))?;
    // 只接受当前确实探测到的副本路径，避免前端传入任意可执行文件被启动。
    let located = locate_selected_app(def, path.as_deref())
        .await
        .ok_or_else(|| {
            if path.is_some() {
                format!("所选 {} 安装副本已失效，请重新检测。", def.name)
            } else {
                format!("未检测到 {}，请先安装或重新检测。", def.name)
            }
        })?;
    app_manager_window::launch_app_window(&located.launch, &located.path).await
}

#[tauri::command]
pub async fn get_managed_app_window_command(
    app_id: String,
    path: Option<String>,
) -> Result<Option<String>, String> {
    let def = find_app(&app_id).ok_or_else(|| format!("未知应用：{app_id}"))?;
    let located = locate_selected_app(def, path.as_deref())
        .await
        .ok_or_else(|| format!("所选 {} 安装副本已失效，请重新检测。", def.name))?;
    Ok(app_manager_window::window_command(&located.launch, &located.path))
}

fn install_command(method: &MethodDef) -> Command {
    #[cfg(windows)]
    {
        match method.shell {
            Shell::PowerShell => {
                let mut command = hidden("powershell");
                command.args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    method.command,
                ]);
                command
            }
            Shell::Cmd => {
                let mut command = hidden("cmd");
                // args 会按 CommandLineToArgvW 规则把内嵌双引号转义成反斜杠+引号，cmd 不认这种转义；
                // 像 MCODE 的 --allow-scripts="a,b" 会被原样吞掉引号。整条命令用 raw_arg 原样交给 cmd。
                command.args(["/D", "/S", "/C"]);
                command.raw_arg(method.command);
                command
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = method.shell;
        let mut command = hidden("sh");
        command.args(["-lc", method.command]);
        command
    }
}

// ---------------------------------------------------------------------------
// 状态探测
// ---------------------------------------------------------------------------

async fn detect_all() -> Vec<ManagedApp> {
    let dirs = search::dirs().await;
    // 19 个应用逐个跑 `--version` 最坏要等 19×5s；按 4 个一组并发，join_all 保持组内与 APPS 的顺序。
    let mut out = Vec::with_capacity(APPS.len());
    for chunk in APPS.chunks(DETECT_CONCURRENCY) {
        let mut batch = Vec::with_capacity(chunk.len());
        for def in chunk {
            batch.push(detect_one(def, &dirs));
        }
        out.extend(futures_util::future::join_all(batch).await);
    }
    out
}

async fn detect_one(def: &AppDef, dirs: &[PathBuf]) -> ManagedApp {
    let found = find_installations(def, dirs);
    let default = found.first();
    let CliProbe { version, broken } = match default {
        Some(copy) if copy.launch == Launch::Terminal => probe_cli(def.id, &copy.path).await,
        copy => CliProbe { version: copy.and_then(|copy| copy.version.clone()), broken: false },
    };
    let text = |copy: &Installation| copy.path.to_string_lossy().into_owned();
    let installations: Vec<String> = found.iter().map(text).collect();
    #[cfg(windows)]
    let desktop_managed_paths = installations.iter()
        .filter(|path| def.id == "opencode" && opencode::is_bundled(Path::new(path)))
        .cloned().collect();
    #[cfg(not(windows))]
    let desktop_managed_paths = Vec::new();
    ManagedApp {
        id: def.id.to_string(),
        name: def.name.to_string(),
        kind: def.kind,
        category: def.category,
        installed: default.is_some(),
        version,
        broken,
        path: default.map(text),
        guide_url: def.guide_url.to_string(),
        methods: methods_for(def),
        window_command: default.and_then(|copy| app_manager_window::window_command(&copy.launch, &copy.path)),
        installations,
        desktop_managed_paths,
        desktop_copies: found
            .iter()
            .filter(|copy| copy.launch != Launch::Terminal)
            .map(|copy| DesktopCopy { path: text(copy), version: copy.version.clone() })
            .collect(),
    }
}

/// 单个应用重新探测（卸载后刷新那一行用，不必重扫 19 个应用）。
pub(crate) async fn detect_app(app_id: &str) -> Option<ManagedApp> {
    let def = find_app(app_id)?;
    Some(detect_one(def, &search::dirs().await).await)
}

/// 只定位、不跑 `--version`。传入的 path 必须对得上当前探测到的一处安装，否则视为已失效。
async fn locate_selected_app(def: &AppDef, requested: Option<&str>) -> Option<Installation> {
    pick(find_installations(def, &search::dirs().await), requested)
}

fn pick(found: Vec<Installation>, requested: Option<&str>) -> Option<Installation> {
    let mut found = found.into_iter();
    match requested {
        Some(requested) => found.find(|copy| launcher::same_installation(&copy.path.to_string_lossy(), requested)),
        None => found.next(),
    }
}

/// 一个应用在本机的全部安装。命令行程序在前：Codex 两种都装了时，默认操作的是命令行版。
fn find_installations(def: &AppDef, dirs: &[PathBuf]) -> Vec<Installation> {
    let mut paths = Vec::new();
    if def.kind == AppKind::Cli {
        paths = launcher::find(current_platform(), def.binary, dirs);
    }
    if def.id == "grok" {
        grok::merge(&mut paths, &grok::home());
    }
    #[cfg(windows)]
    if def.id == "opencode" {
        opencode::include_desktop_cli(&mut paths, dirs);
    }
    paths
        .into_iter()
        .map(|path| Installation { path, launch: Launch::Terminal, version: None })
        .chain(desktop::find(def.id))
        .collect()
}

pub(crate) fn same_path(a: &Path, b: &Path) -> bool {
    same_path_text(&a.to_string_lossy(), &b.to_string_lossy())
}

pub(crate) fn normalize_path_text(path: &str) -> String {
    let normalized = path.trim().replace('\\', "/");
    let normalized = normalized.trim_end_matches('/').to_string();
    if cfg!(windows) {
        normalized.to_ascii_lowercase()
    } else {
        normalized
    }
}

pub(crate) fn same_path_text(a: &str, b: &str) -> bool {
    normalize_path_text(a) == normalize_path_text(b)
}

/// 多副本安装时只允许前端选择本次探测到的路径；未传时使用列表里的默认副本。
pub(crate) fn select_installation(app: &ManagedApp, requested: Option<&str>) -> Result<String, String> {
    let requested = requested.or(app.path.as_deref())
        .ok_or_else(|| format!("{} 尚未安装。", app.name))?;
    let selected = app.installations.iter().find(|path| launcher::same_installation(path, requested))
        .ok_or_else(|| format!("所选 {} 安装副本已失效，请重新检测。", app.name))?;
    if app.desktop_managed(selected) {
        return Err(format!("该副本由 {} Desktop 管理，请通过桌面版升级或卸载。", app.name));
    }
    if app.is_desktop_copy(selected) {
        return Err(format!("所选副本是 {} 桌面版：升级用应用自带的更新，卸载在系统里操作。", app.name));
    }
    Ok(selected.clone())
}

/// 试运行一处命令行安装的结果。
#[derive(Debug, PartialEq)]
pub(crate) struct CliProbe {
    pub version: Option<String>,
    /// 一运行就报错。
    pub broken: bool,
}

/// 试运行选中的那一处。默认的那一处检测时已经试过，不再跑一遍。
pub(crate) async fn probe_installation(app: &ManagedApp, selected: &str) -> CliProbe {
    if app.path.as_deref().is_some_and(|default| same_path_text(default, selected)) {
        return CliProbe { version: app.version.clone(), broken: app.broken };
    }
    probe_cli(&app.id, Path::new(selected)).await
}

/// 版本先问程序自己；它答不上来时，看安装清单里登记的。
async fn probe_cli(app_id: &str, program: &Path) -> CliProbe {
    let mut command = hidden(program);
    command.arg("--version");
    let (version, broken) = read_version(run_with_timeout(&mut command, VERSION_TIMEOUT).await);
    if version.is_none() {
        return CliProbe { version: packaged_version(app_id, program), broken };
    }
    let incomplete = app_id == "openclaw"
        && installed_package(app_id, program).is_some_and(|package| openclaw::is_incomplete(&package.directory));
    CliProbe { version, broken: broken || incomplete }
}

/// 从 `--version` 的运行结果里读出 (版本, 是不是坏了)。
fn read_version(result: std::io::Result<Output>) -> (Option<String>, bool) {
    match result {
        Ok(output) if output.status.success() => (parse_version(&output_text(&output)), false),
        // 退出码不是 0，输出就是报错。里面的数字不是它的版本：可能来自文件夹名（nvm 的 v22.9.0），
        // 也可能是 Node 崩溃时报的 Node 自己的版本。
        Ok(output) => (None, !runtime_missing(&output)),
        // 超时可能只是慢；「文件正忙」是别的程序正在替换它。都不算坏。
        Err(error) => (None, !matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::ExecutableFileBusy)),
    }
}

/// 只是找不到运行它要用的 node 或 bun。从桌面启动的程序看不到终端里加的 PATH，所以这不说明它坏了。
fn runtime_missing(output: &Output) -> bool {
    // macOS / Linux 有专门的退出码。cmd 的退出码和别的失败一样是 1，只能看报错里点了谁的名。
    let stderr = String::from_utf8_lossy(&output.stderr);
    output.status.code() == Some(127)
        || ["node", "bun"].iter().any(|name| [format!("'{name}'"), format!("\"{name}\"")].iter().any(|named| stderr.contains(named)))
}

/// npm、pnpm、yarn、bun 装的，包里的 package.json 登记着版本；Volta 装的，写在它自己的记录里；
/// Homebrew 装的，看放它的文件夹叫什么。
fn packaged_version(app_id: &str, program: &Path) -> Option<String> {
    let registered = installed_package(app_id, program).map(|package| package.manifest);
    if let Some(registered) = registered.or_else(|| volta_record(app_id, program).map(|(_, record)| record)) {
        return Some(registered.get("version")?.as_str()?.to_string());
    }
    let install = homebrew_installation(&std::fs::canonicalize(program).ok()?)?;
    install.version.filter(|_| brew_owner_matches(app_id, install.kind, &install.token))
}

fn installed_package(app_id: &str, program: &Path) -> Option<Package> {
    global_node_package(app_id, program, &std::fs::canonicalize(program).ok()?)
}

/// 从输出里抓第一个 `x.y[.z]` 版本，连同预发布后缀（手写扫描，不引正则）。
pub(crate) fn parse_version(text: &str) -> Option<String> {
    text.split_whitespace().find_map(|word| {
        // `v1.2.3` 里的 v 不算在内。它前面不能还连着字母：`0.75.0-preview.1` 里的 v 是单词的一部分。
        let after_v = word.match_indices(['v', 'V']).filter(|(at, _)| !word[..*at].ends_with(char::is_alphanumeric));
        // Oh My Pi 答的是 `omp/19.8.13`。
        let after_slash = word.rsplit_once('/').map(|(_, last)| last);
        std::iter::once(word).chain(after_slash).chain(after_v.map(|(at, _)| &word[at + 1..])).find_map(leading_version)
    })
}

fn leading_version(text: &str) -> Option<String> {
    let mut parts = text.split('.');
    let mut number = || parts.next().is_some_and(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()));
    if !(number() && number()) {
        return None;
    }
    let end = text.find(|c: char| !c.is_ascii_alphanumeric() && !".-+".contains(c)).unwrap_or(text.len());
    Some(text[..end].trim_end_matches(['.', '-', '+']).to_string())
}

/// 命令没跑完时怎么告诉用户。
pub(crate) fn not_finished(name: &str, limit: Duration, error: &std::io::Error) -> String {
    if error.kind() == ErrorKind::TimedOut {
        let minutes = limit.as_secs() / 60;
        return format!("{name}运行了 {minutes} 分钟还没结束，已经停掉。可能是网络太慢，请稍后再试。");
    }
    format!("无法运行{name}：{error}")
}

pub(crate) fn output_text(output: &Output) -> String {
    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !stderr.trim().is_empty() {
        if !text.ends_with('\n') && !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    text.trim().to_string()
}

pub(crate) fn tail(text: &str, max_chars: usize) -> String {
    let count = text.chars().count();
    if count <= max_chars {
        return text.to_string();
    }
    text.chars().skip(count - max_chars).collect()
}

// ---------------------------------------------------------------------------
// 子进程：带超时、超时杀整棵进程树、输出上限 4 MiB
// ---------------------------------------------------------------------------

async fn read_capped<R: tokio::io::AsyncRead + Unpin>(pipe: &mut R) -> std::io::Result<Vec<u8>> {
    use tokio::io::AsyncReadExt;

    let mut bytes = Vec::new();
    pipe.take(CAPTURE_LIMIT as u64 + 1).read_to_end(&mut bytes).await?;
    if bytes.len() > CAPTURE_LIMIT {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "命令输出超过 4 MiB 上限",
        ));
    }
    Ok(bytes)
}

pub(crate) async fn run_with_timeout(command: &mut Command, limit: Duration) -> std::io::Result<Output> {
    Environment::now().apply(command);
    command.kill_on_drop(true);
    // 没有人能回答它的提问。读不到输入，它会用默认答案或报错，而不是一直等到超时。
    command.stdin(Stdio::null());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());

    let (mut child, tree) = crate::proc::tree::spawn(command).await?;
    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| std::io::Error::other("stdout 未建立管道"))?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| std::io::Error::other("stderr 未建立管道"))?;

    let mut tree = Some(tree);
    let result = tokio::time::timeout(limit, async {
        tokio::try_join!(
            async {
                let status = child.wait().await?;
                drop(tree.take());
                Ok::<_, std::io::Error>(status)
            },
            read_capped(&mut stdout),
            read_capped(&mut stderr),
        )
    })
    .await;

    match result {
        Ok(Ok((status, stdout, stderr))) => Ok(Output { status, stdout, stderr }),
        other => {
            drop(tree);
            let _ = child.start_kill();
            drop(stdout);
            drop(stderr);
            let _ = tokio::time::timeout(Duration::from_secs(1), child.wait()).await;
            Err(match other {
                Ok(Err(error)) => error,
                _ => std::io::Error::new(std::io::ErrorKind::TimedOut, "命令执行超时"),
            })
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn app_catalog_matches_frontend_order() {
        let ids: Vec<&str> = APPS.iter().map(|app| app.id).collect();
        assert_eq!(
            ids,
            vec![
                "claude-desktop", "kimi", "claude", "codex", "gemini", "grok", "opencode", "openclaw",
                "hermes", "pi", "mcode", "dsh", "agy", "omp", "copilot", "workbuddy", "codebuddy",
                "zcode", "qoder",
            ]
        );
        assert_eq!(APPS.len(), 19);
        assert!(APPS.iter().all(|app| !app.name.is_empty() && !app.guide_url.is_empty()));
        assert_eq!(APPS.iter().filter(|app| app.category.is_some()).count(), 11);
    }

    #[test]
    fn catalog_methods_are_unique_and_point_at_static_commands() {
        for app in APPS {
            let mut ids: Vec<&str> = app.methods.iter().map(|method| method.id).collect();
            let total = ids.len();
            ids.sort_unstable();
            ids.dedup();
            assert_eq!(ids.len(), total, "{} 有重复的安装方式 id", app.id);
            assert!(app.methods.iter().all(|method| !method.command.trim().is_empty()));
            assert!(app.methods.iter().all(|method| !method.command.contains('\n')));
            assert_eq!(app.methods.iter().filter(|method| method.recommended).count(), if app.methods.is_empty() { 0 } else { 1 }, "{} 应恰好有一个推荐方式", app.id);
            assert!(find_method(app, "definitely-not-a-method").is_none());
        }
        assert!(find_app("definitely-not-an-app").is_none());
        assert!(find_method(find_app("claude").unwrap(), "npm").is_some());
    }

    #[test]
    fn parse_version_reads_cli_output_shapes() {
        for (output, version) in [
            ("1.5.0\n", "1.5.0"),
            ("claude 2.1.44 (Claude Code)", "2.1.44"),
            ("codex-cli v0.98.0", "0.98.0"),
            ("OpenCode-v2.6.7", "2.6.7"),
            ("GitHub Copilot CLI 1.0.129.", "1.0.129"),
            ("Hermes Agent v0.9.0 (2026.4.13)", "0.9.0"),
            ("  0.9\n", "0.9"),
            ("omp/19.8.13\n", "19.8.13"),
            ("@scope/cli/1.2.3 linux-x64 node-v22.9.0", "1.2.3"),
            ("/home/me/.nvm/versions/node/v22.9.0/bin/node", "22.9.0"),
        ] {
            assert_eq!(parse_version(output).as_deref(), Some(version), "{output}");
        }
        for output in ["", "'claude' 不是内部或外部命令", "command not found", "codex.cmd", "v2", "rev2.1 build"] {
            assert_eq!(parse_version(output), None, "{output}");
        }
    }

    /// 预发布后缀丢了，就会被当成正式版：检查更新比错版本，升级时还可能换成别的渠道。
    #[test]
    fn a_prerelease_version_keeps_its_whole_suffix() {
        for version in ["0.75.0-preview.1", "2.10.1-beta.1", "0.3.0-rc.4", "2.0.0-dev", "1.4.0-alpha", "0.76.0-nightly.20261218.gd2cc59adf"] {
            for output in [version.to_string(), format!("version: v{version}\n"), format!("cli {version} (build 7)")] {
                assert_eq!(parse_version(&output).as_deref(), Some(version), "{output}");
            }
        }
    }

    #[test]
    fn tail_keeps_the_end_of_long_failures() {
        assert_eq!(tail("abcdef", 3), "def");
        assert_eq!(tail("abc", 10), "abc");
        assert_eq!(tail("你好世界", 2), "世界");
    }

    /// 停掉一个太慢的命令时，要说清等了多久、是我们停的，不能说成「无法运行」。
    #[tokio::test]
    async fn a_command_stopped_by_the_time_limit_says_so() {
        #[cfg(windows)]
        let mut command = hidden("ping");
        #[cfg(windows)]
        command.args(["-n", "30", "127.0.0.1"]);
        #[cfg(unix)]
        let mut command = hidden("sleep");
        #[cfg(unix)]
        command.arg("30");
        let stopped = run_with_timeout(&mut command, Duration::from_millis(300)).await.unwrap_err();
        let said = not_finished("升级命令", CHANGE_TIMEOUT, &stopped);
        assert!(said.starts_with("升级命令运行了 90 分钟还没结束，已经停掉。"), "{said}");
        let missing = run_with_timeout(&mut hidden("synaroute-no-such-program"), CHANGE_TIMEOUT).await.unwrap_err();
        assert!(not_finished("升级命令", CHANGE_TIMEOUT, &missing).starts_with("无法运行升级命令："));
    }

    /// 命令停下来提问时没有人回答，不能让它一直等到超时。
    #[tokio::test]
    async fn a_command_that_asks_a_question_does_not_wait_for_an_answer() {
        #[cfg(windows)]
        let (program, args) = ("cmd", ["/D", "/C", "set /p answer=continue? & echo asked"]);
        #[cfg(unix)]
        let (program, args) = ("sh", ["-c", "read answer; echo asked", "sh"]);
        let output = run_with_timeout(hidden(program).args(args), Duration::from_secs(20)).await.unwrap();
        assert!(output_text(&output).contains("asked"));
    }

    #[test]
    fn visible_methods_follow_the_current_platform() {
        let claude = find_app("claude").expect("claude");
        let methods = visible_methods(claude);
        assert!(!methods.is_empty());
        assert!(methods.iter().all(|method| method.platforms.contains(&crate::app_manager_catalog::current_platform())));
        assert!(methods.iter().filter(|method| method.recommended).count() <= 1);
    }

    /// 装一个能真的运行的命令行程序，返回它的启动文件。Windows 上照 npm 的样子写全三个文件。
    pub(crate) fn install_cli(dir: &Path, command: &str, version: &str) -> PathBuf {
        #[cfg(windows)]
        {
            std::fs::write(dir.join(command), "#!/bin/sh\n").unwrap();
            std::fs::write(dir.join(format!("{command}.ps1")), "").unwrap();
            let launcher = dir.join(format!("{command}.cmd"));
            std::fs::write(&launcher, format!("@echo {version}\r\n")).unwrap();
            launcher
        }
        #[cfg(unix)]
        {
            let launcher = dir.join(command);
            write_script(&launcher, &format!("#!/bin/sh\necho {version}\n"));
            launcher
        }
    }

    /// 写一个马上要运行的脚本。Linux 上自己写完就运行，偶尔会报「Text file busy」：别的测试正好在启动
    /// 程序，那个子进程手里还拿着这个文件的写入口。交给另一个程序去写就不会。
    pub(crate) fn write_script(program: &Path, text: &str) {
        #[cfg(windows)]
        std::fs::write(program, text).unwrap();
        #[cfg(unix)]
        {
            let draft = tempfile::NamedTempFile::new().unwrap();
            std::fs::write(&draft, text).unwrap();
            // 不用 cp：有的系统上，它会把链接换成普通文件。
            let write = r#"cat "$1" > "$2" && chmod 755 "$2""#;
            let done = std::process::Command::new("sh").args(["-c", write, "sh"]).arg(draft.path()).arg(program).status();
            assert!(done.unwrap().success());
        }
    }

    #[tokio::test]
    async fn one_npm_install_is_one_row_entry_and_older_paths_still_reach_it() {
        let tmp = tempfile::tempdir().unwrap();
        let launcher = install_cli(tmp.path(), "claude", "2.1.44");
        let def = find_app("claude").unwrap();
        let dirs = [tmp.path().to_path_buf()];
        let app = detect_one(def, &dirs).await;
        let path = launcher.to_string_lossy().into_owned();
        assert_eq!(app.installations, std::slice::from_ref(&path));
        assert_eq!((app.installed, app.path.as_ref(), app.version.as_deref()), (true, Some(&path), Some("2.1.44")));
        assert!(app.desktop_copies.is_empty() && app.has_command_line());

        // 合并之前列表里有不带扩展名的那一个，拿它来打开、升级、卸载都要落到这一处。
        let without_extension = tmp.path().join("claude").to_string_lossy().into_owned();
        assert_eq!(select_installation(&app, Some(&without_extension)).unwrap(), path);
        assert_eq!(pick(find_installations(def, &dirs), Some(&without_extension)).unwrap().path, launcher);
        let elsewhere = tmp.path().join("other").join("claude").to_string_lossy().into_owned();
        assert!(select_installation(&app, Some(&elsewhere)).unwrap_err().contains("失效"));
        assert!(pick(find_installations(def, &dirs), Some(&elsewhere)).is_none());
    }

    /// 一运行就报错退出的程序。最后一行照 Node 崩溃时的样子写：那是 Node 的版本。
    pub(crate) fn failing_cli(dir: &Path, command: &str) -> PathBuf {
        let program = install_cli(dir, command, "");
        #[cfg(windows)]
        write_script(&program, "@echo Node.js v22.9.0 1>&2\r\n@exit /b 1\r\n");
        #[cfg(unix)]
        write_script(&program, "#!/bin/sh\necho 'Node.js v22.9.0' >&2\nexit 1\n");
        program
    }

    /// 照 npm 的布局装一份跑不起来的：安装清单还在，Windows 上主程序已经没了。返回启动文件。
    pub(crate) fn install_broken_npm_cli(prefix: &Path, command: &str, package: &str, version: &str) -> PathBuf {
        let dir = prefix.join(if cfg!(windows) { "node_modules" } else { "lib/node_modules" }).join(package);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("package.json"), format!(r#"{{"name":"{package}","version":"{version}"}}"#)).unwrap();
        #[cfg(windows)]
        {
            // cmd 找不到主程序时，报错里带着整条路径。
            let launcher = prefix.join(format!("{command}.cmd"));
            let program = format!("%~dp0\\node_modules\\{}\\{command}.exe", package.replace('/', "\\"));
            std::fs::write(&launcher, format!("@\"{program}\" %*\r\n")).unwrap();
            launcher
        }
        #[cfg(unix)]
        {
            let bin = prefix.join("bin");
            std::fs::create_dir(&bin).unwrap();
            std::os::unix::fs::symlink(failing_cli(&dir, command), bin.join(command)).unwrap();
            bin.join(command)
        }
    }

    /// 自动更新中断后，启动文件还在、主程序没了；nvm 的文件夹名又正好是 Node 的版本号。
    #[tokio::test]
    async fn a_copy_that_cannot_run_shows_its_installed_version() {
        let tmp = tempfile::tempdir().unwrap();
        let npm = tmp.path().join("npm-global");
        std::fs::create_dir(&npm).unwrap();
        let healthy = install_cli(&npm, "claude", "2.1.352");
        let broken = install_broken_npm_cli(&tmp.path().join("v22.9.0"), "claude", "@anthropic-ai/claude-code", "2.1.232");
        let def = find_app("claude").unwrap();
        let broken_dir = broken.parent().unwrap().to_path_buf();

        let installed = CliProbe { version: Some("2.1.232".into()), broken: true };
        let alone = detect_one(def, std::slice::from_ref(&broken_dir)).await;
        assert_eq!((alone.version.as_deref(), alone.broken), (Some("2.1.232"), true), "坏的那一处是默认副本");
        assert_eq!(probe_installation(&alone, alone.path.as_deref().unwrap()).await, installed);

        let both = detect_one(def, &[npm, broken_dir]).await;
        let (healthy, broken) = (healthy.to_string_lossy(), broken.to_string_lossy());
        assert_eq!(both.installations, [healthy.clone(), broken.clone()]);
        assert_eq!(probe_installation(&both, &healthy).await, CliProbe { version: Some("2.1.352".into()), broken: false });
        assert_eq!(probe_installation(&both, &broken).await, installed, "切到坏的那一处");

        // Volta 装的，包不在启动文件旁边。
        let volta = crate::app_manager_plan::tests::volta_copy(&tmp.path().join("volta"), "copilot", "@github/copilot");
        write_script(&volta, if cfg!(windows) { "@exit /b 1\r\n" } else { "#!/bin/sh\nexit 1\n" });
        assert_eq!(probe_cli("copilot", &volta).await, CliProbe { version: Some("1.0.0".into()), broken: true });
    }

    /// 升级命令成功，不等于那一处能用了：Claude Code 的主程序是可选依赖，没下载到时 npm 照样报成功。
    #[tokio::test]
    async fn an_update_only_counts_when_the_selected_copy_runs_afterwards() {
        use crate::app_manager_lifecycle::{finish_update, tests::{finished, not_asked}};
        let tmp = tempfile::tempdir().unwrap();
        let npm = tmp.path().join("npm-global");
        std::fs::create_dir(&npm).unwrap();
        let default = install_cli(&npm, "claude", "2.1.352").to_string_lossy().into_owned();
        let other = install_broken_npm_cli(&tmp.path().join("v22.9.0"), "claude", "@anthropic-ai/claude-code", "2.1.358");
        let other_dir = other.parent().unwrap().to_path_buf();
        let selected = other.to_string_lossy().into_owned();
        let app = detect_one(find_app("claude").unwrap(), &[npm, other_dir.clone()]).await;
        let (before, output) = (CliProbe { version: Some("2.1.232".into()), broken: false }, finished(0, ""));
        let broken = finish_update(&app, &selected, &before, &output, not_asked()).await;
        assert!(broken.unwrap_err().contains("一运行就报错"));
        // 命令也报了错时，装上了新版本但跑不起来，仍然是没升成。
        let failed = finish_update(&app, &selected, &before, &finished(1, "npm error"), not_asked()).await;
        assert!(failed.unwrap_err().contains("npm error"));

        install_cli(&other_dir, "claude", "2.1.358");
        let done = finish_update(&app, &selected, &before, &output, not_asked()).await.unwrap();
        assert_eq!((done.path.as_deref(), done.local_version.as_deref()), (Some(&*selected), Some("2.1.358")), "报的是这一处的版本");
        let gone = tmp.path().join("gone").join("claude").to_string_lossy().into_owned();
        let same = CliProbe { version: Some("2.1.352".into()), broken: false };
        let moved = finish_update(&app, &gone, &same, &output, not_asked()).await.unwrap();
        assert_eq!((moved.path, moved.local_version.as_deref()), (Some(default), Some("2.1.352")), "升级时换了位置");
    }

    /// 有的升级命令只下载好新版本、没有换上，也照样报成功。版本没变就要照实说。
    #[tokio::test]
    async fn an_update_that_leaves_the_old_version_is_not_reported_as_done() {
        use crate::app_manager_lifecycle::{finish_update, tests::{finished, not_asked}};
        let tmp = tempfile::tempdir().unwrap();
        let path = install_cli(tmp.path(), "openclaw", "2026.12.18").to_string_lossy().into_owned();
        let app = detect_one(find_app("openclaw").unwrap(), &[tmp.path().to_path_buf()]).await;
        let before = |version: Option<&str>, broken| CliProbe { version: version.map(str::to_string), broken };
        // 服务停着时，它自己就是这么说的。
        let said = "The release is prepared, but the Gateway restart could not be confirmed.";
        let output = finished(0, said);

        // 查不到最新版本时也要说；本来就是最新的，不算没升成。
        for (latest, newest) in [(Some("2026.12.21"), false), (None, false), (Some("2026.12.18"), true)] {
            let latest = latest.map(str::to_string);
            let result = finish_update(&app, &path, &before(Some("2026.12.18"), false), &output, async { latest }).await;
            assert_eq!(result.is_ok(), newest);
            if let Err(error) = result {
                assert!(error.contains("版本没有变，还是 2026.12.18。OpenClaw 已经下载好新版本"), "{error}");
                assert!(error.ends_with(said), "它自己的说明要带上：{error}");
            }
        }
        // 版本变了、原来就坏了、原来读不到版本的，都不用再查。
        for before in [before(Some("2026.12.9"), false), before(Some("2026.12.18"), true), before(None, false)] {
            let done = finish_update(&app, &path, &before, &output, not_asked()).await.unwrap();
            assert_eq!((done.local_version.as_deref(), done.error), (Some("2026.12.18"), None), "{before:?}");
        }
    }

    /// 命令报了错，版本却已经换了：两件事都要说，不能只说升级失败。
    #[tokio::test]
    async fn a_failed_update_command_still_tells_when_the_version_did_change() {
        use crate::app_manager_lifecycle::{finish_update, tests::{finished, not_asked}};
        let tmp = tempfile::tempdir().unwrap();
        let path = install_cli(tmp.path(), "openclaw", "2026.12.21").to_string_lossy().into_owned();
        let app = detect_one(find_app("openclaw").unwrap(), &[tmp.path().to_path_buf()]).await;
        let output = finished(1, "Doctor could not enter maintenance.");
        let after = async |version: Option<&str>| {
            let before = CliProbe { version: version.map(str::to_string), broken: false };
            finish_update(&app, &path, &before, &output, not_asked()).await
        };

        let changed = after(Some("2026.12.18")).await.unwrap();
        assert_eq!(changed.local_version.as_deref(), Some("2026.12.21"));
        let remark = changed.error.unwrap();
        assert!(remark.starts_with("版本已经换成 2026.12.21，但升级命令失败（退出码 1）"), "{remark}");
        assert!(remark.contains("could not enter maintenance"), "{remark}");
        for version in [Some("2026.12.21"), None] {
            assert!(after(version).await.unwrap_err().starts_with("升级命令失败（退出码 1）"), "{version:?}");
        }
    }

    /// OpenClaw 的文件没装全时，问版本照样答得出来，别的命令一条都跑不了。要标成坏的，升级时才会重装。
    #[tokio::test]
    async fn an_openclaw_that_can_only_tell_its_version_is_broken() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = install_broken_npm_cli(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        #[cfg(windows)]
        let script = "@rem node_modules\\openclaw\\\r\n@echo OpenClaw 2026.12.18\r\n";
        #[cfg(unix)]
        let script = "#!/bin/sh\necho OpenClaw 2026.12.18\n";
        write_script(&copy, script);
        let probe = |broken| CliProbe { version: Some("2026.12.18".into()), broken };
        assert_eq!(probe_cli("openclaw", &copy).await, probe(true));

        let dist = tmp.path().join(if cfg!(windows) { "node_modules" } else { "lib/node_modules" }).join("openclaw/dist");
        std::fs::create_dir(&dist).unwrap();
        std::fs::write(dist.join("entry-status.mjs"), "").unwrap();
        assert_eq!(probe_cli("openclaw", &copy).await, probe(true), "名字像的不算");
        for entry in ["entry.js", "entry.mjs"].map(|name| dist.join(name)) {
            std::fs::write(&entry, "").unwrap();
            assert_eq!(probe_cli("openclaw", &copy).await, probe(false), "{}", entry.display());
            std::fs::remove_file(&entry).unwrap();
        }
        // 认不出是怎么装的，就看不到它的文件，不能说它坏了。
        let unknown = install_cli(tempfile::tempdir().unwrap().keep().as_path(), "openclaw", "2026.12.18");
        assert_eq!(probe_cli("openclaw", &unknown).await, probe(false));
        std::fs::remove_dir_all(unknown.parent().unwrap()).unwrap();
    }

    /// npm 和 pnpm 的启动文件都要靠 node 才能跑；从桌面启动时常常看不到它，而终端里是好的。
    #[tokio::test]
    async fn a_copy_that_only_lacks_node_is_not_called_broken() {
        let tmp = tempfile::tempdir().unwrap();
        let launcher = install_broken_npm_cli(tmp.path(), "claude", "@anthropic-ai/claude-code", "2.1.232");
        #[cfg(windows)]
        let scripts = ["\"node\"", "node"].map(|node| {
            format!("@set PATH=\r\n@{node} \"%~dp0\\node_modules\\@anthropic-ai\\claude-code\\cli.js\" %*\r\n")
        });
        #[cfg(unix)]
        let scripts = ["#!/bin/sh\nPATH=/nowhere\nexec node cli.js\n".to_string()];
        for script in scripts {
            write_script(&launcher, &script);
            let probe = probe_cli("claude", &launcher).await;
            assert_eq!(probe, CliProbe { version: Some("2.1.232".into()), broken: false }, "{script}");
        }
    }

    /// Homebrew 装的 CodeBuddy，在慢的 Mac 上来不及回答，页面就没有版本号，也查不了更新（2026-12-26 在云端碰到）。
    #[tokio::test]
    async fn a_homebrew_copy_that_does_not_answer_shows_the_version_of_its_folder() {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::create_dir(tmp.path().join("bin")).unwrap();
        std::fs::write(tmp.path().join("bin/brew"), "").unwrap();
        for (app_id, folder, version) in [
            ("codebuddy", "Cellar/codebuddy-code/2.192.0_1", Some("2.192.0")),
            ("agy", "Caskroom/antigravity-cli/1.5.31,6688508300099584", Some("1.5.31")),
            // 启动文件是 Volta 的，文件夹名说的是 Volta 自己的版本。
            ("codebuddy", "Cellar/volta/2.0.2", None),
        ] {
            let folder = tmp.path().join(folder);
            std::fs::create_dir_all(&folder).unwrap();
            let copy = failing_cli(&folder, app_id);
            assert_eq!(probe_cli(app_id, &copy).await.version.as_deref(), version, "{}", folder.display());
        }
    }

    /// OpenClaw 自己升级时不动 npm 包，新版本放在它自己的文件夹里。看不到 node、问不了它时，
    /// 也要读出真正在用的版本，否则升级成功了还会说「版本没有变」。
    #[tokio::test]
    async fn openclaw_without_node_shows_the_release_it_switched_to() {
        let tmp = tempfile::tempdir().unwrap();
        let copy = install_broken_npm_cli(tmp.path(), "openclaw", "openclaw", "2026.12.18");
        #[cfg(windows)]
        let script = "@set PATH=\r\n@\"node\" \"%~dp0\\node_modules\\openclaw\\openclaw.mjs\" %*\r\n";
        #[cfg(unix)]
        let script = "#!/bin/sh\nPATH=/nowhere\nexec node openclaw.mjs\n";
        write_script(&copy, script);
        let shown = |version: &str| CliProbe { version: Some(version.into()), broken: false };
        assert_eq!(probe_cli("openclaw", &copy).await, shown("2026.12.18"));

        // 照它真实的摆法：包里的标记指向新的启动文件，旁边的 openclaw 是正在用的那一版。
        let own = tmp.path().join("git-install");
        std::fs::create_dir_all(own.join("openclaw")).unwrap();
        let release = |name: &str| {
            std::fs::write(own.join("openclaw/package.json"), format!(r#"{{"name":"{name}","version":"2026.12.21"}}"#)).unwrap();
        };
        let launcher = own.join("openclaw-launcher.mjs");
        std::fs::write(&launcher, "").unwrap();
        let modules = tmp.path().join(if cfg!(windows) { "node_modules" } else { "lib/node_modules" });
        std::fs::write(modules.join("openclaw/.openclaw-launcher"), format!("{}\n", launcher.display())).unwrap();
        release("something-else");
        assert_eq!(probe_cli("openclaw", &copy).await, shown("2026.12.18"), "那里放的不是 OpenClaw");
        release("openclaw");
        assert_eq!(probe_cli("openclaw", &copy).await, shown("2026.12.21"));

        // 它自己的那一份被删掉后，用的又是包里这一版。
        std::fs::remove_file(&launcher).unwrap();
        assert_eq!(probe_cli("openclaw", &copy).await, shown("2026.12.18"));
    }

    #[test]
    fn a_slow_start_is_not_a_broken_one() {
        let failed = |kind: ErrorKind| read_version(Err(kind.into()));
        assert_eq!(failed(ErrorKind::TimedOut), (None, false));
        assert_eq!(failed(ErrorKind::ExecutableFileBusy), (None, false), "别的程序正在替换它");
        assert_eq!(failed(ErrorKind::PermissionDenied), (None, true));
    }

    /// 没有安装清单可看时就是不知道，不能拿报错里的数字顶上。用清单里没有的客户端，所以不会联网。
    #[tokio::test]
    async fn an_update_check_never_takes_a_number_from_an_error() {
        let tmp = tempfile::tempdir().unwrap();
        let healthy = install_cli(tmp.path(), "healthy", "1.2.3").to_string_lossy().into_owned();
        let broken = failing_cli(tmp.path(), "broken").to_string_lossy().into_owned();
        let mut app = detect_one(find_app("claude").unwrap(), &[]).await;
        app.id = "not-in-the-catalog".into();
        app.installed = true;
        app.installations = vec![healthy.clone(), broken.clone()];
        for (selected, version, broken) in [(healthy, Some("1.2.3"), false), (broken, None, true)] {
            let paths = std::collections::HashMap::from([(app.id.clone(), selected)]);
            let items = crate::app_manager_updates::check_updates(std::slice::from_ref(&app), Some(&paths)).await;
            assert_eq!((items[0].local_version.as_deref(), items[0].broken), (version, broken));
            assert!(items[0].error.is_some() && !items[0].update_available, "没查到最新版本，不能算已是最新");
        }
    }

    /// 本机真装了 Codex 桌面版时，这条同时验证两种都装的情形；没装时只验证命令行版。
    #[tokio::test]
    async fn the_command_line_copy_comes_before_the_desktop_app() {
        let tmp = tempfile::tempdir().unwrap();
        let launcher = install_cli(tmp.path(), "codex", "0.98.0");
        let app = detect_one(find_app("codex").unwrap(), &[tmp.path().to_path_buf()]).await;
        assert_eq!(app.path.as_deref(), Some(&*launcher.to_string_lossy()));
        assert_eq!(app.version.as_deref(), Some("0.98.0"));
        let desktop: Vec<&String> = app.desktop_copies.iter().map(|copy| &copy.path).collect();
        assert_eq!(app.installations[1..].iter().collect::<Vec<_>>(), desktop);
    }

    #[tokio::test]
    async fn a_desktop_copy_can_be_opened_but_not_updated_or_removed() {
        let tmp = tempfile::tempdir().unwrap();
        install_cli(tmp.path(), "claude", "2.1.44");
        let mut app = detect_one(find_app("claude").unwrap(), &[tmp.path().to_path_buf()]).await;
        let desktop = tmp.path().join("desktop").to_string_lossy().into_owned();
        app.installations.push(desktop.clone());
        app.desktop_copies.push(DesktopCopy { path: desktop.clone(), version: Some("1.2.3".into()) });
        assert!(select_installation(&app, Some(&desktop)).unwrap_err().contains("桌面版"));
        assert!(select_installation(&app, None).is_ok());
        app.installations.remove(0);
        assert!(!app.has_command_line(), "只剩桌面版时，命令行版就是没装");
    }

    /// 「应用」页在这台机器上会显示什么，包括点过「检查更新」之后的。核对真实安装时用，会联网：
    /// `cargo test --lib what_this_machine_shows -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "结果取决于本机装了什么"]
    async fn what_this_machine_shows() {
        for app in detect_all().await {
            println!("{} | {} | {}", app.name, app.version.as_deref().unwrap_or("-"), if app.installed { "已安装" } else { "未安装" });
            for path in &app.installations {
                if let Some(copy) = app.desktop_copies.iter().find(|copy| &copy.path == path) {
                    println!("    桌面版 {path} | {}", copy.version.as_deref().unwrap_or("-"));
                } else {
                    let selected = std::collections::HashMap::from([(app.id.clone(), path.clone())]);
                    let checked = crate::app_manager_updates::check_updates(std::slice::from_ref(&app), Some(&selected)).await;
                    let Some(item) = checked.first() else {
                        println!("    {path} | 由桌面版管理");
                        continue;
                    };
                    println!(
                        "    {path} | {} | {}{}",
                        item.local_version.as_deref().unwrap_or("-"),
                        match (&item.error, &item.latest_version) {
                            (None, Some(latest)) if item.update_available => format!("可升级到 {latest}"),
                            (error, _) => error.clone().unwrap_or_else(|| "已是最新".into()),
                        },
                        if item.broken { " | 运行时报错" } else { "" },
                    );
                }
            }
            println!("    {}", app.window_command.as_deref().unwrap_or("-"));
        }
    }

    #[tokio::test]
    async fn open_window_rejects_unknown_apps() {
        let error = open_managed_app_window("definitely-not-an-app".to_string(), None).await.unwrap_err();
        assert!(error.contains("未知应用"));
    }

    #[test]
    fn app_kind_serializes_lowercase() {
        assert_eq!(serde_json::to_string(&AppKind::Cli).unwrap(), "\"cli\"");
        assert_eq!(serde_json::to_string(&AppKind::Desktop).unwrap(), "\"desktop\"");
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn cmd_install_command_keeps_embedded_quotes() {
        // MCODE 的 npm 命令带内嵌引号；args 会把它转义成 cmd 不认的 \", 必须 raw_arg。
        let method = MethodDef {
            id: "probe",
            label: "probe",
            command: r#"echo --allow-scripts="a,b""#,
            recommended: false,
            shell: Shell::Cmd,
            platforms: &[crate::app_manager_catalog::Platform::Windows],
        };
        let mut command = install_command(&method);
        let output = run_with_timeout(&mut command, Duration::from_secs(10)).await.unwrap();
        let text = String::from_utf8_lossy(&output.stdout);
        assert!(text.contains(r#"--allow-scripts="a,b""#), "{text}");
    }

    /// 官方脚本装完以后，有的还会在命令行里提问。我们在后台运行，没有人能回答：要跳过，或者替用户选默认的，
    /// 不能装好了还说失败。假脚本的最后一步照真的写（2026-12-26 看过这两个脚本，也在云端 Windows 上装过）。
    #[cfg(windows)]
    #[tokio::test]
    async fn an_installer_that_asks_at_the_end_still_finishes() {
        for (app_id, script) in [
            ("openclaw", "param([switch]$NoOnboard) if (-not $NoOnboard) { throw 'onboard needs a terminal' }; 'all done'"),
            ("pi", "$ErrorActionPreference = 'Stop'; $answer = Read-Host 'Add it to your PATH now? [Y/n]'; if ($answer) { throw $answer }; 'all done'"),
        ] {
            let method = find_method(find_app(app_id).unwrap(), "powershell").unwrap();
            // `irm` 是 Invoke-RestMethod 的别名，有同名的函数时会先用函数。
            let command = format!("function Invoke-RestMethod {{ '{}' }}; {}", script.replace('\'', "''"), method.command);
            let method = MethodDef { command: Box::leak(command.into_boxed_str()), ..*method };
            let output = run_with_timeout(&mut install_command(&method), Duration::from_secs(60)).await.unwrap();
            let said = output_text(&output);
            assert!(output.status.success() && said.contains("all done"), "{app_id}: {said}");
        }
    }
}
