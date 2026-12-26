//! 「应用」页清单与安装渠道表：与 CC Switch 的 `src/config/appInstallers.json` 及
//! `src/components/apps/installCommands.ts` 对齐（含 macOS / Linux 的 curl、Homebrew 渠道）。
//!
//! 这里只有静态数据，不执行任何命令；`app_manager` 负责探测与运行。
//! 新增渠道只加这里；`install_managed_app` 只接受表中存在且适用于当前平台的 (app, method)。

use serde::Serialize;

use crate::model::CategoryType;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AppKind {
    Cli,
    /// 桌面应用：怎么认见 `app_manager_desktop.rs`，没有命令行可执行文件。
    Desktop,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Shell {
    Cmd,
    PowerShell,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Platform {
    Windows,
    Macos,
    Linux,
}

const ALL: &[Platform] = &[Platform::Windows, Platform::Macos, Platform::Linux];
const WIN: &[Platform] = &[Platform::Windows];
const UNIX: &[Platform] = &[Platform::Macos, Platform::Linux];
const MAC: &[Platform] = &[Platform::Macos];
const LINUX: &[Platform] = &[Platform::Linux];

#[derive(Clone, Copy)]
pub(crate) struct MethodDef {
    pub id: &'static str,
    pub label: &'static str,
    pub command: &'static str,
    pub recommended: bool,
    pub shell: Shell,
    pub platforms: &'static [Platform],
}

const fn cmd_m(
    id: &'static str,
    label: &'static str,
    command: &'static str,
    recommended: bool,
    platforms: &'static [Platform],
) -> MethodDef {
    MethodDef { id, label, command, recommended, shell: Shell::Cmd, platforms }
}

const fn ps_m(
    id: &'static str,
    label: &'static str,
    command: &'static str,
    recommended: bool,
    platforms: &'static [Platform],
) -> MethodDef {
    MethodDef { id, label, command, recommended, shell: Shell::PowerShell, platforms }
}

pub(crate) struct AppDef {
    pub id: &'static str,
    pub name: &'static str,
    pub category: Option<CategoryType>,
    pub guide_url: &'static str,
    /// CLI：可执行文件名；Desktop：卸载注册表里的产品名。
    pub binary: &'static str,
    pub kind: AppKind,
    pub methods: &'static [MethodDef],
}

const CLAUDE_DESKTOP_METHODS: &[MethodDef] = &[
    cmd_m("homebrew", "Homebrew", "brew install --cask claude", false, MAC),
    cmd_m("winget", "WinGet", "winget install --id Anthropic.Claude --exact", true, WIN),
];

const KIMI_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://code.kimi.com/kimi-code/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://code.kimi.com/kimi-code/install.ps1 | iex", false, WIN),
    cmd_m("npm", "npm", "npm install -g @moonshot-ai/kimi-code", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @moonshot-ai/kimi-code", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @moonshot-ai/kimi-code", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @moonshot-ai/kimi-code", false, ALL),
];

const CLAUDE_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://claude.ai/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install --cask claude-code", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://claude.ai/install.ps1 | iex", false, WIN),
    cmd_m("cmd", "Command Prompt (CMD)", "curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd", false, WIN),
    cmd_m("winget", "WinGet", "winget install --id Anthropic.ClaudeCode --exact", false, WIN),
    cmd_m("scoop", "Scoop", "scoop install claude-code", false, WIN),
    cmd_m("npm", "npm", "npm install -g @anthropic-ai/claude-code@latest --ignore-scripts=false --include=optional --allow-scripts=@anthropic-ai/claude-code", true, ALL),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@anthropic-ai/claude-code @anthropic-ai/claude-code@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @anthropic-ai/claude-code", false, ALL),
    cmd_m("bun", "Bun", "bun install -g --trust @anthropic-ai/claude-code@latest", false, ALL),
];

const CODEX_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://chatgpt.com/codex/install.sh\" -o \"$tmp\" && sh \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install --cask codex", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://chatgpt.com/codex/install.ps1 | iex", false, WIN),
    cmd_m("winget", "WinGet", "winget install --id OpenAI.Codex --exact", false, WIN),
    cmd_m("scoop", "Scoop", "scoop install codex", false, WIN),
    cmd_m("npm", "npm", "npm install -g @openai/codex@latest", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @openai/codex@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @openai/codex", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @openai/codex@latest", false, ALL),
];

