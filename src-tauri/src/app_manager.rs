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
use crate::model::CategoryType;
use crate::proc::hidden;
use tokio::process::Command;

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
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Shell {
    Cmd,
    PowerShell,
}

#[derive(Clone, Copy)]
struct MethodDef {
    id: &'static str,
    label: &'static str,
    command: &'static str,
    recommended: bool,
    shell: Shell,
}

impl MethodDef {
    /// 只运行在 Windows 上的渠道（powershell / cmd / winget / scoop）；其他平台不展示。
    fn windows_only(&self) -> bool {
        matches!(
            self.id,
            "powershell" | "cmd" | "winget" | "winget-prerelease" | "scoop" | "chocolatey"
        )
    }
}

const fn cmd_m(id: &'static str, label: &'static str, command: &'static str, recommended: bool) -> MethodDef {
    MethodDef { id, label, command, recommended, shell: Shell::Cmd }
}

const fn ps_m(id: &'static str, label: &'static str, command: &'static str, recommended: bool) -> MethodDef {
    MethodDef { id, label, command, recommended, shell: Shell::PowerShell }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AppKind {
    Cli,
    /// 桌面应用：走卸载注册表 + 常见安装目录探测，没有命令行可执行文件。
    Desktop,
}

struct AppDef {
    id: &'static str,
    name: &'static str,
    category: Option<CategoryType>,
    guide_url: &'static str,
    /// CLI：可执行文件名；Desktop：卸载注册表里的产品名。
    binary: &'static str,
    kind: AppKind,
    methods: &'static [MethodDef],
}

// ---------------------------------------------------------------------------
// 安装渠道表 —— 命令逐字来自 CC Switch 的 src/config/appInstallers.json（Windows 项）。
// 新增渠道只加这里；install_managed_app 只接受表中存在的 (app, method)，不接受任意命令。
// ---------------------------------------------------------------------------

const CLAUDE_DESKTOP_METHODS: &[MethodDef] = &[
    cmd_m("winget", "WinGet", "winget install --id Anthropic.Claude --exact", true),
];

const KIMI_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @moonshot-ai/kimi-code", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @moonshot-ai/kimi-code", false),
    cmd_m("yarn", "Yarn", "yarn global add @moonshot-ai/kimi-code", false),
    cmd_m("bun", "Bun", "bun install -g @moonshot-ai/kimi-code", false),
    ps_m("powershell", "PowerShell", "irm https://code.kimi.com/kimi-code/install.ps1 | iex", false),
];

const CLAUDE_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @anthropic-ai/claude-code@latest --ignore-scripts=false --include=optional --allow-scripts=@anthropic-ai/claude-code", true),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@anthropic-ai/claude-code @anthropic-ai/claude-code@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @anthropic-ai/claude-code", false),
    cmd_m("bun", "Bun", "bun install -g --trust @anthropic-ai/claude-code@latest", false),
    ps_m("powershell", "PowerShell", "irm https://claude.ai/install.ps1 | iex", false),
    cmd_m("cmd", "Command Prompt (CMD)", "curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd", false),
    cmd_m("winget", "WinGet", "winget install --id Anthropic.ClaudeCode --exact", false),
    cmd_m("scoop", "Scoop", "scoop install claude-code", false),
];

const CODEX_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @openai/codex@latest", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @openai/codex@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @openai/codex", false),
    cmd_m("bun", "Bun", "bun install -g @openai/codex@latest", false),
    ps_m("powershell", "PowerShell", "irm https://chatgpt.com/codex/install.ps1 | iex", false),
    cmd_m("winget", "WinGet", "winget install --id OpenAI.Codex --exact", false),
    cmd_m("scoop", "Scoop", "scoop install codex", false),
];

const GEMINI_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @google/gemini-cli@latest", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @google/gemini-cli@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @google/gemini-cli", false),
    cmd_m("bun", "Bun", "bun install -g @google/gemini-cli@latest", false),
    cmd_m("npx", "npx", "npx @google/gemini-cli", false),
];

const GROK_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @xai-official/grok@latest --ignore-scripts=false --include=optional --allow-scripts=@xai-official/grok", true),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@xai-official/grok @xai-official/grok@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @xai-official/grok", false),
    cmd_m("bun", "Bun", "bun install -g --trust @xai-official/grok@latest", false),
    ps_m("powershell", "PowerShell", "irm https://x.ai/cli/install.ps1 | iex", false),
    cmd_m("winget", "WinGet", "winget install --id xAI.GrokBuild --exact", false),
];

