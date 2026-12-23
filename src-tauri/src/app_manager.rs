//! 「应用」页后端：19 个客户端的状态探测与安装。
//!
//! 应用清单、品牌图标、安装方式与 CC Switch「应用」页保持一致（前端见 `src/lib/apps.ts` /
//! `src/components/AppIcon.tsx`）。这里只查本机、只运行静态表里写死的命令；联网的更新检查与升级/卸载在 app_manager_lifecycle.rs。
//!
//! 探测：PATH → npm prefix → nvm → 包管理器 / 官方 installer 的常见目录；
//! 版本：`<exe> --version` 输出里第一个 x.y[.z]。所有子进程都走 `proc::hidden`
//!（Windows 不弹控制台窗口），安装 10 分钟超时会连同进程树一起杀掉。

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Output, Stdio};
use std::time::Duration;

use crate::app_manager_window;
use crate::app_manager_catalog::{
    find_app, find_method, methods_for, visible_methods, AppDef, MethodDef, Shell, APPS,
};
use crate::model::CategoryType;
use crate::proc::hidden;
use tokio::process::Command;

pub use crate::app_manager_catalog::AppKind;

#[cfg(windows)]
#[path = "app_manager_opencode.rs"]
mod opencode;

const VERSION_TIMEOUT: Duration = Duration::from_secs(5);
const INSTALL_TIMEOUT: Duration = Duration::from_secs(600);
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
    pub path: Option<String>,
    pub guide_url: String,
    pub methods: Vec<AppInstallMethod>,
    /// 已安装时可直接复制的「窗口打开命令」；未安装为 None。
    pub window_command: Option<String>,
    /// 探测到的全部可执行文件路径（第一条即 `path`）；多于一条 = 多副本安装。
    pub installations: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub desktop_managed_paths: Vec<String>,
}

impl ManagedApp {
    pub(crate) fn desktop_managed(&self, path: &str) -> bool {
        self.desktop_managed_paths.iter().any(|known| same_path_text(known, path))
    }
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
    let output = run_with_timeout(&mut command, INSTALL_TIMEOUT)
        .await
        .map_err(|error| format!("无法运行安装命令：{error}"))?;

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
    Ok(detect_one(def, &cli_search_dirs().await).await)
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
    app_manager_window::launch_app_window(def.kind, &located).await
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
    Ok(app_manager_window::window_command(def.kind, &located))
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
    let dirs = cli_search_dirs().await;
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
    let detected = match def.kind {
        AppKind::Cli => detect_cli(def, dirs).await,
        AppKind::Desktop => detect_desktop(def.binary)
            .map(|(path, version)| (path.clone(), version, vec![path.to_string_lossy().into_owned()])),
    };
    let (installed, version, path, installations) = match detected {
        Some((path, version, all)) => (true, version, Some(path.to_string_lossy().into_owned()), all),
        None => (false, None, None, Vec::new()),
    };
    let window_command = path
        .as_deref()
        .and_then(|path| app_manager_window::window_command(def.kind, Path::new(path)));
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
        installed,
        version,
        path,
        guide_url: def.guide_url.to_string(),
        methods: methods_for(def),
        window_command,
        installations,
        desktop_managed_paths,
    }
}

/// 单个应用重新探测（卸载后刷新那一行用，不必重扫 19 个应用）。
pub(crate) async fn detect_app(app_id: &str) -> Option<ManagedApp> {
    let def = find_app(app_id)?;
    Some(detect_one(def, &cli_search_dirs().await).await)
}

/// 只定位、不跑 `--version`。传入的 path 必须是当前探测到的副本，否则视为已失效。
async fn locate_selected_app(def: &AppDef, requested: Option<&str>) -> Option<PathBuf> {
    let paths: Vec<PathBuf> = match def.kind {
        AppKind::Cli => find_cli_paths(def, &cli_search_dirs().await),
        AppKind::Desktop => detect_desktop(def.binary).into_iter().map(|(path, _)| path).collect(),
    };
    match requested {
        Some(requested) => paths
            .into_iter()
            .find(|path| same_path_text(&path.to_string_lossy(), requested)),
        None => paths.into_iter().next(),
    }
}

