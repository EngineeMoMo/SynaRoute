//! 「应用」页的生命周期动作：检查更新、一键升级、卸载与手动卸载命令。
//!
//! `app_manager` 管「探测 + 安装」；这里补上装完之后的动作。仍然只运行静态表里
//! 写死的命令（不接受前端传来的命令行）；唯一的联网点是 npm registry 的公开
//! `latest` 端点，只读 `version` 字段。

use serde::Serialize;
use std::time::Duration;

use crate::app_manager::{self, AppKind, ManagedApp};
use crate::proc::hidden;
use tokio::process::Command;

const UPDATE_TIMEOUT: Duration = Duration::from_secs(12);
const LIFECYCLE_TIMEOUT: Duration = Duration::from_secs(600);
/// 同时查 registry 的批大小。
const UPDATE_CHECK_CONCURRENCY: usize = 6;

/// 检查更新时查的 npm 包名。hermes / agy 不走 npm，桌面应用也不在列。
const NPM_PACKAGES: &[(&str, &str)] = &[
    ("claude", "@anthropic-ai/claude-code"),
    ("codex", "@openai/codex"),
    ("gemini", "@google/gemini-cli"),
    ("grok", "@xai-official/grok"),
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub app_id: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
}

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

/// 手动卸载命令表：逐字来自 CC Switch 的 `src/components/apps/toolUninstallCommands.ts`
///（Windows 适用项；qodercn 不在本应用清单里，略过）。
const UNINSTALL: &[(&str, &str, &str, &str)] = &[
    ("dsh", "npm", "npm", "npm uninstall -g @deepseek-ai/dsh"),
    ("claude", "npm", "npm", "npm uninstall -g @anthropic-ai/claude-code"),
    ("codex", "npm", "npm", "npm uninstall -g @openai/codex"),
    ("gemini", "npm", "npm", "npm uninstall -g @google/gemini-cli"),
    ("grok", "npm", "npm", "npm uninstall -g @xai-official/grok"),
    ("opencode", "npm", "npm (opencode-ai)", "npm uninstall -g opencode-ai"),
    ("opencode", "npm", "npm (@opencode/cli)", "npm uninstall -g @opencode/cli"),
    ("openclaw", "npm", "npm", "npm uninstall -g openclaw"),
    ("pi", "npm", "npm", "npm uninstall -g @earendil-works/pi-coding-agent"),
    ("mcode", "npm", "npm", "npm uninstall -g @minimax-ai/code"),
    ("kimi", "npm", "npm", "npm uninstall -g @moonshot-ai/kimi-code"),
    ("copilot", "npm", "npm", "npm uninstall -g @github/copilot"),
    ("codebuddy", "npm", "npm", "npm uninstall -g @tencent-ai/codebuddy-code"),
    ("qoder", "npm", "npm", "npm uninstall -g @qoder-ai/qodercli"),
    ("claude", "pnpm", "pnpm", "pnpm remove -g @anthropic-ai/claude-code"),
    ("codex", "pnpm", "pnpm", "pnpm remove -g @openai/codex"),
    ("gemini", "pnpm", "pnpm", "pnpm remove -g @google/gemini-cli"),
    ("grok", "pnpm", "pnpm", "pnpm remove -g @xai-official/grok"),
    ("codebuddy", "pnpm", "pnpm", "pnpm remove -g @tencent-ai/codebuddy-code"),
    ("opencode", "pnpm", "pnpm (opencode-ai)", "pnpm remove -g opencode-ai"),
    ("opencode", "pnpm", "pnpm (@opencode/cli)", "pnpm remove -g @opencode/cli"),
    ("openclaw", "pnpm", "pnpm", "pnpm remove -g openclaw"),
    ("pi", "pnpm", "pnpm", "pnpm remove -g @earendil-works/pi-coding-agent"),
    ("kimi", "pnpm", "pnpm", "pnpm remove -g @moonshot-ai/kimi-code"),
    ("dsh", "pnpm", "pnpm", "pnpm remove -g @deepseek-ai/dsh"),
    ("copilot", "pnpm", "pnpm", "pnpm remove -g @github/copilot"),
    ("qoder", "pnpm", "pnpm", "pnpm remove -g @qoder-ai/qodercli"),
    ("claude", "yarn", "Yarn", "yarn global remove @anthropic-ai/claude-code"),
    ("codex", "yarn", "Yarn", "yarn global remove @openai/codex"),
    ("gemini", "yarn", "Yarn", "yarn global remove @google/gemini-cli"),
    ("grok", "yarn", "Yarn", "yarn global remove @xai-official/grok"),
    ("opencode", "yarn", "Yarn", "yarn global remove @opencode/cli"),
    ("openclaw", "yarn", "Yarn", "yarn global remove openclaw"),
    ("pi", "yarn", "Yarn", "yarn global remove @earendil-works/pi-coding-agent"),
    ("kimi", "yarn", "Yarn", "yarn global remove @moonshot-ai/kimi-code"),
    ("copilot", "yarn", "Yarn", "yarn global remove @github/copilot"),
    ("codebuddy", "yarn", "Yarn", "yarn global remove @tencent-ai/codebuddy-code"),
    ("qoder", "yarn", "Yarn", "yarn global remove @qoder-ai/qodercli"),
    ("claude", "bun", "bun", "bun remove -g @anthropic-ai/claude-code"),
    ("codex", "bun", "bun", "bun remove -g @openai/codex"),
    ("gemini", "bun", "bun", "bun remove -g @google/gemini-cli"),
    ("grok", "bun", "bun", "bun remove -g @xai-official/grok"),
    ("codebuddy", "bun", "bun", "bun remove -g @tencent-ai/codebuddy-code"),
    ("opencode", "bun", "bun (@opencode/cli)", "bun remove -g @opencode/cli"),
    ("openclaw", "bun", "bun", "bun remove -g openclaw"),
    ("pi", "bun", "bun", "bun remove -g @earendil-works/pi-coding-agent"),
    ("kimi", "bun", "bun", "bun remove -g @moonshot-ai/kimi-code"),
    ("dsh", "bun", "bun", "bun remove -g @deepseek-ai/dsh"),
    ("copilot", "bun", "bun", "bun remove -g @github/copilot"),
    ("omp", "bun", "bun", "bun remove -g @oh-my-pi/pi-coding-agent"),
    ("qoder", "bun", "bun", "bun remove -g @qoder-ai/qodercli"),
    ("claude", "winget", "WinGet", "winget uninstall --id Anthropic.ClaudeCode --exact"),
    ("codex", "winget", "WinGet", "winget uninstall --id OpenAI.Codex --exact"),
    ("grok", "winget", "WinGet", "winget uninstall --id xAI.GrokBuild --exact"),
    ("opencode", "winget", "WinGet", "winget uninstall --id Anomaly.OpenCode --exact"),
    ("copilot", "winget", "WinGet", "winget uninstall --id GitHub.Copilot --exact"),
    ("claude", "scoop", "Scoop", "scoop uninstall claude-code"),
    ("codex", "scoop", "Scoop", "scoop uninstall codex"),
    ("opencode", "scoop", "Scoop", "scoop uninstall opencode"),
    ("opencode", "choco", "Chocolatey", "choco uninstall opencode"),
    ("opencode", "mise", "mise", "mise uninstall opencode"),
    ("omp", "powershell", "PowerShell", "& ([scriptblock]::Create((irm https://omp.sh/install.ps1))) -Uninstall"),
    ("hermes", "hermes", "Hermes", "hermes uninstall --yes"),
];