const OPENCODE_METHODS: &[MethodDef] = &[
    cmd_m("npm-modern", "npm 11.16+", "npm install -g --ignore-scripts=false --allow-scripts=@opencode/cli @opencode/cli", true),
    cmd_m("npm-legacy", "npm ≤ 11.15", "npm install -g --ignore-scripts=false @opencode/cli", false),
    cmd_m("bun", "Bun", "bun install -g --trust @opencode/cli", false),
    cmd_m("yarn", "Yarn", "yarn global add @opencode/cli", false),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@opencode/cli @opencode/cli", false),
    cmd_m("viteplus", "Vite+", "vp install -g @opencode/cli", false),
    cmd_m("mise", "mise ≥ 2026.10.9", "mise use -g opencode", false),
    cmd_m("winget", "WinGet", "winget install --id Anomaly.OpenCode --exact", false),
    cmd_m("scoop", "Scoop", "scoop install opencode", false),
    cmd_m("chocolatey", "Chocolatey", "choco install opencode", false),
];

const OPENCLAW_METHODS: &[MethodDef] = &[
    cmd_m("npm-modern", "npm 11.16+", "npm install -g openclaw@latest --allow-scripts=openclaw", true),
    cmd_m("npm-legacy", "npm ≤ 11.15", "npm install -g openclaw@latest", false),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=openclaw openclaw@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add openclaw@latest", false),
    ps_m("powershell", "PowerShell", "irm https://openclaw.ai/install.ps1 | iex", false),
];

const HERMES_METHODS: &[MethodDef] = &[
    ps_m("powershell", "PowerShell", "iex (irm https://hermes-agent.nousresearch.com/install.ps1)", true),
];

const PI_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g --ignore-scripts @earendil-works/pi-coding-agent", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @earendil-works/pi-coding-agent", false),
    cmd_m("yarn", "Yarn", "yarn global add @earendil-works/pi-coding-agent", false),
    cmd_m("bun", "Bun", "bun install -g @earendil-works/pi-coding-agent", false),
    ps_m("powershell", "PowerShell", "irm https://pi.dev/install.ps1 | iex", false),
];

const MCODE_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @minimax-ai/code@latest --ignore-scripts=false --include=optional \"--allow-scripts=@minimax-ai/code,better-sqlite3\" --registry=https://registry.npmjs.org/", true),
    ps_m("powershell", "PowerShell", "irm https://filecdn.minimax.chat/public/install.ps1 | iex", false),
];

const DSH_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @deepseek-ai/dsh@latest --engine-strict", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @deepseek-ai/dsh@latest", false),
    cmd_m("bun", "Bun", "bun install -g @deepseek-ai/dsh@latest", false),
    cmd_m("npx-webui", "npx (Web UI)", "npx @deepseek-ai/dsh web", false),
];

const AGY_METHODS: &[MethodDef] = &[
    ps_m("powershell", "PowerShell", "irm https://antigravity.google/cli/install.ps1 | iex", true),
];

const OMP_METHODS: &[MethodDef] = &[
    cmd_m("bun", "Bun", "bun install -g @oh-my-pi/pi-coding-agent@latest", false),
    ps_m("powershell", "PowerShell", "irm https://omp.sh/install.ps1 | iex", true),
];

const COPILOT_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @github/copilot@latest", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @github/copilot@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @github/copilot", false),
    cmd_m("bun", "Bun", "bun install -g @github/copilot@latest", false),
    cmd_m("winget", "WinGet", "winget install --id GitHub.Copilot --exact", false),
    cmd_m("winget-prerelease", "WinGet (Prerelease)", "winget install --id GitHub.Copilot.Prerelease --exact", false),
];

const CODEBUDDY_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @tencent-ai/codebuddy-code", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @tencent-ai/codebuddy-code", false),
    cmd_m("yarn", "Yarn", "yarn global add @tencent-ai/codebuddy-code", false),
    cmd_m("bun", "Bun", "bun install -g @tencent-ai/codebuddy-code", false),
    ps_m("powershell", "PowerShell", "irm https://www.codebuddy.cn/cli/install.ps1 | iex", false),
];

const QODER_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @qoder-ai/qodercli@latest", true),
    cmd_m("pnpm", "pnpm", "pnpm add -g @qoder-ai/qodercli@latest", false),
    cmd_m("yarn", "Yarn", "yarn global add @qoder-ai/qodercli", false),
    cmd_m("bun", "Bun", "bun install -g @qoder-ai/qodercli@latest", false),
    ps_m("powershell", "PowerShell", "irm https://qoder.com/install.ps1 | iex", false),
    cmd_m("cmd", "Command Prompt (CMD)", "curl -fsSL https://qoder.com/install.cmd -o install.cmd && install.cmd", false),
];