fn find_cli_paths(def: &AppDef, dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for dir in dirs {
        for name in exe_candidates(def.binary) {
            let candidate = dir.join(&name);
            if !candidate.is_file() {
                continue;
            }
            let resolved = resolve_nvm_windows_proxy(def.binary, &candidate, dirs)
                .unwrap_or(candidate);
            if !out.iter().any(|known| same_path(known, &resolved)) {
                out.push(resolved);
            }
        }
    }
    #[cfg(windows)]
    if def.id == "opencode" {
        opencode::include_desktop_cli(&mut out, dirs);
    }
    out
}

fn same_path(a: &Path, b: &Path) -> bool {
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
    let selected = app.installations.iter().find(|path| same_path_text(path, requested))
        .ok_or_else(|| format!("所选 {} 安装副本已失效，请重新检测。", app.name))?;
    if app.desktop_managed(selected) {
        return Err(format!("该副本由 {} Desktop 管理，请通过桌面版升级或卸载。", app.name));
    }
    Ok(selected.clone())
}

#[cfg(windows)]
fn resolve_nvm_windows_proxy(binary: &str, launcher: &Path, dirs: &[PathBuf]) -> Option<PathBuf> {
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
        .filter_map(|dir| {
            exe_candidates(binary)
                .into_iter()
                .map(|name| dir.join(name))
                .find(|path| path.is_file())
        });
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
fn resolve_nvm_windows_proxy(_binary: &str, _launcher: &Path, _dirs: &[PathBuf]) -> Option<PathBuf> {
    None
}

async fn detect_cli(def: &AppDef, dirs: &[PathBuf]) -> Option<(PathBuf, Option<String>, Vec<String>)> {
    let paths = find_cli_paths(def, dirs);
    let candidate = paths.first()?.clone();
    let version = probe_version(&candidate).await;
    let all = paths.iter().map(|path| path.to_string_lossy().into_owned()).collect();
    Some((candidate, version, all))
}

#[cfg(windows)]
fn exe_candidates(binary: &str) -> Vec<String> {
    vec![
        format!("{binary}.exe"),
        format!("{binary}.cmd"),
        format!("{binary}.bat"),
        binary.to_string(),
    ]
}

#[cfg(not(windows))]
fn exe_candidates(binary: &str) -> Vec<String> {
    vec![binary.to_string()]
}

pub(crate) async fn probe_version(program: &Path) -> Option<String> {
    let mut command = hidden(program);
    command.arg("--version");
    let output = run_with_timeout(&mut command, VERSION_TIMEOUT).await.ok()?;
    parse_version(&output_text(&output))
}

/// 从输出里抓第一个 `x.y[.z]` 版本串（手写扫描，不引正则）。
fn parse_version(text: &str) -> Option<String> {
    for token in text.split(|c: char| c.is_whitespace() || c == 'v' || c == 'V') {
        let t = token.trim().trim_start_matches('v');
        let mut parts = t.split('.');
        let a = parts.next()?;
        let b = parts.next().unwrap_or("");
        if a.is_empty() || b.is_empty() {
            continue;
        }
        if a.chars().all(|c| c.is_ascii_digit()) && b.chars().all(|c| c.is_ascii_digit()) {
            return Some(t.trim_end_matches(|c: char| !c.is_ascii_digit()).to_string());
        }
    }
    None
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
// 候选目录：npm / nvm / pnpm / bun / scoop / 官方 installer 的常见位置
// ---------------------------------------------------------------------------

async fn cli_search_dirs() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();

    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            if !dir.as_os_str().is_empty() && !is_windows_alias_dir(&dir) {
                out.push(dir);
            }
        }
    }

    if let Some(home) = dirs::home_dir() {
        for relative in [
            ".local/bin",
            ".local/share/pnpm",
            ".local/share/mise/shims",
            ".local/share/fnm/aliases/default/bin",
            ".npm-global/bin",
            ".npm-global",
            ".pnpm-global",
            ".yarn/bin",
            ".bun/bin",
            ".volta/bin",
            ".cargo/bin",
            ".nix-profile/bin",
            "n/bin",
            ".opencode/bin",
            ".grok/bin",
            ".gemini/bin",
            ".kimi-code/bin",
            ".qoder/bin",
            ".pi/agent/bin",
            ".minimax-code",
            ".minimax-code/bin",
            ".codex/bin",
            ".claude/local",
            ".hermes/bin",
            "scoop/shims",
            "bin",
        ] {
            out.push(home.join(relative));
        }
    }

    if let Some(appdata) = std::env::var_os("APPDATA") {
        let appdata = PathBuf::from(appdata);
        out.push(appdata.join("npm"));
        push_nvm_versions(&appdata.join("nvm"), &mut out);
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let local = PathBuf::from(local);
        for relative in [
            "pnpm",
            "pnpm/bin",
            "Volta/bin",
            "Yarn/bin",
            "Programs/OpenAI/Codex/bin",
            "Programs/claude",
            "agy/bin",
            "codebuddy/bin",
            "GitHubCopilotCLI",
            "Microsoft/WinGet/Links",
            "dsh/bin",
            "kimi-code/bin",
            "qoder/bin",
            "omp/bin",
        ] {
            out.push(local.join(relative));
        }
    }
    for (key, suffix) in [
        ("PNPM_HOME", ""),
        ("PNPM_HOME", "bin"),
        ("VOLTA_HOME", "bin"),
        ("BUN_INSTALL", "bin"),
        ("GROK_BIN_DIR", ""),
        ("KIMI_INSTALL_DIR", "bin"),
        ("QODER_CONFIG_DIR", "bin"),
        ("OPENCODE_INSTALL_DIR", ""),
        ("XDG_BIN_DIR", ""),
        ("PI_CODING_AGENT_DIR", "bin"),
        ("HOMEBREW_PREFIX", "bin"),
        ("MACPORTS_PREFIX", "bin"),
        ("FNM_DIR", "aliases/default/bin"),
    ] {
        if let Some(value) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            let mut path = PathBuf::from(value);
            if !suffix.is_empty() {
                path = path.join(suffix);
            }
            out.push(path);
        }
    }
    if let Some(value) = std::env::var_os("MCODE_INSTALL_DIR").filter(|value| !value.is_empty()) {
        let root = PathBuf::from(value);
        out.push(if cfg!(windows) { root } else { root.join("bin") });
    }
    for key in ["SCOOP", "SCOOP_GLOBAL"] {
        if let Some(value) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            out.push(PathBuf::from(value).join("shims"));
        }
    }
    if let Some(program_data) = std::env::var_os("ProgramData") {
        out.push(PathBuf::from(&program_data).join("scoop").join("shims"));
        out.push(PathBuf::from(&program_data).join("chocolatey").join("bin"));
    }
    for key in ["NVM_HOME", "NVM_SYMLINK", "NVM_DIR"] {
        if let Some(value) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            let root = PathBuf::from(&value);
            out.push(root.clone());
            out.push(root.join(".shim"));
            out.push(root.join(".nodejs"));
            push_nvm_versions(&root, &mut out);
            if let Some(parent) = root.parent() {
                push_nvm_versions(parent, &mut out);
            }
        }
    }
    if let Some(profiles) = std::env::var_os("NIX_PROFILES") {
        for profile in std::env::split_paths(&profiles) {
            out.push(profile.join("bin"));
        }
    }
    if cfg!(windows) {
        out.push(PathBuf::from(r"C:\Program Files\nodejs"));
    }
    if cfg!(target_os = "macos") {
        for dir in ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] {
            out.push(PathBuf::from(dir));
        }
    }
    if cfg!(target_os = "linux") {
        for dir in ["/usr/local/bin", "/usr/bin", "/opt/local/bin"] {
            out.push(PathBuf::from(dir));
        }
    }

    // npm 自己的 prefix 最权威，但 npm 可能不在 PATH 上，失败不致命。
    let mut npm = hidden(npm_program());
    npm.args(["config", "get", "prefix"]);
    if let Ok(output) = run_with_timeout(&mut npm, VERSION_TIMEOUT).await {
        if output.status.success() {
            let prefix = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !prefix.is_empty() && prefix != "undefined" {
                let base = PathBuf::from(prefix);
                out.push(base.join("bin"));
                out.push(base);
            }
        }
    }

    let mut unique: Vec<PathBuf> = Vec::with_capacity(out.len());
    for dir in out {
        if !unique.iter().any(|known| same_path(known, &dir)) {
            unique.push(dir);
        }
    }
    unique
}

