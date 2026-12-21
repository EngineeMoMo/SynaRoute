//! 「应用」页的卸载计划：平台化手动卸载命令表 + 仅针对已确认归属的自动卸载命令。
//!
//! 自动卸载只处理能验证归属的副本：Homebrew Cellar/Caskroom、Hermes 自带卸载器，
//! 以及 npm / pnpm / bun / yarn / Vite+ 全局包（package.json 与启动器三方一致）。
//! 认不出安装方式时不猜测、不切换包管理器，只返回手动卸载命令。

use serde::Serialize;
use std::path::Path;

use crate::app_manager_catalog::{current_platform, Platform};
use crate::app_manager_plan::{
    bun_global_package, find_manager_in_dir, infer_install_source, is_brew_managed_path,
    manager_executable_near, npm_global_package, pnpm_global_package, vite_global_package,
    yarn_global_package,
};
use crate::app_manager_plan_command::{
    quote_target, render_bun_global_command, render_pnpm_global_command,
    render_vite_global_command, render_yarn_global_command,
};
#[cfg(not(windows))]
use crate::app_manager_plan_command::shell_single_quote;
use crate::app_manager_updates::npm_package_candidates;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUninstallCommand {
    pub method: String,
    pub label: String,
    pub command: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUninstallPlan {
    /// 自动卸载将执行的命令；None = 认不出安装方式，只能手动。
    pub command: Option<String>,
    pub manual: Vec<AppUninstallCommand>,
}

const ALL: &[Platform] = &[Platform::Windows, Platform::Macos, Platform::Linux];
const WIN: &[Platform] = &[Platform::Windows];
const UNIX: &[Platform] = &[Platform::Macos, Platform::Linux];
const MAC: &[Platform] = &[Platform::Macos];

struct ManualDef {
    app: &'static str,
    method: &'static str,
    label: &'static str,
    command: &'static str,
    platforms: &'static [Platform],
}

const fn m(
    app: &'static str,
    method: &'static str,
    label: &'static str,
    command: &'static str,
    platforms: &'static [Platform],
) -> ManualDef {
    ManualDef { app, method, label, command, platforms }
}

/// 逐字来自 CC Switch 的 `toolUninstallCommands.ts`（qodercn 不在本应用清单里，略过）。
const MANUAL: &[ManualDef] = &[
    m("dsh", "npm", "npm", "npm uninstall -g @deepseek-ai/dsh", ALL),
    m("claude", "npm", "npm", "npm uninstall -g @anthropic-ai/claude-code", ALL),
    m("codex", "npm", "npm", "npm uninstall -g @openai/codex", ALL),
    m("gemini", "npm", "npm", "npm uninstall -g @google/gemini-cli", ALL),
    m("grok", "npm", "npm", "npm uninstall -g @xai-official/grok", ALL),
    m("opencode", "npm", "npm (opencode-ai)", "npm uninstall -g opencode-ai", ALL),
    m("opencode", "npm", "npm (@opencode/cli)", "npm uninstall -g @opencode/cli", ALL),
    m("openclaw", "npm", "npm", "npm uninstall -g openclaw", ALL),
    m("pi", "npm", "npm", "npm uninstall -g @earendil-works/pi-coding-agent", ALL),
    m("mcode", "npm", "npm", "npm uninstall -g @minimax-ai/code", ALL),
    m("kimi", "npm", "npm", "npm uninstall -g @moonshot-ai/kimi-code", ALL),
    m("copilot", "npm", "npm", "npm uninstall -g @github/copilot", ALL),
    m("codebuddy", "npm", "npm", "npm uninstall -g @tencent-ai/codebuddy-code", ALL),
    m("qoder", "npm", "npm", "npm uninstall -g @qoder-ai/qodercli", ALL),
    m("claude", "pnpm", "pnpm", "pnpm remove -g @anthropic-ai/claude-code", ALL),
    m("codex", "pnpm", "pnpm", "pnpm remove -g @openai/codex", ALL),
    m("gemini", "pnpm", "pnpm", "pnpm remove -g @google/gemini-cli", ALL),
    m("grok", "pnpm", "pnpm", "pnpm remove -g @xai-official/grok", ALL),
    m("codebuddy", "pnpm", "pnpm", "pnpm remove -g @tencent-ai/codebuddy-code", ALL),
    m("opencode", "pnpm", "pnpm (opencode-ai)", "pnpm remove -g opencode-ai", ALL),
    m("opencode", "pnpm", "pnpm (@opencode/cli)", "pnpm remove -g @opencode/cli", ALL),
    m("openclaw", "pnpm", "pnpm", "pnpm remove -g openclaw", ALL),
    m("pi", "pnpm", "pnpm", "pnpm remove -g @earendil-works/pi-coding-agent", ALL),
    m("kimi", "pnpm", "pnpm", "pnpm remove -g @moonshot-ai/kimi-code", ALL),
    m("dsh", "pnpm", "pnpm", "pnpm remove -g @deepseek-ai/dsh", ALL),
    m("copilot", "pnpm", "pnpm", "pnpm remove -g @github/copilot", ALL),
    m("qoder", "pnpm", "pnpm", "pnpm remove -g @qoder-ai/qodercli", ALL),
    m("claude", "yarn", "Yarn", "yarn global remove @anthropic-ai/claude-code", ALL),
    m("codex", "yarn", "Yarn", "yarn global remove @openai/codex", ALL),
    m("gemini", "yarn", "Yarn", "yarn global remove @google/gemini-cli", ALL),
    m("grok", "yarn", "Yarn", "yarn global remove @xai-official/grok", ALL),
    m("opencode", "yarn", "Yarn", "yarn global remove @opencode/cli", ALL),
    m("openclaw", "yarn", "Yarn", "yarn global remove openclaw", ALL),
    m("pi", "yarn", "Yarn", "yarn global remove @earendil-works/pi-coding-agent", ALL),
    m("kimi", "yarn", "Yarn", "yarn global remove @moonshot-ai/kimi-code", ALL),
    m("copilot", "yarn", "Yarn", "yarn global remove @github/copilot", ALL),
    m("codebuddy", "yarn", "Yarn", "yarn global remove @tencent-ai/codebuddy-code", ALL),
    m("qoder", "yarn", "Yarn", "yarn global remove @qoder-ai/qodercli", ALL),
    m("opencode", "vite", "Vite+", "vp remove -g @opencode/cli", UNIX),
    m("claude", "bun", "bun", "bun remove -g @anthropic-ai/claude-code", ALL),
    m("codex", "bun", "bun", "bun remove -g @openai/codex", ALL),
    m("gemini", "bun", "bun", "bun remove -g @google/gemini-cli", ALL),
    m("grok", "bun", "bun", "bun remove -g @xai-official/grok", ALL),
    m("codebuddy", "bun", "bun", "bun remove -g @tencent-ai/codebuddy-code", ALL),
    m("opencode", "bun", "bun (opencode-ai)", "bun remove -g opencode-ai", UNIX),
    m("opencode", "bun", "bun (@opencode/cli)", "bun remove -g @opencode/cli", ALL),
    m("openclaw", "bun", "bun", "bun remove -g openclaw", ALL),
    m("pi", "bun", "bun", "bun remove -g @earendil-works/pi-coding-agent", ALL),
    m("kimi", "bun", "bun", "bun remove -g @moonshot-ai/kimi-code", ALL),
    m("dsh", "bun", "bun", "bun remove -g @deepseek-ai/dsh", ALL),
    m("copilot", "bun", "bun", "bun remove -g @github/copilot", ALL),
    m("omp", "bun", "bun", "bun remove -g @oh-my-pi/pi-coding-agent", ALL),
    m("qoder", "bun", "bun", "bun remove -g @qoder-ai/qodercli", ALL),
    m("codebuddy", "brew-formula", "Homebrew (formula)", "brew uninstall --formula Tencent-CodeBuddy/tap/codebuddy-code", UNIX),
    m("gemini", "brew-formula", "Homebrew (formula)", "brew uninstall --formula gemini-cli", UNIX),
    m("opencode", "brew-formula", "Homebrew (formula · opencode-v2)", "brew uninstall --formula anomalyco/tap/opencode-v2", UNIX),
    m("opencode", "brew-formula", "Homebrew (formula · anomalyco/tap)", "brew uninstall --formula anomalyco/tap/opencode", UNIX),
    m("opencode", "brew-formula", "Homebrew (formula · opencode)", "brew uninstall --formula opencode", UNIX),
    m("omp", "brew-formula", "Homebrew (formula)", "brew uninstall --formula can1357/tap/omp", UNIX),
    m("qoder", "brew-cask", "Homebrew (cask)", "brew uninstall --cask qoderai/qoder/qodercli", UNIX),
    m("claude", "brew-cask", "Homebrew (cask · claude-code)", "brew uninstall --cask claude-code", UNIX),
    m("claude", "brew-cask", "Homebrew (cask · claude-code@latest)", "brew uninstall --cask claude-code@latest", UNIX),
    m("codex", "brew-cask", "Homebrew (cask)", "brew uninstall --cask codex", UNIX),
    m("agy", "brew-cask", "Homebrew (cask)", "brew uninstall --cask antigravity-cli", MAC),
    m("copilot", "brew-cask", "Homebrew (cask)", "brew uninstall --cask copilot-cli", UNIX),
    m("gemini", "macports", "MacPorts", "sudo port uninstall gemini-cli", MAC),
    m("claude", "winget", "WinGet", "winget uninstall --id Anthropic.ClaudeCode --exact", WIN),
    m("codex", "winget", "WinGet", "winget uninstall --id OpenAI.Codex --exact", WIN),
    m("grok", "winget", "WinGet", "winget uninstall --id xAI.GrokBuild --exact", WIN),
    m("opencode", "winget", "WinGet", "winget uninstall --id Anomaly.OpenCode --exact", WIN),
    m("copilot", "winget", "WinGet", "winget uninstall --id GitHub.Copilot --exact", WIN),
    m("claude", "scoop", "Scoop", "scoop uninstall claude-code", WIN),
    m("codex", "scoop", "Scoop", "scoop uninstall codex", WIN),
    m("opencode", "scoop", "Scoop", "scoop uninstall opencode", WIN),
    m("opencode", "choco", "Chocolatey", "choco uninstall opencode", WIN),
    m("opencode", "mise", "mise", "mise uninstall opencode", ALL),
    m("omp", "mise", "mise", "mise uninstall github:can1357/oh-my-pi", UNIX),
    m("omp", "nix", "Nix", "nix profile remove oh-my-pi", UNIX),
    m("omp", "curl", "curl", "curl -fsSL https://omp.sh/install | sh -s -- --uninstall", UNIX),
    m("omp", "powershell", "PowerShell", "& ([scriptblock]::Create((irm https://omp.sh/install.ps1))) -Uninstall", WIN),
    m("hermes", "hermes", "Hermes", "hermes uninstall --yes", ALL),
];

pub(crate) fn manual_commands(app_id: &str) -> Vec<AppUninstallCommand> {
    manual_commands_for(app_id, current_platform())
}

fn manual_commands_for(app_id: &str, platform: Platform) -> Vec<AppUninstallCommand> {
    MANUAL
        .iter()
        .filter(|entry| entry.app == app_id && entry.platforms.contains(&platform))
        .map(|entry| AppUninstallCommand {
            method: entry.method.to_string(),
            label: entry.label.to_string(),
            command: entry.command.to_string(),
        })
        .collect()
}

pub(crate) fn plan_uninstall(app_id: &str, path: Option<&str>) -> AppUninstallPlan {
    let manual = manual_commands(app_id);
    let command = path.and_then(|path| auto_uninstall_command(app_id, path));
    AppUninstallPlan { command, manual }
}

fn quote_path(path: &Path) -> Option<String> {
    #[cfg(windows)]
    {
        crate::app_manager_plan_command::win_quote_path_for_batch(
            crate::app_manager_plan_command::windows_shell_compatible_path(path).to_str()?,
        )
        .into()
    }
    #[cfg(not(windows))]
    {
        path.to_str().map(shell_single_quote)
    }
}

fn brew_token(directory: &Path, real: &Path) -> Option<String> {
    real.strip_prefix(directory)
        .ok()?
        .components()
        .next()?
        .as_os_str()
        .to_str()
        .map(str::to_string)
}

fn brew_owner_matches(app_id: &str, kind: &str, token: &str) -> bool {
    match (app_id, kind) {
        ("claude", "cask") => matches!(token, "claude-code" | "claude-code@latest"),
        ("codex", "cask") => token == "codex",
        ("qoder", "cask") => token == "qodercli",
        ("gemini", "formula") => token == "gemini-cli",
        ("opencode", "formula") => matches!(token, "opencode" | "opencode-v2"),
        ("agy", "cask") => token == "antigravity-cli",
        ("copilot", "cask") => token == "copilot-cli",
        ("codebuddy", "formula") => token == "codebuddy-code",
        ("omp", "formula") => token == "omp",
        _ => false,
    }
}

fn brew_uninstall_command(app_id: &str, real: &Path) -> Option<String> {
    let directory = real.ancestors().find(|path| {
        path.file_name().is_some_and(|name| {
            name.eq_ignore_ascii_case("Cellar") || name.eq_ignore_ascii_case("Caskroom")
        })
    })?;
    let kind = if directory.file_name()?.eq_ignore_ascii_case("Caskroom") {
        "cask"
    } else {
        "formula"
    };
    let token = brew_token(directory, real)?;
    if !brew_owner_matches(app_id, kind, &token) {
        return None;
    }
    let brew = directory.parent()?.join("bin").join("brew");
    if !brew.is_file() {
        return None;
    }
    Some(format!(
        "{} uninstall --{} {}",
        quote_path(&brew)?,
        kind,
        quote_target(&token),
    ))
}

fn render_npm_uninstall(npm: &Path, prefix: &Path, package: &str) -> Option<String> {
    #[cfg(windows)]
    {
        use crate::app_manager_plan_command::{
            win_quote_path_for_batch, windows_shell_compatible_path,
        };
        let npm_q = win_quote_path_for_batch(windows_shell_compatible_path(npm).to_str()?);
        let prefix_q =
            win_quote_path_for_batch(windows_shell_compatible_path(prefix).to_str()?);
        Some(format!(
            "{npm_q} uninstall -g --prefix {prefix_q} {package}"
        ))
    }
    #[cfg(not(windows))]
    {
        let npm_dir = npm.parent()?.to_str()?;
        Some(format!(
            "PATH={}:\"$PATH\" {} uninstall -g --prefix {} {package}",
            shell_single_quote(npm_dir),
            shell_single_quote(npm.to_str()?),
            shell_single_quote(prefix.to_str()?),
        ))
    }
}

fn node_package_uninstall_command(app_id: &str, launcher: &Path, real: &Path) -> Option<String> {
    if let Some((pnpm_home, package, _)) = pnpm_global_package(app_id, launcher, real) {
        let pnpm = manager_executable_near(launcher, "pnpm")
            .or_else(|| find_manager_in_dir(&pnpm_home, "pnpm"))?;
        let args = format!("remove -g {}", quote_target(package));
        return render_pnpm_global_command(&pnpm_home, launcher.parent()?, &pnpm, &args);
    }
    if let Some((bun_root, package, _)) = bun_global_package(app_id, launcher, real) {
        let bun = manager_executable_near(launcher, "bun")?;
        let args = format!("remove -g {}", quote_target(package));
        return render_bun_global_command(&bun_root, &bun, &args);
    }
    if let Some((yarn_global_dir, package, _)) = yarn_global_package(app_id, launcher, real) {
        let yarn = manager_executable_near(launcher, "yarn")?;
        let args = format!("global remove {}", quote_target(package));
        return render_yarn_global_command(&yarn_global_dir, launcher, &yarn, &args);
    }
    if let Some((vp_bin_dir, _, package, _)) = vite_global_package(app_id, launcher, real) {
        let args = format!("remove -g {}", quote_target(package));
        return render_vite_global_command(&vp_bin_dir, &args);
    }
    // 来源徽章或同目录的包管理器都不算归属证明；pnpm/bun 等未验证时不能回退到 npm。
    if !matches!(
        infer_install_source(launcher),
        "system" | "npm" | "nvm" | "fnm" | "homebrew" | "mise"
    ) {
        return None;
    }
    let (prefix, manifest) = npm_global_package(app_id, launcher, real)?;
    let name = manifest.get("name")?.as_str()?;
    let package = npm_package_candidates(app_id)
        .into_iter()
        .find(|candidate| *candidate == name)?;
    let npm = manager_executable_near(launcher, "npm")?;
    render_npm_uninstall(&npm, &prefix, package)
}

fn auto_uninstall_command(app_id: &str, path: &str) -> Option<String> {
    let launcher = Path::new(path);
    if !launcher.is_absolute() {
        return None;
    }
    let real = std::fs::canonicalize(launcher).unwrap_or_else(|_| launcher.to_path_buf());
    if let Some(command) = brew_uninstall_command(app_id, &real) {
        return Some(command);
    }
    if is_brew_managed_path(&real) {
        return None;
    }
    if app_id == "hermes" {
        return Some(format!("{} uninstall --yes", quote_path(launcher)?));
    }
    node_package_uninstall_command(app_id, launcher, &real)
}

/// 用 `symlink_metadata` 判断路径是否仍存在（dangling symlink 也算存在）。
pub(crate) fn path_exists(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manual_commands_match_cc_switch_table_per_platform() {
        let kimi = manual_commands_for("kimi", Platform::Windows);
        let methods: Vec<&str> = kimi.iter().map(|item| item.method.as_str()).collect();
        assert_eq!(methods, vec!["npm", "pnpm", "yarn", "bun"]);
        let claude_win = manual_commands_for("claude", Platform::Windows);
        assert!(claude_win
            .iter()
            .any(|item| item.command == "winget uninstall --id Anthropic.ClaudeCode --exact"));
        assert!(!claude_win.iter().any(|item| item.method == "homebrew"));
        let claude_mac = manual_commands_for("claude", Platform::Macos);
        assert!(claude_mac.iter().any(|item| item.method == "brew-cask"));
        assert!(!claude_mac.iter().any(|item| item.method == "winget"));
        let opencode = manual_commands_for("opencode", Platform::Linux);
        assert!(opencode
            .iter()
            .any(|item| item.command == "npm uninstall -g @opencode/cli"));
        assert!(opencode
            .iter()
            .any(|item| item.command == "npm uninstall -g opencode-ai"));
        assert!(opencode.iter().any(|item| item.method == "vite"));
        assert!(opencode.iter().any(|item| item.method == "mise"));
        let omp_win = manual_commands_for("omp", Platform::Windows);
        assert_eq!(omp_win.len(), 2);
        assert!(omp_win.iter().any(|item| item.method == "powershell"));
        assert!(manual_commands_for("claude-desktop", Platform::Windows).is_empty());
        for id in [
            "claude", "codex", "gemini", "grok", "opencode", "openclaw", "hermes", "pi", "mcode",
            "kimi", "dsh", "omp", "copilot", "codebuddy", "qoder",
        ] {
            assert!(!manual_commands(id).is_empty(), "{id} 缺少手动卸载命令");
        }
    }

    #[test]
    fn brew_owner_must_match_the_selected_copy() {
        assert!(brew_owner_matches("claude", "cask", "claude-code"));
        assert!(brew_owner_matches("claude", "cask", "claude-code@latest"));
        assert!(brew_owner_matches("opencode", "formula", "opencode-v2"));
        assert!(brew_owner_matches("omp", "formula", "omp"));
        assert!(!brew_owner_matches("claude", "cask", "codex"));
        assert!(!brew_owner_matches("claude", "formula", "claude-code"));
        assert!(!brew_owner_matches("gemini", "formula", "codex"));
        assert!(!brew_owner_matches("workbuddy", "cask", "workbuddy"));
    }

    #[test]
    fn plan_without_recognized_install_returns_manual_only() {
        let plan = plan_uninstall("kimi", Some(r"C:\Users\a\AppData\Local\Programs\Kimi\app.exe"));
        assert!(plan.command.is_none());
        assert!(!plan.manual.is_empty());
        let desktop = plan_uninstall("claude-desktop", Some(r"C:\Program Files\Claude\Claude.exe"));
        assert!(desktop.command.is_none());
        assert!(desktop.manual.is_empty());
    }

    #[test]
    fn hermes_uses_its_own_uninstaller_with_quoted_path() {
        let launcher = if cfg!(windows) {
            r"C:\Users\a\.hermes\bin\hermes.exe"
        } else {
            "/Users/a/.hermes/bin/hermes"
        };
        let plan = plan_uninstall("hermes", Some(launcher));
        let command = plan.command.expect("hermes command");
        assert!(command.contains("uninstall --yes"));
        assert!(command.contains(if cfg!(windows) { "hermes.exe" } else { "hermes" }));
    }

    #[test]
    fn relative_paths_are_not_auto_uninstalled() {
        assert!(plan_uninstall("claude", Some("claude")).command.is_none());
        assert!(plan_uninstall("claude", None).command.is_none());
    }

    #[test]
    fn uninstall_plan_serializes_camel_case() {
        let plan = AppUninstallPlan {
            command: Some("npm uninstall -g ok".to_string()),
            manual: manual_commands("kimi"),
        };
        let json = serde_json::to_string(&plan).unwrap();
        assert!(json.contains("\"command\""));
        assert!(json.contains("\"manual\""));
        assert!(!json.contains("manual_commands"));
    }
}