/// 19 个应用，顺序与 CC Switch 的默认应用顺序 / 前端 APP_ORDER 一致。
const APPS: &[AppDef] = &[
    AppDef { id: "claude-desktop", name: "Claude Desktop", category: Some(CategoryType::ClaudeDesktop), guide_url: "https://claude.com/download", binary: "Claude", kind: AppKind::Desktop, methods: CLAUDE_DESKTOP_METHODS },
    AppDef { id: "kimi", name: "Kimi Code", category: Some(CategoryType::Kimi), guide_url: "https://www.kimi.com/products/download", binary: "kimi", kind: AppKind::Cli, methods: KIMI_METHODS },
    AppDef { id: "claude", name: "Claude Code", category: Some(CategoryType::ClaudeCli), guide_url: "https://claude.com/product/claude-code", binary: "claude", kind: AppKind::Cli, methods: CLAUDE_METHODS },
    AppDef { id: "codex", name: "Codex", category: Some(CategoryType::Codex), guide_url: "https://github.com/openai/codex/releases/latest", binary: "codex", kind: AppKind::Cli, methods: CODEX_METHODS },
    AppDef { id: "gemini", name: "Gemini CLI", category: None, guide_url: "https://geminicli.com/docs/get-started/installation/", binary: "gemini", kind: AppKind::Cli, methods: GEMINI_METHODS },
    AppDef { id: "grok", name: "Grok Build", category: Some(CategoryType::Grok), guide_url: "https://x.ai/build", binary: "grok", kind: AppKind::Cli, methods: GROK_METHODS },
    AppDef { id: "opencode", name: "OpenCode", category: Some(CategoryType::OpenCode), guide_url: "https://opencode.ai/docs/#cli", binary: "opencode", kind: AppKind::Cli, methods: OPENCODE_METHODS },
    AppDef { id: "openclaw", name: "OpenClaw", category: Some(CategoryType::OpenClaw), guide_url: "https://docs.openclaw.ai/install", binary: "openclaw", kind: AppKind::Cli, methods: OPENCLAW_METHODS },
    AppDef { id: "hermes", name: "Hermes", category: Some(CategoryType::Hermes), guide_url: "https://hermes-agent.nousresearch.com", binary: "hermes", kind: AppKind::Cli, methods: HERMES_METHODS },
    AppDef { id: "pi", name: "Pi", category: Some(CategoryType::Pi), guide_url: "https://pi.dev/", binary: "pi", kind: AppKind::Cli, methods: PI_METHODS },
    AppDef { id: "mcode", name: "MiniMax Code", category: Some(CategoryType::Mcode), guide_url: "https://code.minimax.io/about", binary: "mcode", kind: AppKind::Cli, methods: MCODE_METHODS },
    AppDef { id: "dsh", name: "DeepSeek Harness", category: None, guide_url: "https://www.deepseek.com/en/harness/", binary: "dsh", kind: AppKind::Cli, methods: DSH_METHODS },
    AppDef { id: "agy", name: "Antigravity", category: None, guide_url: "https://antigravity.google/download#antigravity-cli", binary: "agy", kind: AppKind::Cli, methods: AGY_METHODS },
    AppDef { id: "omp", name: "Oh My Pi", category: Some(CategoryType::Omp), guide_url: "https://github.com/can1357/oh-my-pi/releases/latest", binary: "omp", kind: AppKind::Cli, methods: OMP_METHODS },
    AppDef { id: "copilot", name: "GitHub Copilot CLI", category: None, guide_url: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli", binary: "copilot", kind: AppKind::Cli, methods: COPILOT_METHODS },
    AppDef { id: "workbuddy", name: "WorkBuddy", category: None, guide_url: "https://www.workbuddy.cn/", binary: "WorkBuddy", kind: AppKind::Desktop, methods: &[] },
    AppDef { id: "codebuddy", name: "CodeBuddy CLI", category: None, guide_url: "https://www.codebuddy.cn/", binary: "codebuddy", kind: AppKind::Cli, methods: CODEBUDDY_METHODS },
    AppDef { id: "zcode", name: "ZCode", category: None, guide_url: "https://zcode.z.ai/#all-downloads", binary: "ZCode", kind: AppKind::Desktop, methods: &[] },
    AppDef { id: "qoder", name: "Qoder CLI", category: None, guide_url: "https://qoder.com/", binary: "qodercli", kind: AppKind::Cli, methods: QODER_METHODS },
];

fn find_app(id: &str) -> Option<&'static AppDef> {
    APPS.iter().find(|app| app.id == id)
}

fn find_method(app: &AppDef, method_id: &str) -> Option<&'static MethodDef> {
    app.methods.iter().find(|method| method.id == method_id)
}