// Homebrew 从 2026-12-18 起停用了 gemini-cli，装不上，所以不列。以前这样装的仍能识别和卸载。
const GEMINI_METHODS: &[MethodDef] = &[
    cmd_m("macports", "MacPorts", "sudo port install gemini-cli", false, MAC),
    cmd_m("npm", "npm", "npm install -g @google/gemini-cli@latest", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @google/gemini-cli@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @google/gemini-cli", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @google/gemini-cli@latest", false, ALL),
    cmd_m("npx", "npx", "npx @google/gemini-cli", false, ALL),
];

/// 国内的 npm 镜像把它的 `latest` 标成了只能装在 macOS 上的 0.1.4，所以写成 `>=1`。
/// 官方源的 `latest` 合这个范围，选中的还是它。
const GROK_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://x.ai/cli/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://x.ai/cli/install.ps1 | iex", false, WIN),
    cmd_m("winget", "WinGet", "winget install --id xAI.GrokBuild --exact", false, WIN),
    cmd_m("npm", "npm", "npm install -g \"@xai-official/grok@>=1\" --ignore-scripts=false --include=optional --allow-scripts=@xai-official/grok", true, ALL),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@xai-official/grok \"@xai-official/grok@>=1\"", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add \"@xai-official/grok@>=1\"", false, ALL),
    cmd_m("bun", "Bun", "bun install -g --trust \"@xai-official/grok@>=1\"", false, ALL),
];

const OPENCODE_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://opencode.ai/v2/install\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install anomalyco/tap/opencode-v2", false, UNIX),
    cmd_m("npm-legacy", "npm ≤ 11.15", "npm install -g --ignore-scripts=false @opencode/cli", false, ALL),
    cmd_m("npm-modern", "npm 11.16+", "npm install -g --ignore-scripts=false --allow-scripts=@opencode/cli @opencode/cli", true, ALL),
    cmd_m("bun", "Bun", "bun install -g --trust @opencode/cli", false, ALL),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=@opencode/cli @opencode/cli", false, ALL),
    cmd_m("yarn", "Yarn Classic", "yarn global add @opencode/cli", false, ALL),
    cmd_m("viteplus", "Vite+", "vp install -g @opencode/cli", false, ALL),
    cmd_m("mise", "mise ≥ 2026.10.9", "mise use -g opencode", false, ALL),
    cmd_m("winget", "WinGet", "winget install --id Anomaly.OpenCode --exact", false, WIN),
    cmd_m("scoop", "Scoop", "scoop install opencode", false, WIN),
    cmd_m("chocolatey", "Chocolatey", "choco install opencode", false, WIN),
    cmd_m("paru", "AUR (Arch Linux)", "paru -S opencode-beta", false, LINUX),
    cmd_m("yay", "AUR (yay)", "yay -S opencode-beta", false, LINUX),
];

const OPENCLAW_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://openclaw.ai/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("bun", "Bun", "bun add -g --trust openclaw@latest", false, UNIX),
    // 脚本装完会接着运行 `openclaw onboard`，那一步要在终端里回答问题；我们在后台运行，让它跳过。
    ps_m("powershell", "PowerShell", "& ([scriptblock]::Create((irm https://openclaw.ai/install.ps1))) -NoOnboard", false, WIN),
    cmd_m("npm-legacy", "npm ≤ 11.15", "npm install -g openclaw@latest", false, ALL),
    cmd_m("npm-modern", "npm 11.16+", "npm install -g openclaw@latest --allow-scripts=openclaw", true, ALL),
    cmd_m("pnpm-build", "pnpm", "pnpm add -g --allow-build=openclaw openclaw@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add openclaw@latest", false, ALL),
];

