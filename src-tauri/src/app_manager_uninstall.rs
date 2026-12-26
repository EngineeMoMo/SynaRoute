//! 「应用」页的卸载计划：平台化手动卸载命令表 + 仅针对已确认归属的自动卸载命令。
//!
//! 自动卸载只处理能验证归属的副本：Homebrew Cellar/Caskroom、Hermes 自带卸载器，
//! 以及 npm / pnpm / bun / yarn / Vite+ / Volta 全局包（装它的那一方留下的记录和启动器对得上）。
//! 认不出安装方式时不猜测、不切换包管理器，只返回手动卸载命令。

use serde::Serialize;
use std::path::Path;

use crate::app_manager::{grok, same_path_text, ManagedApp};
use crate::app_manager_catalog::{current_platform, Platform};
use crate::app_manager_plan::{
    bun_global_package, find_manager_in_dir, infer_install_source, is_brew_managed_path,
    manager_executable_near, npm_global_package, pnpm_global_package, verified_volta_manager,
    vite_global_package, volta_record, yarn_global_package,
};
use crate::app_manager_plan_command::{
    quote_target, render_bun_global_command, render_pnpm_global_command,
    render_vite_global_command, render_volta_command, render_yarn_global_command,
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
    /// 自动卸载将执行的命令。没有命令、也没有要删的文件，就是认不出安装方式，只能手动。
    pub command: Option<String>,
    /// 上面的命令不会删、要接着删掉的文件。
    pub leftovers: Vec<String>,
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
    // 原表里没有这一条。它要先运行：后台服务只有它自己卸得掉，软件包删了就没人管了。
    m("openclaw", "openclaw", "OpenClaw", "openclaw uninstall --service --yes --non-interactive", ALL),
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

pub(crate) fn plan_uninstall(app: &ManagedApp, selected: &str) -> AppUninstallPlan {
    // 几处 OpenClaw 共用一个后台服务，它移除时不看是哪一处装的。所以要等到卸最后一处才动，
    // 不然留下的那一处也跟着停了。
    let others = app.installations.len() > 1;
    let keep_service = others || !may_have_service(current_platform(), Path::new(SYSTEMD));
    let mut plan = plan_copy(&app.id, Some(selected), keep_service);
    if app.id == "grok" {
        let others: Vec<&Path> =
            app.installations.iter().filter(|copy| !same_path_text(copy, selected)).map(Path::new).collect();
        let files = grok::leftovers(Path::new(selected), &others, plan.command.is_some(), &grok::home());
        plan.leftovers = files.iter().map(|file| file.to_string_lossy().into_owned()).collect();
    }
    plan
}

/// 有 systemd 在管的 Linux 才有这个文件夹。
const SYSTEMD: &str = "/run/systemd/system";

/// OpenClaw 在 Linux 上只会用 systemd 装后台服务。没有 systemd 的系统（容器、部分 WSL）里不会有服务，
/// 「移除服务」却一定报错，会把后面的卸载也拦住。
fn may_have_service(platform: Platform, systemd: &Path) -> bool {
    platform != Platform::Linux || systemd.is_dir()
}

/// `keep_service`：不去动 OpenClaw 的后台服务，只删软件包。
fn plan_copy(app_id: &str, path: Option<&str>, keep_service: bool) -> AppUninstallPlan {
    let mut manual = manual_commands(app_id);
    if keep_service {
        manual.retain(|item| item.method != "openclaw");
    }
    let command = path.and_then(|path| auto_uninstall_command(app_id, path, keep_service));
    AppUninstallPlan { command, leftovers: Vec::new(), manual }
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

pub(crate) fn brew_owner_matches(app_id: &str, kind: &str, token: &str) -> bool {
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
    // 删掉 cask 以后，Homebrew 会接着清理没有别的软件要用的包。那一步有时会自己锁住自己、报错退出，而程序其实
    // 已经删掉了（2026-12-26 在云端 Mac 上，要清理 `openssl@4` 时三次都这样；换成很小的包就没事）。那些包留给它下次清理。
    let only_this = if kind == "cask" { "HOMEBREW_NO_AUTOREMOVE=1 " } else { "" };
    Some(format!(
        "{only_this}{} uninstall --{} {}",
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
    let (prefix, found) = npm_global_package(app_id, launcher, real)?;
    let name = found.manifest.get("name")?.as_str()?;
    let package = npm_package_candidates(app_id)
        .into_iter()
        .find(|candidate| *candidate == name)?;
    let npm = manager_executable_near(launcher, "npm")?;
    render_npm_uninstall(&npm, &prefix, package)
}

fn auto_uninstall_command(app_id: &str, path: &str, keep_service: bool) -> Option<String> {
    let launcher = Path::new(path);
    if !launcher.is_absolute() {
        return None;
    }
    let real = std::fs::canonicalize(launcher).unwrap_or_else(|_| launcher.to_path_buf());
    // 先看是不是 Volta 装的：Volta 自己由 Homebrew 装时，它写的启动文件也指到 Homebrew 的文件夹里。
    let volta = verified_volta_manager(launcher);
    if volta.is_none() {
        if let Some(command) = brew_uninstall_command(app_id, &real) {
            return Some(command);
        }
        if is_brew_managed_path(&real) {
            return None;
        }
    }
    if app_id == "hermes" {
        return Some(format!("{} uninstall --yes", quote_path(launcher)?));
    }
    let command = match volta {
        Some(volta) => {
            let args = format!("uninstall {}", quote_target(volta_record(app_id, launcher)?.0));
            render_volta_command(launcher, &volta, &args)?
        }
        None => node_package_uninstall_command(app_id, launcher, &real)?,
    };
    if app_id == "openclaw" && !keep_service {
        return openclaw_service_then(launcher, &command);
    }
    Some(command)
}

/// OpenClaw 有一个后台服务，只有它自己卸得掉，所以要排在删软件包前面。这一步只移除服务，
/// 设置、对话和工作区都不动；它没成功就停下，软件包也不删，免得留下一个指向空文件的服务。
fn openclaw_service_then(launcher: &Path, package_command: &str) -> Option<String> {
    let openclaw = quote_path(launcher)?;
    let service = "uninstall --service --yes --non-interactive";
    #[cfg(windows)]
    {
        let next = crate::app_manager_plan_command::windows_wrap_batch_command(package_command);
        Some(format!("{openclaw} {service} && {next}"))
    }
    #[cfg(not(windows))]
    {
        // 从桌面启动的程序看不到终端里加的 PATH，nvm 装的要靠启动文件旁边的 node 才跑得起来。
        let bin = shell_single_quote(launcher.parent()?.to_str()?);
        Some(format!("PATH={bin}:\"$PATH\" {openclaw} {service} && {package_command}"))
    }
}

/// 用 `symlink_metadata` 判断路径是否仍存在（dangling symlink 也算存在）。
pub(crate) fn path_exists(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager::tests::{install_broken_npm_cli, install_cli, write_script};
    use crate::app_manager_updates::tests::installed_cli;

    const SERVICE_STEP: &str = "openclaw uninstall --service --yes --non-interactive";

    /// 后台服务没移除成就停下：软件包一删，就没有程序能移除它了。两步都真的运行，文件夹名里带
    /// 空格、括号和百分号。
    #[tokio::test]
    async fn openclaw_keeps_its_package_when_the_service_cannot_be_removed() {
        use crate::app_manager_plan_command::run_shell_command;
        let tmp = tempfile::tempdir().unwrap();
        let prefix = tmp.path().join("100% apps (x86)");
        let launcher = install_broken_npm_cli(&prefix, "openclaw", "openclaw", "2026.12.20");
        let npm = install_cli(launcher.parent().unwrap(), "npm", "");
        let log = tmp.path().join("ran.txt");
        let replace = |program: &Path, name: &str, code: u8| {
            let script = if cfg!(windows) {
                format!("@rem node_modules\\openclaw\\\r\n@echo {name} %*>>\"{}\"\r\n@exit /b {code}\r\n", log.display())
            } else {
                format!("#!/bin/sh\necho \"{name} $*\" >>'{}'\nexit {code}\n", log.display())
            };
            write_script(program, &script);
        };
        replace(&npm, "npm", 0);
        let command = plan_copy("openclaw", launcher.to_str(), false).command.expect("npm 装的能自动卸载");
        for (code, steps) in [(23, 1), (0, 2)] {
            replace(&launcher, "openclaw", code);
            let _ = std::fs::remove_file(&log);
            let output = run_shell_command(&command, std::time::Duration::from_secs(60)).await.unwrap();
            assert_eq!(output.status.success(), code == 0, "{command}");
            let ran = std::fs::read_to_string(&log).unwrap();
            let ran: Vec<&str> = ran.lines().map(str::trim_end).collect();
            assert_eq!(ran.len(), steps, "{ran:?}");
            assert_eq!(ran[0], SERVICE_STEP);
            if let Some(package) = ran.get(1) {
                assert!(package.starts_with("npm uninstall -g --prefix ") && package.ends_with(" openclaw"), "{package}");
                assert!(package.contains("100% apps (x86)"), "{package}");
            }
        }
    }

    /// 真的运行一遍：删的是记录里的那个包，用的是这一份所在的 Volta 文件夹。文件夹名里带空格、括号和百分号。
    #[tokio::test]
    async fn a_volta_copy_is_removed_by_volta() {
        use crate::app_manager_plan::tests::volta_copy;
        use crate::app_manager_plan_command::run_shell_command;
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join("100% Volta (x86)");
        let codex = volta_copy(&home, "codex", "@openai/codex");
        let log = tmp.path().join("ran.txt");
        let replace_volta = |bin: &Path| {
            let script = if cfg!(windows) {
                format!("@echo %VOLTA_HOME% %*>\"{}\"\r\n", log.display())
            } else {
                format!("#!/bin/sh\necho \"$VOLTA_HOME $*\" >'{}'\n", log.display())
            };
            write_script(&install_cli(bin, "volta", ""), &script);
        };
        replace_volta(&home.join("bin"));
        #[cfg_attr(windows, allow(unused_mut))]
        let mut copies = vec![(home.clone(), codex)];
        // Volta 自己由 Homebrew 装时，启动文件指到 Homebrew 的文件夹里，也仍然归 Volta 管。
        #[cfg(unix)]
        {
            let cellar = tmp.path().join("homebrew/Cellar/volta/2.0.2/bin");
            std::fs::create_dir_all(&cellar).unwrap();
            replace_volta(&cellar);
            let home = tmp.path().join(".volta");
            let codex = volta_copy(&home, "codex", "@openai/codex");
            std::fs::rename(home.join("bin/volta-shim"), cellar.join("volta-shim")).unwrap();
            std::fs::remove_file(&codex).unwrap();
            std::os::unix::fs::symlink(cellar.join("volta-shim"), &codex).unwrap();
            copies.push((home, codex));
        }
        for (home, copy) in copies {
            let command = plan_copy("codex", copy.to_str(), false).command.expect("Volta 装的能自动卸载");
            let output = run_shell_command(&command, std::time::Duration::from_secs(60)).await.unwrap();
            assert!(output.status.success(), "{command}");
            let ran = std::fs::read_to_string(&log).unwrap();
            assert_eq!(ran.trim_end(), format!("{} uninstall @openai/codex", home.display()));
        }

        // 记录里写的不是我们认识的包，不能替用户删。
        let other = volta_copy(&home, "gemini", "someone-elses-gemini");
        assert!(plan_copy("gemini", other.to_str(), false).command.is_none());
        // OpenClaw 的后台服务照样先移除。
        let openclaw = volta_copy(&home, "openclaw", "openclaw");
        let command = plan_copy("openclaw", openclaw.to_str(), false).command.unwrap();
        let steps = [" uninstall --service --yes --non-interactive && ", " uninstall "].map(|step| command.rfind(step).unwrap());
        assert!(steps[0] < steps[1], "{command}");
    }

    /// 装了两处时只删选中的那一处，后台服务留给另一处用；卸到最后一处才移除服务。
    #[test]
    fn the_service_stays_while_another_copy_of_openclaw_needs_it() {
        let tmp = tempfile::tempdir().unwrap();
        let [first, second] = ["first", "second"].map(|folder| {
            let launcher = install_broken_npm_cli(&tmp.path().join(folder), "openclaw", "openclaw", "2026.12.20");
            install_cli(launcher.parent().unwrap(), "npm", "");
            launcher.to_string_lossy().into_owned()
        });
        let both = plan_uninstall(&installed_cli("openclaw", "OpenClaw", &[first.clone(), second.clone()]), &second);
        let command = both.command.unwrap();
        assert!(!command.contains("--service") && command.ends_with(" openclaw"), "{command}");
        assert!(command.contains("second") && !command.contains("first"), "{command}");
        assert!(!both.manual.is_empty() && both.manual.iter().all(|item| !item.command.contains("--service")));

        let last = plan_uninstall(&installed_cli("openclaw", "OpenClaw", std::slice::from_ref(&first)), &first);
        let service = may_have_service(current_platform(), Path::new(SYSTEMD));
        assert_eq!(last.command.unwrap().contains(" uninstall --service --yes --non-interactive && "), service);
        assert_eq!(last.manual[0].command == SERVICE_STEP, service);
    }

    /// 没有 systemd 的 Linux 里没有服务可移除，那一步只会报错，不能让它拦住卸载。
    #[test]
    fn without_systemd_there_is_no_service_to_remove_first() {
        let tmp = tempfile::tempdir().unwrap();
        let missing = tmp.path().join("missing");
        assert!(may_have_service(Platform::Linux, tmp.path()));
        assert!(!may_have_service(Platform::Linux, &missing));
        for platform in [Platform::Windows, Platform::Macos] {
            assert!(may_have_service(platform, &missing), "别的系统不用 systemd");
        }
    }

    /// OpenClaw 的安装清单有 160 KB，读不了就认不出它是 npm 装的，也就没有自动卸载。
    #[test]
    fn openclaw_is_recognised_despite_its_large_manifest() {
        let tmp = tempfile::tempdir().unwrap();
        let launcher = install_broken_npm_cli(tmp.path(), "openclaw", "openclaw", "2026.12.20");
        install_cli(launcher.parent().unwrap(), "npm", "");
        let modules = tmp.path().join(if cfg!(windows) { "node_modules" } else { "lib/node_modules" });
        for (kilobytes, recognised) in [(160, true), (1025, false)] {
            let filler = "x".repeat(kilobytes * 1024);
            std::fs::write(modules.join("openclaw/package.json"), format!(r#"{{"name":"openclaw","scripts":"{filler}"}}"#)).unwrap();
            assert_eq!(plan_copy("openclaw", launcher.to_str(), false).command.is_some(), recognised, "{kilobytes} KB");
        }
    }

    /// 只有 OpenClaw 有后台服务。别的客户端没有这一步，多跑一条只会报错。
    #[test]
    fn only_openclaw_removes_a_service_first() {
        let tmp = tempfile::tempdir().unwrap();
        for (id, package) in [("dsh", "@deepseek-ai/dsh"), ("claude", "@anthropic-ai/claude-code")] {
            let launcher = install_broken_npm_cli(&tmp.path().join(id), id, package, "1.0.0");
            install_cli(launcher.parent().unwrap(), "npm", "");
            let command = plan_copy(id, launcher.to_str(), false).command.unwrap();
            assert!(command.ends_with(package) && !command.contains("--service") && !command.contains("&&"), "{command}");
        }
        for platform in [Platform::Windows, Platform::Macos, Platform::Linux] {
            let manual = manual_commands_for("openclaw", platform);
            assert_eq!(manual[0].command, SERVICE_STEP, "手动卸载也要先移除服务");
            assert!(manual[1..].iter().all(|item| item.command.contains("remove") || item.command.contains("uninstall -g")));
        }
    }

    /// pnpm 和 Bun 的命令以 `set "…"` 开头，前面不能再加 `call`：那样文件夹名里的百分号会被多解析一次。
    #[cfg(windows)]
    #[test]
    fn the_second_step_keeps_its_own_form() {
        let launcher = Path::new(r"C:\apps\openclaw.cmd");
        for (package, second) in [
            (r#"set "BUN_INSTALL=C:\b" && call bun remove -g openclaw"#, r#"set "BUN_INSTALL=C:\b" && call bun remove -g openclaw"#),
            ("npm uninstall -g openclaw", "call npm uninstall -g openclaw"),
        ] {
            let command = openclaw_service_then(launcher, package).unwrap();
            assert_eq!(command, format!(r"C:\apps\openclaw.cmd uninstall --service --yes --non-interactive && {second}"));
        }
    }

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

    #[cfg(unix)]
    #[tokio::test]
    async fn removing_a_homebrew_cask_does_not_clean_up_other_packages() {
        use crate::app_manager_plan_command::run_shell_command;
        let tmp = tempfile::tempdir().unwrap();
        let write = |file: &str| {
            let file = tmp.path().join(file);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            write_script(&file, "#!/bin/sh\necho \"[$HOMEBREW_NO_AUTOREMOVE] $*\"\n");
            file
        };
        write("bin/brew");
        for (app_id, copy, ran) in [
            ("agy", "Caskroom/antigravity-cli/1.6.4/agy", "[1] uninstall --cask antigravity-cli"),
            ("omp", "Cellar/omp/19.8.14/bin/omp", "[] uninstall --formula omp"),
        ] {
            let command = plan_copy(app_id, write(copy).to_str(), false).command.expect("Homebrew 装的能自动卸载");
            let output = run_shell_command(&command, std::time::Duration::from_secs(60)).await.unwrap();
            assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), ran, "{command}");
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
        let plan = plan_copy("kimi", Some(r"C:\Users\a\AppData\Local\Programs\Kimi\app.exe"), false);
        assert!(plan.command.is_none());
        assert!(!plan.manual.is_empty());
        let desktop = plan_copy("claude-desktop", Some(r"C:\Program Files\Claude\Claude.exe"), false);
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
        let plan = plan_copy("hermes", Some(launcher), false);
        let command = plan.command.expect("hermes command");
        assert!(command.contains("uninstall --yes"));
        assert!(command.contains(if cfg!(windows) { "hermes.exe" } else { "hermes" }));
    }

    #[test]
    fn relative_paths_are_not_auto_uninstalled() {
        assert!(plan_copy("claude", Some("claude"), false).command.is_none());
        assert!(plan_copy("claude", None, false).command.is_none());
    }

    #[test]
    fn uninstall_plan_serializes_camel_case() {
        let plan = AppUninstallPlan {
            command: Some("npm uninstall -g ok".to_string()),
            leftovers: vec!["left".to_string()],
            manual: manual_commands("kimi"),
        };
        let json = serde_json::to_string(&plan).unwrap();
        assert!(json.contains("\"command\""));
        assert!(json.contains("\"leftovers\":[\"left\"]"));
        assert!(json.contains("\"manual\""));
        assert!(!json.contains("manual_commands"));
    }
}