fn manual_commands(app_id: &str) -> Vec<AppUninstallCommand> {
    UNINSTALL
        .iter()
        .filter(|(app, ..)| *app == app_id)
        .map(|(_, method, label, command)| AppUninstallCommand {
            method: method.to_string(),
            label: label.to_string(),
            command: command.to_string(),
        })
        .collect()
}

fn path_method(path: &str) -> Option<&'static str> {
    let normalized = path.replace('\\', "/").to_ascii_lowercase();
    const MARKERS: &[(&str, &str)] = &[
        ("/pnpm/", "pnpm"),
        ("/yarn/", "yarn"),
        ("/.bun/", "bun"),
        ("/scoop/", "scoop"),
        ("/chocolatey/", "choco"),
        ("/winget/", "winget"),
        ("/mise/", "mise"),
    ];
    MARKERS
        .iter()
        .find(|(marker, _)| normalized.contains(marker))
        .map(|(_, method)| *method)
}

/// opencode 有 1.x（opencode-ai）与 2.x（@opencode/cli）两条线：路径本身或
/// Windows 的 .cmd shim 内容里提到 @opencode/cli 就按 2.x 处理。
fn prefers_opencode_v2(path: &str) -> bool {
    let normalized = path.to_ascii_lowercase().replace('\\', "/");
    normalized.contains("@opencode/cli")
        || std::fs::read_to_string(path)
            .is_ok_and(|text| text.to_ascii_lowercase().contains("@opencode/cli"))
}