const HERMES_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://hermes-agent.nousresearch.com/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    ps_m("powershell", "PowerShell", "iex (irm https://hermes-agent.nousresearch.com/install.ps1)", true, WIN),
];

const PI_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://pi.dev/install.sh\" -o \"$tmp\" && sh \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    // 脚本装完会问要不要加到 PATH，默认是要。后台没有人能回答，替用户选默认的。
    ps_m("powershell", "PowerShell", "& { function Read-Host { '' }; irm https://pi.dev/install.ps1 | iex }", false, WIN),
    cmd_m("npm", "npm", "npm install -g --ignore-scripts @earendil-works/pi-coding-agent", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @earendil-works/pi-coding-agent", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @earendil-works/pi-coding-agent", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @earendil-works/pi-coding-agent", false, ALL),
];

const MCODE_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://filecdn.minimax.chat/public/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://filecdn.minimax.chat/public/install.ps1 | iex", false, WIN),
    cmd_m("npm", "npm", "npm install -g @minimax-ai/code@latest --ignore-scripts=false --include=optional \"--allow-scripts=@minimax-ai/code,better-sqlite3\" --registry=https://registry.npmjs.org/", true, ALL),
];

const DSH_METHODS: &[MethodDef] = &[
    cmd_m("npm", "npm", "npm install -g @deepseek-ai/dsh@latest --engine-strict", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @deepseek-ai/dsh@latest", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @deepseek-ai/dsh@latest", false, ALL),
    cmd_m("npx-webui", "npx (Web UI)", "npx @deepseek-ai/dsh web", false, ALL),
];

const AGY_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://antigravity.google/cli/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install --cask antigravity-cli", false, MAC),
    ps_m("powershell", "PowerShell", "irm https://antigravity.google/cli/install.ps1 | iex", true, WIN),
];

const OMP_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://omp.sh/install\" -o \"$tmp\" && sh \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install can1357/tap/omp", false, UNIX),
    cmd_m("nix", "Nix", "nix profile add github:can1357/oh-my-pi", false, UNIX),
    cmd_m("mise", "mise", "mise use -g github:can1357/oh-my-pi", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://omp.sh/install.ps1 | iex", true, WIN),
    cmd_m("bun", "Bun", "bun install -g @oh-my-pi/pi-coding-agent@latest", false, ALL),
];

const COPILOT_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://gh.io/copilot-install\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install --cask copilot-cli", false, UNIX),
    cmd_m("winget", "WinGet", "winget install --id GitHub.Copilot --exact", false, WIN),
    cmd_m("winget-prerelease", "WinGet (Prerelease)", "winget install --id GitHub.Copilot.Prerelease --exact", false, WIN),
    cmd_m("npm", "npm", "npm install -g @github/copilot@latest", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @github/copilot@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @github/copilot", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @github/copilot@latest", false, ALL),
];

const CODEBUDDY_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://www.codebuddy.cn/cli/install.sh\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install Tencent-CodeBuddy/tap/codebuddy-code", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://www.codebuddy.cn/cli/install.ps1 | iex", false, WIN),
    cmd_m("npm", "npm", "npm install -g @tencent-ai/codebuddy-code", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @tencent-ai/codebuddy-code", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @tencent-ai/codebuddy-code", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @tencent-ai/codebuddy-code", false, ALL),
];

const QODER_METHODS: &[MethodDef] = &[
    cmd_m("curl", "curl", "sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://qoder.com/install\" -o \"$tmp\" && bash \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'", false, UNIX),
    cmd_m("homebrew", "Homebrew", "brew install --cask qoderai/qoder/qodercli", false, UNIX),
    ps_m("powershell", "PowerShell", "irm https://qoder.com/install.ps1 | iex", false, WIN),
    cmd_m("cmd", "Command Prompt (CMD)", "curl -fsSL https://qoder.com/install.cmd -o install.cmd && install.cmd", false, WIN),
    cmd_m("npm", "npm", "npm install -g @qoder-ai/qodercli@latest", true, ALL),
    cmd_m("pnpm", "pnpm", "pnpm add -g @qoder-ai/qodercli@latest", false, ALL),
    cmd_m("yarn", "Yarn", "yarn global add @qoder-ai/qodercli", false, ALL),
    cmd_m("bun", "Bun", "bun install -g @qoder-ai/qodercli@latest", false, ALL),
];