fn push_nvm_versions(root: &Path, out: &mut Vec<PathBuf>) {
    for base in [root.to_path_buf(), root.join("installs")] {
        let Ok(entries) = std::fs::read_dir(&base) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with('v') {
                continue;
            }
            out.push(path.join("node_global"));
            out.push(path.join("bin"));
            out.push(path);
        }
    }
}

fn is_windows_alias_dir(dir: &Path) -> bool {
    let normalized = dir.to_string_lossy().replace('/', "\\").to_ascii_lowercase();
    normalized.ends_with("\\microsoft\\windowsapps")
}

#[cfg(windows)]
fn npm_program() -> &'static str {
    "npm.cmd"
}

#[cfg(not(windows))]
fn npm_program() -> &'static str {
    "npm"
}

// ---------------------------------------------------------------------------
// 桌面应用：Windows 卸载注册表 + 默认安装目录
// ---------------------------------------------------------------------------

#[cfg(windows)]
struct UninstallEntry {
    display_name: String,
    display_version: Option<String>,
    display_icon: Option<String>,
    install_location: Option<String>,
    uninstall_string: Option<String>,
}

#[cfg(windows)]
fn uninstall_entries() -> Vec<UninstallEntry> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    let roots = [
        (HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_LOCAL_MACHINE, r"Software\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_LOCAL_MACHINE, r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
    ];
    let mut entries = Vec::new();
    for (hive, subkey) in roots {
        let Ok(parent) = RegKey::predef(hive).open_subkey(subkey) else {
            continue;
        };
        for key in parent.enum_keys().flatten() {
            let Ok(item) = parent.open_subkey(&key) else {
                continue;
            };
            let value = |name: &str| item.get_value::<String, _>(name).ok();
            let Some(display_name) = value("DisplayName") else {
                continue;
            };
            entries.push(UninstallEntry {
                display_name,
                display_version: value("DisplayVersion"),
                display_icon: value("DisplayIcon"),
                install_location: value("InstallLocation"),
                uninstall_string: value("UninstallString"),
            });
        }
    }
    entries
}