fn uninstall_command_for(app_id: &str, path: Option<&str>) -> Option<String> {
    let all = manual_commands(app_id);
    if all.is_empty() {
        return None;
    }
    if app_id == "opencode" {
        let v2 = path.is_some_and(prefers_opencode_v2);
        let method = path.and_then(path_method).unwrap_or("npm");
        return all
            .iter()
            .find(|item| item.method == method && item.command.contains("@opencode/cli") == v2)
            .or_else(|| all.iter().find(|item| item.method == method))
            .or_else(|| all.iter().find(|item| item.command.contains("@opencode/cli") == v2))
            .map(|item| item.command.clone());
    }
    if let Some(method) = path.and_then(path_method) {
        if let Some(found) = all.iter().find(|item| item.method == method) {
            return Some(found.command.clone());
        }
    }
    all.iter()
        .find(|item| item.method == "npm")
        // omp 的推荐安装方式是官方 PowerShell 脚本（没有 npm 渠道）；路径认不出时
        // 先选 PowerShell 卸载器，不能掉到排在前面的 bun 命令上。
        .or_else(|| all.iter().find(|item| item.method == "powershell"))
        .or_else(|| all.first())
        .map(|item| item.command.clone())
}

fn npm_package_for(app_id: &str, version: Option<&str>) -> Option<&'static str> {
    if app_id == "opencode" {
        let major = version
            .and_then(|value| value.split('.').next())
            .and_then(|value| value.parse::<u32>().ok())
            .unwrap_or(1);
        return Some(if major >= 2 { "@opencode/cli" } else { "opencode-ai" });
    }
    NPM_PACKAGES
        .iter()
        .find(|(id, _)| *id == app_id)
        .map(|(_, package)| *package)
}

fn numeric_version(version: &str) -> Vec<u64> {
    version
        .trim()
        .trim_start_matches(['v', 'V'])
        .split('-')
        .next()
        .unwrap_or("")
        .split('.')
        .map(|part| {
            part.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse()
                .unwrap_or(0)
        })
        .collect()
}

/// latest 是否比 current 新：逐段数字比较（预发布后缀不参与）。
fn is_newer_version(latest: &str, current: &str) -> bool {
    let a = numeric_version(latest);
    let b = numeric_version(current);
    for index in 0..a.len().max(b.len()) {
        let left = a.get(index).copied().unwrap_or(0);
        let right = b.get(index).copied().unwrap_or(0);
        if left != right {
            return left > right;
        }
    }
    false
}

async fn fetch_npm_latest(client: &reqwest::Client, package: &str) -> Result<String, String> {
    let url = format!("https://registry.npmjs.org/{package}/latest");
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|error| format!("{package}: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("{package}: HTTP {}", response.status()));
    }
    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("{package}: {error}"))?;
    body.get("version")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .ok_or_else(|| format!("{package}: 响应里没有 version"))
}