/// 19 个应用，顺序与 CC Switch 的默认应用顺序 / 前端 APP_ORDER 一致。
pub(crate) const APPS: &[AppDef] = &[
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

pub(crate) fn find_app(id: &str) -> Option<&'static AppDef> {
    APPS.iter().find(|app| app.id == id)
}

pub(crate) fn find_method(app: &AppDef, method_id: &str) -> Option<&'static MethodDef> {
    app.methods.iter().find(|method| method.id == method_id)
}

pub(crate) fn current_platform() -> Platform {
    #[cfg(target_os = "windows")]
    {
        Platform::Windows
    }
    #[cfg(target_os = "macos")]
    {
        Platform::Macos
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        Platform::Linux
    }
}

fn is_npm_channel(id: &str) -> bool {
    matches!(id, "npm" | "npm-legacy" | "npm-modern")
}

fn is_pnpm_channel(id: &str) -> bool {
    matches!(id, "pnpm" | "pnpm-build")
}

/// 当前平台可用的安装方式，顺序与 CC Switch 的 `getInstallChannels` 一致：
/// 先按静态表的「上游顺序」过滤平台，再把 npm 系、pnpm 系稳定提到前面。
pub(crate) fn visible_methods(app: &AppDef) -> Vec<&'static MethodDef> {
    if cfg!(all(windows, target_arch = "aarch64")) && app.id == "qoder" {
        return Vec::new();
    }
    let platform = current_platform();
    let visible: Vec<&'static MethodDef> = app
        .methods
        .iter()
        .filter(|method| method.platforms.contains(&platform))
        .collect();
    let mut ordered = Vec::with_capacity(visible.len());
    ordered.extend(visible.iter().copied().filter(|method| is_npm_channel(method.id)));
    ordered.extend(visible.iter().copied().filter(|method| is_pnpm_channel(method.id)));
    ordered.extend(
        visible
            .iter()
            .copied()
            .filter(|method| !is_npm_channel(method.id) && !is_pnpm_channel(method.id)),
    );
    ordered
}