/// 卸载列表里的显示名是不是这个应用：产品名本身，或后面只跟 Desktop / 版本号。
fn display_name_matches(display_name: &str, product_name: &str) -> bool {
    let name = display_name.trim().to_ascii_lowercase();
    let Some(rest) = name.strip_prefix(&product_name.to_ascii_lowercase()) else {
        return false;
    };
    if rest.is_empty() || rest == " desktop" {
        return true;
    }
    rest.strip_prefix(" desktop ").or_else(|| rest.strip_prefix(' ')).is_some_and(|version| {
        let version = version.trim_start();
        version
            .strip_prefix(['v', 'V'])
            .unwrap_or(version)
            .starts_with(|c: char| c.is_ascii_digit())
    })
}

#[cfg(windows)]
fn exe_from_display_icon(raw: &str, exe_name: &str) -> Option<PathBuf> {
    let trimmed = raw.trim().trim_matches('"').trim();
    let path = match trimmed.rsplit_once(',') {
        Some((head, index))
            if !index.is_empty()
                && index
                    .trim()
                    .trim_start_matches('-')
                    .chars()
                    .all(|c| c.is_ascii_digit()) =>
        {
            head.trim().trim_matches('"').trim()
        }
        _ => trimmed,
    };
    let path = PathBuf::from(path);
    path.file_name()
        .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case(exe_name))
        .then_some(path)
}

#[cfg(windows)]
fn uninstaller_dir(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    let exe = match trimmed.strip_prefix('"') {
        Some(rest) => rest.split_once('"')?.0,
        None => trimmed.split_whitespace().next()?,
    };
    Path::new(exe).parent().map(Path::to_path_buf)
}

#[cfg(windows)]
fn entry_candidates(entry: &UninstallEntry, exe_name: &str) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(icon) = entry.display_icon.as_deref().and_then(|raw| exe_from_display_icon(raw, exe_name)) {
        candidates.push(icon);
    }
    if let Some(location) = entry.install_location.as_deref() {
        candidates.push(Path::new(location.trim().trim_matches('"')).join(exe_name));
    }
    if let Some(dir) = entry.uninstall_string.as_deref().and_then(uninstaller_dir) {
        candidates.push(dir.join(exe_name));
    }
    candidates
}

#[cfg(windows)]
fn detect_desktop(product_name: &str) -> Option<(PathBuf, Option<String>)> {
    let exe_name = format!("{product_name}.exe");
    for entry in uninstall_entries() {
        if !display_name_matches(&entry.display_name, product_name) {
            continue;
        }
        let candidates = entry_candidates(&entry, &exe_name);
        if let Some(exe) = candidates.iter().find(|candidate| candidate.is_file()) {
            return Some((exe.clone(), entry.display_version.clone()));
        }
    }
    desktop_default_exes(product_name)
        .into_iter()
        .find(|candidate| candidate.is_file())
        .map(|exe| (exe, None))
}