/// 按安装路径猜这次升级该走哪条安装渠道；认不出就回退到推荐方式。
fn update_method_for(app: &ManagedApp) -> Option<String> {
    let normalized = app.path.as_deref().unwrap_or("").replace('\\', "/").to_ascii_lowercase();
    let candidates: &[&str] = if normalized.contains("/pnpm/") {
        &["pnpm-build", "pnpm"]
    } else if normalized.contains("/yarn/") {
        &["yarn"]
    } else if normalized.contains("/.bun/") || normalized.contains("/bun/") {
        &["bun"]
    } else if normalized.contains("/scoop/") {
        &["scoop"]
    } else if normalized.contains("/chocolatey/") {
        &["chocolatey"]
    } else if normalized.contains("/winget/") {
        &["winget"]
    } else if normalized.contains("/mise/") {
        &["mise"]
    } else {
        &["npm", "npm-modern", "npm-legacy"]
    };
    candidates
        .iter()
        .find(|id| app.methods.iter().any(|method| method.id == **id))
        .map(|id| id.to_string())
        .or_else(|| app.methods.iter().find(|method| method.recommended).map(|method| method.id.clone()))
        .or_else(|| app.methods.first().map(|method| method.id.clone()))
}

fn shell_command(command: &str) -> Command {
    #[cfg(windows)]
    {
        let mut cmd = hidden("cmd");
        // 与 app_manager::install_command 同理：args 会把内嵌引号转义成 cmd 不认的 \",
        // 用 raw_arg 原样交给 cmd。
        cmd.args(["/D", "/S", "/C"]);
        cmd.raw_arg(command);
        cmd
    }
    #[cfg(not(windows))]
    {
        let mut cmd = hidden("sh");
        cmd.args(["-lc", command]);
        cmd
    }
}

/// PowerShell 脚本形式的卸载命令（目前只有 omp 的官方卸载器）。
fn powershell_command(command: &str) -> Command {
    #[cfg(windows)]
    {
        let mut cmd = hidden("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            command,
        ]);
        cmd
    }
    #[cfg(not(windows))]
    {
        shell_command(command)
    }
}

fn command_failure(prefix: &str, output: &std::process::Output) -> String {
    let detail = app_manager::tail(&app_manager::output_text(output), 2000);
    let code = output
        .status
        .code()
        .map(|code| code.to_string())
        .unwrap_or_else(|| "未知".to_string());
    if detail.is_empty() {
        format!("{prefix}结束，退出码 {code}，没有输出")
    } else {
        format!("{prefix}失败（退出码 {code}）：\n{detail}")
    }
}