/// 返回给前端的安装方式：没有显式推荐项落在当前平台时，把第一项标成推荐。
pub(crate) fn methods_for(app: &AppDef) -> Vec<super::app_manager::AppInstallMethod> {
    let visible = visible_methods(app);
    let has_recommended = visible.iter().any(|method| method.recommended);
    visible
        .into_iter()
        .enumerate()
        .map(|(index, method)| super::app_manager::AppInstallMethod {
            id: method.id.to_string(),
            label: method.label.to_string(),
            command: method.command.to_string(),
            recommended: method.recommended || (!has_recommended && index == 0),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids_for(app_id: &str, platform: Platform) -> Vec<&'static str> {
        let app = find_app(app_id).expect("app");
        let visible: Vec<&'static MethodDef> = app
            .methods
            .iter()
            .filter(|method| method.platforms.contains(&platform))
            .collect();
        let mut ordered: Vec<&'static MethodDef> = Vec::new();
        ordered.extend(visible.iter().copied().filter(|method| is_npm_channel(method.id)));
        ordered.extend(visible.iter().copied().filter(|method| is_pnpm_channel(method.id)));
        ordered.extend(
            visible
                .iter()
                .copied()
                .filter(|method| !is_npm_channel(method.id) && !is_pnpm_channel(method.id)),
        );
        ordered.into_iter().map(|method| method.id).collect()
    }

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
    fn catalog_methods_are_unique_and_platform_scoped() {
        for app in APPS {
            let mut ids: Vec<&str> = app.methods.iter().map(|method| method.id).collect();
            let total = ids.len();
            ids.sort_unstable();
            ids.dedup();
            assert_eq!(ids.len(), total, "{} 有重复的安装方式 id", app.id);
            assert!(app.methods.iter().all(|method| !method.command.trim().is_empty()));
            assert!(app.methods.iter().all(|method| !method.command.contains('\n')));
            assert!(app.methods.iter().all(|method| !method.platforms.is_empty()));
            assert!(find_method(app, "definitely-not-a-method").is_none());
        }
        assert!(find_app("definitely-not-an-app").is_none());
        assert!(find_method(find_app("claude").unwrap(), "npm").is_some());
    }

    #[test]
    fn windows_channels_match_cc_switch_order() {
        assert_eq!(
            ids_for("claude", Platform::Windows),
            vec!["npm", "pnpm-build", "powershell", "cmd", "winget", "scoop", "yarn", "bun"]
        );
        assert_eq!(
            ids_for("codex", Platform::Windows),
            vec!["npm", "pnpm", "powershell", "winget", "scoop", "yarn", "bun"]
        );
        assert_eq!(
            ids_for("opencode", Platform::Windows),
            vec!["npm-legacy", "npm-modern", "pnpm-build", "bun", "yarn", "viteplus", "mise", "winget", "scoop", "chocolatey"]
        );
        assert_eq!(ids_for("omp", Platform::Windows), vec!["powershell", "bun"]);
        assert_eq!(ids_for("hermes", Platform::Windows), vec!["powershell"]);
        assert_eq!(
            ids_for("qoder", Platform::Windows),
            vec!["npm", "pnpm", "powershell", "cmd", "yarn", "bun"]
        );
    }

    /// `>` 要在引号里，不然命令行会把它当成「写进文件」。
    #[test]
    fn grok_is_never_installed_by_its_latest_tag() {
        let commands: Vec<&str> =
            GROK_METHODS.iter().map(|method| method.command).filter(|command| command.contains("@xai-official/grok")).collect();
        assert_eq!(commands.len(), 4);
        for command in commands {
            assert!(command.contains(" \"@xai-official/grok@>=1\"") && !command.contains("latest"), "{command}");
        }
    }

    #[test]
    fn unix_channels_include_curl_and_homebrew() {
        for platform in [Platform::Macos, Platform::Linux] {
            let claude = ids_for("claude", platform);
            assert_eq!(claude[0], "npm");
            assert!(claude.contains(&"curl"));
            assert!(claude.contains(&"homebrew"));
            assert!(!claude.contains(&"powershell"));
            assert!(!claude.contains(&"winget"));
            assert!(ids_for("omp", platform).contains(&"curl"));
            assert!(ids_for("omp", platform).contains(&"homebrew"));
            assert!(ids_for("hermes", platform).contains(&"curl"));
            assert_eq!(ids_for("gemini", platform)[0], "npm");
            assert!(!ids_for("gemini", platform).contains(&"homebrew"), "Homebrew 已停用 gemini-cli");
        }
        assert!(ids_for("claude-desktop", Platform::Macos).contains(&"homebrew"));
        assert!(ids_for("claude-desktop", Platform::Linux).is_empty());
        assert!(ids_for("gemini", Platform::Macos).contains(&"macports"));
        assert!(!ids_for("gemini", Platform::Linux).contains(&"macports"));
        assert!(ids_for("opencode", Platform::Linux).contains(&"paru"));
        assert!(ids_for("opencode", Platform::Macos).contains(&"curl"));
        assert!(ids_for("opencode", Platform::Macos).contains(&"homebrew"));
    }

    #[test]
    fn visible_methods_are_filtered_to_current_platform_with_one_recommended() {
        for app in APPS {
            let methods = methods_for(app);
            let platform = current_platform();
            for method in &methods {
                let def = find_method(app, &method.id).expect("method def");
                assert!(def.platforms.contains(&platform), "{}.{} 不应出现在当前平台", app.id, method.id);
            }
            if !methods.is_empty() {
                assert_eq!(
                    methods.iter().filter(|method| method.recommended).count(),
                    1,
                    "{} 应恰好有一个推荐方式",
                    app.id
                );
            }
        }
    }
}