#[cfg(windows)]
fn desktop_default_exes(product_name: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let exe_name = format!("{product_name}.exe");
    if let Some(local) = dirs::data_local_dir() {
        out.push(local.join("Programs").join(product_name).join(&exe_name));
        out.push(local.join(product_name).join(&exe_name));
        if product_name.eq_ignore_ascii_case("Claude") {
            out.push(local.join("AnthropicClaude").join("claude.exe"));
            out.push(local.join("Programs").join("Claude").join("Claude.exe"));
        }
    }
    for key in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(root) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            out.push(PathBuf::from(root).join(product_name).join(&exe_name));
        }
    }
    out
}

#[cfg(target_os = "macos")]
fn detect_desktop(product_name: &str) -> Option<(PathBuf, Option<String>)> {
    let mut dirs = vec![PathBuf::from("/Applications")];
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join("Applications"));
    }
    let bundle_name = format!("{product_name}.app");
    for dir in dirs {
        let bundle = dir.join(&bundle_name);
        let plist = bundle.join("Contents/Info.plist");
        if plist.is_file() {
            return Some((bundle, macos_plist_version(&plist)));
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn macos_plist_version(plist: &Path) -> Option<String> {
    let text = std::fs::read_to_string(plist).ok()?;
    let key = "<key>CFBundleShortVersionString</key>";
    let rest = &text[text.find(key)? + key.len()..];
    let start = rest.find("<string>")? + "<string>".len();
    let end = rest[start..].find("</string>")?;
    let version = rest[start..start + end].trim();
    (!version.is_empty()).then(|| version.to_string())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn detect_desktop(_product_name: &str) -> Option<(PathBuf, Option<String>)> {
    None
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
    command.kill_on_drop(true);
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
mod tests {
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
        assert_eq!(parse_version("1.5.0\n").as_deref(), Some("1.5.0"));
        assert_eq!(parse_version("claude 2.1.44 (Claude Code)").as_deref(), Some("2.1.44"));
        assert_eq!(parse_version("codex-cli v0.98.0").as_deref(), Some("0.98.0"));
        assert_eq!(parse_version("  0.9\n").as_deref(), Some("0.9"));
        assert_eq!(parse_version("version: 2.10.1-beta.1").as_deref(), Some("2.10.1-beta.1"));
        assert!(parse_version("").is_none());
        assert!(parse_version("'claude' 不是内部或外部命令").is_none());
        assert!(parse_version("command not found").is_none());
    }

    #[test]
    fn display_name_matching_ignores_similar_products() {
        assert!(display_name_matches("OpenCode Desktop v2.6.4", "OpenCode"));
        assert!(!display_name_matches("OpenCode Desktop CLI", "OpenCode"));
        assert!(!display_name_matches("OpenCode DesktopFoo", "OpenCode"));
        for name in ["ZCode", "zcode", " ZCode 4.0.0 ", "ZCode v4.0.0"] {
            assert!(display_name_matches(name, "ZCode"), "{name}");
        }
        assert!(display_name_matches("WorkBuddy 5.12.1", "WorkBuddy"));
        assert!(display_name_matches("Claude Desktop", "Claude"));
        for name in ["WorkBuddy AI", "WorkBuddy AI 5.9.4", "WorkBuddyX", "", "Claude Code"] {
            assert!(!display_name_matches(name, "WorkBuddy"), "{name}");
            assert!(!display_name_matches(name, "Claude"), "{name}");
        }
    }

    #[test]
    fn tail_keeps_the_end_of_long_failures() {
        assert_eq!(tail("abcdef", 3), "def");
        assert_eq!(tail("abc", 10), "abc");
        assert_eq!(tail("你好世界", 2), "世界");
    }

    #[test]
    fn visible_methods_follow_the_current_platform() {
        let claude = find_app("claude").expect("claude");
        let methods = visible_methods(claude);
        assert!(!methods.is_empty());
        assert!(methods.iter().all(|method| method.platforms.contains(&crate::app_manager_catalog::current_platform())));
        assert!(methods.iter().filter(|method| method.recommended).count() <= 1);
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
}