#[tauri::command]
pub async fn check_managed_app_updates() -> Result<Vec<AppUpdateInfo>, String> {
    let apps = app_manager::list_managed_apps().await?;
    let targets: Vec<(String, Option<String>, String)> = apps
        .iter()
        .filter(|app| app.installed && app.kind == AppKind::Cli)
        .filter_map(|app| {
            npm_package_for(&app.id, app.version.as_deref())
                .map(|package| (app.id.clone(), app.version.clone(), package.to_string()))
        })
        .collect();
    if targets.is_empty() {
        return Ok(Vec::new());
    }
    let client = reqwest::Client::builder()
        .timeout(UPDATE_TIMEOUT)
        .user_agent(concat!("SynaRoute/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| format!("无法创建更新检查客户端：{error}"))?;

    let mut out = Vec::with_capacity(targets.len());
    for chunk in targets.chunks(UPDATE_CHECK_CONCURRENCY) {
        let batch = chunk.iter().map(|(app_id, current, package)| {
            let client = client.clone();
            let app_id = app_id.clone();
            let current = current.clone();
            let package = package.clone();
            async move {
                let latest = fetch_npm_latest(&client, &package).await?;
                let update_available = current
                    .as_deref()
                    .is_some_and(|current| is_newer_version(&latest, current));
                Ok::<AppUpdateInfo, String>(AppUpdateInfo {
                    app_id,
                    latest_version: Some(latest),
                    update_available,
                })
            }
        });
        for result in futures_util::future::join_all(batch).await {
            out.push(result?);
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn update_managed_app(app_id: String) -> Result<ManagedApp, String> {
    let apps = app_manager::list_managed_apps().await?;
    let app = apps
        .iter()
        .find(|app| app.id == app_id)
        .ok_or_else(|| format!("未知应用：{app_id}"))?;
    if !app.installed {
        return Err(format!("{} 尚未安装，无法升级。", app.name));
    }
    if app.kind == AppKind::Desktop {
        return Err(format!("{} 是桌面应用，请使用应用自带的更新。", app.name));
    }
    let method = update_method_for(app).ok_or_else(|| format!("{} 没有可用的升级方式。", app.name))?;
    app_manager::install_managed_app(app_id, method).await
}

#[tauri::command]
pub async fn uninstall_managed_app(app_id: String, path: Option<String>) -> Result<ManagedApp, String> {
    let apps = app_manager::list_managed_apps().await?;
    let app = apps
        .iter()
        .find(|app| app.id == app_id)
        .ok_or_else(|| format!("未知应用：{app_id}"))?;
    if !app.installed {
        return Err(format!("{} 尚未安装。", app.name));
    }
    let target = path.as_deref().or(app.path.as_deref());
    let command = uninstall_command_for(&app_id, target)
        .ok_or_else(|| format!("未找到 {} 的自动卸载方式，请使用手动卸载命令。", app.name))?;
    // omp 的卸载命令是 PowerShell 脚本块，其余静态命令走 cmd。
    let powershell = manual_commands(&app_id)
        .iter()
        .any(|item| item.method == "powershell" && item.command == command);
    let mut cmd = if powershell { powershell_command(&command) } else { shell_command(&command) };
    let output = app_manager::run_with_timeout(&mut cmd, LIFECYCLE_TIMEOUT)
        .await
        .map_err(|error| format!("无法运行卸载命令：{error}"))?;
    if !output.status.success() {
        return Err(command_failure("卸载命令", &output));
    }
    app_manager::detect_app(&app_id)
        .await
        .ok_or_else(|| format!("卸载后无法重新检测 {app_id}"))
}

#[tauri::command]
pub fn get_app_uninstall_plan(app_id: String, path: Option<String>) -> Result<AppUninstallPlan, String> {
    Ok(AppUninstallPlan {
        command: uninstall_command_for(&app_id, path.as_deref()),
        manual: manual_commands(&app_id),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager::AppInstallMethod;

    fn fake_app(id: &str, path: Option<&str>, methods: &[&str]) -> ManagedApp {
        ManagedApp {
            id: id.to_string(),
            name: id.to_string(),
            kind: AppKind::Cli,
            category: None,
            installed: true,
            version: Some("1.0.0".to_string()),
            path: path.map(str::to_string),
            guide_url: String::new(),
            methods: methods
                .iter()
                .map(|method| AppInstallMethod {
                    id: (*method).to_string(),
                    label: (*method).to_string(),
                    command: String::new(),
                    recommended: false,
                })
                .collect(),
            window_command: None,
            installations: Vec::new(),
        }
    }

    #[test]
    fn npm_packages_match_cc_switch_metadata() {
        assert_eq!(npm_package_for("claude", None), Some("@anthropic-ai/claude-code"));
        assert_eq!(npm_package_for("codex", None), Some("@openai/codex"));
        assert_eq!(npm_package_for("opencode", Some("1.19.6")), Some("opencode-ai"));
        assert_eq!(npm_package_for("opencode", Some("2.6.6")), Some("@opencode/cli"));
        assert_eq!(npm_package_for("hermes", None), None);
        assert_eq!(npm_package_for("agy", None), None);
        assert_eq!(npm_package_for("claude-desktop", None), None);
    }

    #[test]
    fn newer_version_compares_numeric_segments() {
        assert!(is_newer_version("2.1.353", "2.1.44"));
        assert!(!is_newer_version("2.1.44", "2.1.44"));
        assert!(!is_newer_version("1.2.3", "1.10.0"));
        assert!(is_newer_version("1.0.0", "0.9.9"));
        assert!(is_newer_version("v2.0.0", "1.9.9"));
        assert!(!is_newer_version("1.0.0-beta.1", "1.0.0"));
    }

    #[test]
    fn uninstall_commands_exist_for_every_cli_app_we_can_install() {
        for id in [
            "claude", "codex", "gemini", "grok", "opencode", "openclaw", "hermes", "pi", "mcode",
            "kimi", "dsh", "omp", "copilot", "codebuddy", "qoder",
        ] {
            assert!(!manual_commands(id).is_empty(), "{id} 缺少手动卸载命令");
        }
        assert!(manual_commands("claude-desktop").is_empty());
        assert!(manual_commands("agy").is_empty());
        assert!(manual_commands("claude")
            .iter()
            .any(|item| item.command == "winget uninstall --id Anthropic.ClaudeCode --exact"));
    }

    #[test]
    fn uninstall_method_follows_the_install_path() {
        assert_eq!(
            uninstall_command_for("claude", Some(r"C:\Users\a\AppData\Local\pnpm\claude.cmd")).as_deref(),
            Some("pnpm remove -g @anthropic-ai/claude-code")
        );
        assert_eq!(
            uninstall_command_for("claude", Some(r"C:\Users\a\AppData\Roaming\npm\claude.cmd")).as_deref(),
            Some("npm uninstall -g @anthropic-ai/claude-code")
        );
        assert_eq!(
            uninstall_command_for("hermes", None).as_deref(),
            Some("hermes uninstall --yes")
        );
        assert_eq!(uninstall_command_for("claude-desktop", None), None);
    }

    #[test]
    fn opencode_v2_uses_the_v2_uninstall_command() {
        let v2 = uninstall_command_for("opencode", Some(r"C:\npm\node_modules\@opencode\cli\bin\opencode.exe"))
            .expect("v2 command");
        assert!(v2.contains("@opencode/cli"));
        let v1 = uninstall_command_for("opencode", Some(r"C:\Users\a\AppData\Roaming\npm\opencode.cmd"))
            .expect("v1 command");
        assert_eq!(v1, "npm uninstall -g opencode-ai");
        assert_eq!(
            uninstall_command_for("opencode", Some(r"C:\Users\a\AppData\Local\pnpm\opencode.cmd")).as_deref(),
            Some("pnpm remove -g opencode-ai")
        );
    }

    #[test]
    fn omp_native_uninstall_uses_the_powershell_uninstaller() {
        let command = uninstall_command_for("omp", Some(r"C:\Users\a\AppData\Local\omp\omp.exe"))
            .expect("omp command");
        assert!(command.contains("omp.sh/install.ps1"));
        assert_eq!(
            uninstall_command_for("omp", Some(r"C:\Users\a\.bun\bin\omp.exe")).as_deref(),
            Some("bun remove -g @oh-my-pi/pi-coding-agent")
        );
    }

    #[test]
    fn update_method_follows_the_install_path() {
        let pnpm = fake_app("claude", Some(r"C:\Users\a\AppData\Local\pnpm\claude.cmd"), &["npm", "pnpm-build", "yarn"]);
        assert_eq!(update_method_for(&pnpm).as_deref(), Some("pnpm-build"));
        let npm = fake_app("claude", Some(r"C:\Users\a\AppData\Roaming\npm\claude.cmd"), &["npm", "pnpm-build", "yarn"]);
        assert_eq!(update_method_for(&npm).as_deref(), Some("npm"));
        let bun = fake_app("kimi", Some(r"C:\Users\a\.bun\bin\kimi.exe"), &["npm", "bun"]);
        assert_eq!(update_method_for(&bun).as_deref(), Some("bun"));
        let hermes = fake_app("hermes", None, &["powershell"]);
        assert_eq!(update_method_for(&hermes).as_deref(), Some("powershell"));
    }

    #[test]
    fn uninstall_plan_serializes_camel_case() {
        let plan = AppUninstallPlan {
            command: Some("npm uninstall -g ok".to_string()),
            manual: manual_commands("kimi"),
        };
        let json = serde_json::to_value(&plan).unwrap();
        assert_eq!(json["command"], "npm uninstall -g ok");
        assert!(json["manual"][0]["command"].as_str().unwrap().contains("kimi-code"));
        assert!(json["manual"][0]["label"].is_string());
    }
}