fn methods_for(app: &AppDef) -> Vec<AppInstallMethod> {
    app.methods
        .iter()
        .filter(|method| cfg!(windows) || !method.windows_only())
        .map(|method| AppInstallMethod {
            id: method.id.to_string(),
            label: method.label.to_string(),
            command: method.command.to_string(),
            recommended: method.recommended,
        })
        .collect()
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
    let method = find_method(def, &method_id).ok_or_else(|| format!("未知安装方式：{method_id}"))?;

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
    // 列表带回来的 path 还是文件就直接用（不再重跑 19 个目录的探测与 `--version`）；
    // 已失效（升级/卸载后）才回退到只定位、不探版本的轻量探测。
    let located = match path {
        Some(path) if Path::new(&path).is_file() => PathBuf::from(path),
        _ => locate_app(def)
            .await
            .ok_or_else(|| format!("未检测到 {}，请先安装或重新检测。", def.name))?,
    };
    app_manager_window::launch_app_window(def.kind, &located).await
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
    }
}

/// 单个应用重新探测（卸载后刷新那一行用，不必重扫 19 个应用）。
pub(crate) async fn detect_app(app_id: &str) -> Option<ManagedApp> {
    let def = find_app(app_id)?;
    Some(detect_one(def, &cli_search_dirs().await).await)
}

/// 只定位、不跑 `--version`：`open_managed_app_window` 的 path 失效时回退用。
async fn locate_app(def: &AppDef) -> Option<PathBuf> {
    match def.kind {
        AppKind::Cli => find_cli_path(def, &cli_search_dirs().await),
        AppKind::Desktop => detect_desktop(def.binary).map(|(path, _)| path),
    }
}

fn find_cli_paths(def: &AppDef, dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for dir in dirs {
        for name in exe_candidates(def.binary) {
            let candidate = dir.join(&name);
            if candidate.is_file() && !out.iter().any(|known| same_path(known, &candidate)) {
                out.push(candidate);
            }
        }
    }
    out
}

fn same_path(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().to_ascii_lowercase() == b.to_string_lossy().to_ascii_lowercase()
}

fn find_cli_path(def: &AppDef, dirs: &[PathBuf]) -> Option<PathBuf> {
    find_cli_paths(def, dirs).into_iter().next()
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

async fn probe_version(program: &Path) -> Option<String> {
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
            ".npm-global/bin",
            ".npm-global",
            ".yarn/bin",
            ".bun/bin",
            ".volta/bin",
            "n/bin",
            ".opencode/bin",
            ".grok/bin",
            ".gemini/bin",
            ".kimi-code/bin",
            ".qoder/bin",
            ".pi/agent/bin",
            ".minimax-code",
            ".minimax-code/bin",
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
        out.push(PathBuf::from(program_data).join("scoop").join("shims"));
    }
    for key in ["NVM_HOME", "NVM_SYMLINK", "NVM_DIR"] {
        if let Some(value) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            let root = PathBuf::from(&value);
            out.push(root.clone());
            push_nvm_versions(&root, &mut out);
            if let Some(parent) = root.parent() {
                push_nvm_versions(parent, &mut out);
            }
        }
    }
    if cfg!(windows) {
        out.push(PathBuf::from(r"C:\Program Files\nodejs"));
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

    out.dedup();
    out
}

fn push_nvm_versions(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else { return };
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
    rest.strip_prefix(' ').is_some_and(|version| {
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
fn detect_desktop(product_name: &str) -> Option<(PathBuf, Option<String>)> {
    let exe_name = format!("{product_name}.exe");
    for entry in uninstall_entries() {
        if !display_name_matches(&entry.display_name, product_name) {
            continue;
        }
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(icon) = entry.display_icon.as_deref().and_then(|icon| exe_from_display_icon(icon, &exe_name)) {
            candidates.push(icon);
        }
        if let Some(location) = entry.install_location.as_deref() {
            candidates.push(Path::new(location.trim().trim_matches('"')).join(&exe_name));
        }
        if let Some(dir) = entry.uninstall_string.as_deref().and_then(uninstaller_dir) {
            candidates.push(dir.join(&exe_name));
        }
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

#[cfg(not(windows))]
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
    fn windows_only_channels_are_hidden_elsewhere() {
        assert!(MethodDef { id: "powershell", label: "", command: "", recommended: false, shell: Shell::PowerShell }.windows_only());
        assert!(MethodDef { id: "winget", label: "", command: "", recommended: false, shell: Shell::Cmd }.windows_only());
        assert!(!MethodDef { id: "npm", label: "", command: "", recommended: false, shell: Shell::Cmd }.windows_only());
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
        };
        let mut command = install_command(&method);
        let output = run_with_timeout(&mut command, Duration::from_secs(10)).await.unwrap();
        let text = String::from_utf8_lossy(&output.stdout);
        assert!(text.contains(r#"--allow-scripts="a,b""#), "{text}");
    }
}
