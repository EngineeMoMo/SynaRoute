//! 升级命令渲染与执行：包管理器/官方安装器命令、引号处理与升级计划。
//!
//! 安装来源与全局包归属校验在 `app_manager_plan.rs`；这里只基于已验证的归属生成命令。

use std::path::{Path, PathBuf};

use crate::app_manager;
use crate::app_manager_plan::{
    bun_global_package, homebrew_installation, infer_install_source, is_brew_managed_path,
    find_manager_in_dir, is_native_executable, is_omp_standalone_install, is_standalone_codex,
    is_standard_curl_install, manager_executable_near, normalized_lower, npm_global_package,
    pnpm_global_package, verified_volta_manager, vite_global_package, yarn_global_package,
};
#[cfg(windows)]
use crate::app_manager_plan::{scoop_shim_app, scoop_update_command};
use crate::app_manager_updates::{
    npm_package_candidates, npm_package_for_version, version_is_prerelease,
};
use crate::proc::hidden;

// ---------------------------------------------------------------------------
// 引号：POSIX 单引号 / Windows 批处理双引号
// ---------------------------------------------------------------------------

#[cfg(not(windows))]
pub(crate) fn shell_single_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\"'\"'"))
}

#[cfg(windows)]
fn win_double_quote(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\\\""))
}

#[cfg(windows)]
pub(crate) fn win_quote_path_for_batch(path: &str) -> String {
    let escaped = if path.contains('%') {
        path.replace('%', "%%%%")
    } else {
        path.to_string()
    };
    let needs_quote = path
        .chars()
        .any(|c| matches!(c, ' ' | '&' | '(' | ')' | '^' | ';' | '<' | '>' | '|' | ','));
    if needs_quote {
        win_double_quote(&escaped)
    } else {
        escaped
    }
}

#[cfg(windows)]
pub(crate) fn windows_shell_compatible_path(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{unc}"))
    } else if let Some(local) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(local)
    } else {
        path.to_path_buf()
    }
}

#[cfg(windows)]
fn windows_batch_env_value(value: &str) -> String {
    windows_shell_compatible_path(Path::new(value))
        .to_string_lossy()
        .replace('%', "%%")
}

#[cfg(windows)]
fn windows_wrap_batch_command(command: &str) -> String {
    if command.starts_with("set \"") {
        command.to_string()
    } else {
        format!("call {command}")
    }
}

// ---------------------------------------------------------------------------
// 包管理器命令
// ---------------------------------------------------------------------------

fn npm_install_args(app_id: &str, package: &str) -> String {
    if package == "@opencode/cli" {
        return " --ignore-scripts=false --include=optional --allow-scripts=@opencode/cli".to_string();
    }
    match app_id {
        "claude" => {
            " --ignore-scripts=false --include=optional --allow-scripts=@anthropic-ai/claude-code"
                .to_string()
        }
        "grok" => {
            " --ignore-scripts=false --include=optional --allow-scripts=@xai-official/grok"
                .to_string()
        }
        "opencode" => {
            " --ignore-scripts=false --include=optional --allow-scripts=opencode-ai".to_string()
        }
        "mcode" => {
            " --ignore-scripts=false --include=optional \"--allow-scripts=@minimax-ai/code,better-sqlite3\""
                .to_string()
        }
        "dsh" => " --engine-strict".to_string(),
        _ => String::new(),
    }
}

fn pnpm_allow_build_packages(package: &str) -> &'static [&'static str] {
    match package {
        "@anthropic-ai/claude-code" => &["@anthropic-ai/claude-code"],
        "@opencode/cli" => &["@opencode/cli"],
        "opencode-ai" => &["opencode-ai"],
        "openclaw" => &["openclaw"],
        "@xai-official/grok" => &["@xai-official/grok"],
        "@minimax-ai/code" => &["@minimax-ai/code", "better-sqlite3"],
        _ => &[],
    }
}

fn pnpm_supports_allow_build(version: &str) -> bool {
    let mut parts = version.trim().split('.');
    let parsed = parts
        .next()
        .and_then(|major| major.parse::<u32>().ok())
        .zip(parts.next().and_then(|minor| minor.parse::<u32>().ok()));
    parsed.is_some_and(|version| version >= (10, 4))
}

async fn probe_pnpm_version(pnpm: &Path) -> Option<String> {
    let mut command = hidden(pnpm);
    command.arg("--version");
    command.env("COREPACK_ENABLE_NETWORK", "0");
    let output = app_manager::run_with_timeout(&mut command, std::time::Duration::from_secs(5))
        .await
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let version = crate::app_manager_updates::extract_version(&app_manager::output_text(&output));
    (!version.is_empty()).then_some(version)
}

pub(crate) fn render_pnpm_global_command(
    pnpm_home: &Path,
    bin_dir: &Path,
    pnpm: &Path,
    action_args: &str,
) -> Option<String> {
    let include_bin = bin_dir != pnpm_home;
    #[cfg(windows)]
    {
        let home_s = windows_batch_env_value(pnpm_home.to_str()?);
        let pnpm_q = win_quote_path_for_batch(windows_shell_compatible_path(pnpm).to_str()?);
        let path_value = if include_bin {
            format!(
                "{};{};%PATH%",
                windows_batch_env_value(bin_dir.to_str()?),
                home_s
            )
        } else {
            format!("{home_s};%PATH%")
        };
        Some(format!(
            "set \"PNPM_HOME={home_s}\" && set \"PATH={path_value}\" && call {pnpm_q} {action_args}"
        ))
    }
    #[cfg(not(windows))]
    {
        let pnpm_dir = pnpm.parent()?.to_str()?;
        let path_prefix = if include_bin {
            format!(
                "{}:{}:{}",
                shell_single_quote(bin_dir.to_str()?),
                shell_single_quote(pnpm_home.to_str()?),
                shell_single_quote(pnpm_dir),
            )
        } else {
            format!(
                "{}:{}",
                shell_single_quote(pnpm_home.to_str()?),
                shell_single_quote(pnpm_dir),
            )
        };
        Some(format!(
            "PNPM_HOME={} PATH={path_prefix}:\"$PATH\" {} {action_args}",
            shell_single_quote(pnpm_home.to_str()?),
            shell_single_quote(pnpm.to_str()?),
        ))
    }
}

pub(crate) fn render_bun_global_command(bun_root: &Path, bun: &Path, action_args: &str) -> Option<String> {
    #[cfg(windows)]
    {
        let root_s = windows_batch_env_value(bun_root.to_str()?);
        let bun_q = win_quote_path_for_batch(windows_shell_compatible_path(bun).to_str()?);
        Some(format!(
            "set \"BUN_INSTALL={root_s}\" && call {bun_q} {action_args}"
        ))
    }
    #[cfg(not(windows))]
    {
        Some(format!(
            "BUN_INSTALL={} {} {action_args}",
            shell_single_quote(bun_root.to_str()?),
            shell_single_quote(bun.to_str()?),
        ))
    }
}

pub(crate) fn render_yarn_global_command(
    yarn_global_dir: &Path,
    launcher: &Path,
    yarn: &Path,
    action_args: &str,
) -> Option<String> {
    let yarn_prefix = launcher.parent().and_then(|bin| {
        bin.file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("bin"))
            .then(|| bin.parent())
            .flatten()
    });
    #[cfg(windows)]
    {
        let yarn_q = win_quote_path_for_batch(windows_shell_compatible_path(yarn).to_str()?);
        let dir_q =
            win_quote_path_for_batch(windows_shell_compatible_path(yarn_global_dir).to_str()?);
        let prefix_flag = match yarn_prefix {
            Some(prefix) => format!(
                " --prefix {}",
                win_quote_path_for_batch(windows_shell_compatible_path(prefix).to_str()?)
            ),
            None => String::new(),
        };
        Some(format!(
            "{yarn_q} {action_args} --global-folder {dir_q}{prefix_flag}"
        ))
    }
    #[cfg(not(windows))]
    {
        let yarn_bin_dir = yarn.parent()?.to_str()?;
        let prefix_flag = match yarn_prefix {
            Some(prefix) => format!(" --prefix {}", shell_single_quote(prefix.to_str()?)),
            None => String::new(),
        };
        Some(format!(
            "PATH={}:\"$PATH\" {} {action_args} --global-folder {}{prefix_flag}",
            shell_single_quote(yarn_bin_dir),
            shell_single_quote(yarn.to_str()?),
            shell_single_quote(yarn_global_dir.to_str()?),
        ))
    }
}

pub(crate) fn render_vite_global_command(vp_bin_dir: &Path, action_args: &str) -> Option<String> {
    #[cfg(windows)]
    {
        let vp = ["vp.exe", "vp.cmd"]
            .into_iter()
            .map(|name| vp_bin_dir.join(name))
            .find(|path| path.is_file())?;
        let vp_q = win_quote_path_for_batch(windows_shell_compatible_path(&vp).to_str()?);
        Some(format!("{vp_q} {action_args}"))
    }
    #[cfg(not(windows))]
    {
        let vp = vp_bin_dir.join("vp");
        if !vp.is_file() {
            return None;
        }
        Some(format!(
            "PATH={}:\"$PATH\" {} {action_args}",
            shell_single_quote(vp_bin_dir.to_str()?),
            shell_single_quote(vp.to_str()?),
        ))
    }
}

// ---------------------------------------------------------------------------
// 官方自升级与安装器
// ---------------------------------------------------------------------------

fn official_update_args(app_id: &str) -> Option<&'static str> {
    match app_id {
        "claude" => Some("update"),
        "codex" => Some("update"),
        "grok" => Some("update"),
        "opencode" => Some("upgrade"),
        "openclaw" => Some("update --yes"),
        "hermes" => Some("update"),
        "pi" => Some("update"),
        "kimi" => Some("upgrade --yes"),
        "agy" => Some("update"),
        "omp" => Some("update"),
        "codebuddy" => Some("update"),
        "qoder" => Some("update"),
        _ => None,
    }
}

fn official_update_command(app_id: &str, launcher: &Path) -> Option<String> {
    let args = official_update_args(app_id)?;
    #[cfg(windows)]
    {
        let compatible = windows_shell_compatible_path(launcher);
        Some(format!(
            "{} {args}",
            win_quote_path_for_batch(compatible.to_str()?)
        ))
    }
    #[cfg(not(windows))]
    {
        Some(format!("{} {args}", shell_single_quote(launcher.to_str()?)))
    }
}

fn prefers_official_update(app_id: &str) -> bool {
    #[cfg(windows)]
    {
        matches!(app_id, "claude" | "openclaw" | "kimi" | "omp" | "codebuddy")
    }
    #[cfg(not(windows))]
    {
        matches!(
            app_id,
            "claude" | "opencode" | "openclaw" | "kimi" | "omp" | "codebuddy"
        )
    }
}

fn script_source() -> &'static str {
    if cfg!(windows) {
        "powershell"
    } else {
        "curl"
    }
}

#[cfg(not(windows))]
fn npm_scripts_env_prefix(package: &str) -> String {
    format!(
        "npm_config_allow_scripts={package} npm_config_ignore_scripts=false npm_config_include=optional "
    )
}

#[cfg(windows)]
fn powershell_encoded_command(script: &str) -> String {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let mut bytes = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    STANDARD.encode(bytes)
}

fn omp_native_update_command(launcher: &Path) -> Option<String> {
    #[cfg(windows)]
    {
        let compatible = windows_shell_compatible_path(launcher);
        Some(format!(
            "{} update",
            win_quote_path_for_batch(compatible.to_str()?)
        ))
    }
    #[cfg(not(windows))]
    {
        let home = dirs::home_dir()?;
        let directory = launcher.parent()?;
        Some(format!(
            "cd {} && PATH={}:\"$PATH\" {} update",
            shell_single_quote(home.to_str()?),
            shell_single_quote(directory.to_str()?),
            shell_single_quote(launcher.to_str()?),
        ))
    }
}

fn codex_standalone_home(real: &Path) -> Option<String> {
    let text = real.to_string_lossy();
    let normalized = text.replace('\\', "/").to_ascii_lowercase();
    let index = normalized.find("/packages/standalone/")?;
    let home = &text[..index];
    let home = if let Some(unc) = home.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else {
        home.strip_prefix(r"\\?\").unwrap_or(home).to_string()
    };
    (!home.is_empty()).then_some(home)
}

fn codex_installer_update_command(launcher: &Path, real: &Path) -> Option<String> {
    let directory = launcher.parent()?;
    let codex_home = codex_standalone_home(real);
    #[cfg(windows)]
    {
        let compatible = windows_shell_compatible_path(directory);
        let quote = |value: &str| value.replace('\'', "''");
        let mut script = format!(
            "$env:CODEX_NON_INTERACTIVE = '1'; $env:CODEX_INSTALL_DIR = '{}'; ",
            quote(compatible.to_str()?)
        );
        if let Some(home) = &codex_home {
            script.push_str(&format!("$env:CODEX_HOME = '{}'; ", quote(home)));
        }
        script.push_str("irm https://chatgpt.com/codex/install.ps1 | iex");
        Some(format!(
            "powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand {}",
            powershell_encoded_command(&script)
        ))
    }
    #[cfg(not(windows))]
    {
        let mut env = format!(
            "CODEX_NON_INTERACTIVE=1 CODEX_INSTALL_DIR={}",
            shell_single_quote(directory.to_str()?)
        );
        if let Some(home) = &codex_home {
            env.push_str(&format!(" CODEX_HOME={}", shell_single_quote(home)));
        }
        Some(format!(
            "{env} sh -c 'tmp=$(mktemp) || exit; curl -fsSL \"https://chatgpt.com/codex/install.sh\" -o \"$tmp\" && sh \"$tmp\"; status=$?; rm -f -- \"$tmp\"; exit \"$status\"'"
        ))
    }
}

fn openclaw_update_command(launcher: &Path, target_version: Option<&str>) -> Option<String> {
    #[cfg(windows)]
    {
        let compatible = windows_shell_compatible_path(launcher);
        Some(format!(
            "{} update --yes{}",
            win_quote_path_for_batch(compatible.to_str()?),
            target_version
                .map(|version| format!(" --tag {version}"))
                .unwrap_or_default()
        ))
    }
    #[cfg(not(windows))]
    {
        let bin = launcher.parent()?;
        let path_text = bin.to_string_lossy();
        let scoped_runtime = [
            "/.nvm/versions/node/",
            "/mise/installs/node/",
            "/fnm/node-versions/",
            "/.asdf/installs/nodejs/",
        ]
        .iter()
        .any(|marker| path_text.contains(marker))
            && bin.join("node").is_file();
        let runtime = if scoped_runtime {
            format!("PATH={}:\"$PATH\" ", shell_single_quote(bin.to_str()?))
        } else {
            String::new()
        };
        Some(format!(
            "{runtime}{} update --yes{}",
            shell_single_quote(launcher.to_str()?),
            target_version
                .map(|version| format!(" --tag {}", shell_single_quote(version)))
                .unwrap_or_default()
        ))
    }
}

fn render_volta_update_command(package: &str, manager: &Path) -> Option<String> {
    let root = std::env::var_os("VOLTA_HOME")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join(".volta"));
    #[cfg(windows)]
    {
        let root_s = windows_batch_env_value(root.to_str()?);
        let manager_q = win_quote_path_for_batch(windows_shell_compatible_path(manager).to_str()?);
        Some(format!(
            "set \"VOLTA_HOME={root_s}\" && call {manager_q} install {package}@latest"
        ))
    }
    #[cfg(not(windows))]
    {
        Some(format!(
            "VOLTA_HOME={} {} install {package}@latest",
            shell_single_quote(root.to_str()?),
            shell_single_quote(manager.to_str()?),
        ))
    }
}

pub(crate) fn quote_target(target: &str) -> String {
    #[cfg(windows)]
    {
        target.to_string()
    }
    #[cfg(not(windows))]
    {
        shell_single_quote(target)
    }
}

async fn package_manager_update_command(
    app_id: &str,
    launcher: &Path,
    real: &Path,
    target_version: Option<&str>,
) -> Option<(&'static str, String)> {
    if let Some((pnpm_home, package, _)) = pnpm_global_package(app_id, launcher, real) {
        let pnpm = manager_executable_near(launcher, "pnpm")
            .or_else(|| find_manager_in_dir(&pnpm_home, "pnpm"))?;
        let allow_packages = pnpm_allow_build_packages(package);
        let mut allow_build = String::new();
        if !allow_packages.is_empty() {
            if let Some(version) = probe_pnpm_version(&pnpm).await {
                if pnpm_supports_allow_build(&version) {
                    for entry in allow_packages {
                        allow_build.push_str(&format!(" --allow-build={entry}"));
                    }
                }
            }
        }
        let target = format!("{package}@{}", target_version.unwrap_or("latest"));
        let action_args = format!("add -g{allow_build} {}", quote_target(&target));
        return Some((
            "pnpm",
            render_pnpm_global_command(&pnpm_home, launcher.parent()?, &pnpm, &action_args)?,
        ));
    }
    if let Some((bun_root, package, _)) = bun_global_package(app_id, launcher, real) {
        let bun = manager_executable_near(launcher, "bun")?;
        let trust = if matches!(
            app_id,
            "claude" | "grok" | "mcode" | "opencode" | "openclaw"
        ) {
            " --trust"
        } else {
            ""
        };
        let target = format!("{package}@{}", target_version.unwrap_or("latest"));
        let action_args = format!("add -g{trust} {}", quote_target(&target));
        return Some(("bun", render_bun_global_command(&bun_root, &bun, &action_args)?));
    }
    if let Some((yarn_global_dir, package, _)) = yarn_global_package(app_id, launcher, real) {
        let yarn = manager_executable_near(launcher, "yarn")?;
        let target = format!("{package}@{}", target_version.unwrap_or("latest"));
        let action_args = format!("global add {}", quote_target(&target));
        return Some((
            "yarn",
            render_yarn_global_command(&yarn_global_dir, launcher, &yarn, &action_args)?,
        ));
    }
    if let Some((vp_bin_dir, _, package, _)) = vite_global_package(app_id, launcher, real) {
        let target = format!("{package}@{}", target_version.unwrap_or("latest"));
        let action_args = format!("install -g {}", quote_target(&target));
        return Some(("vite", render_vite_global_command(&vp_bin_dir, &action_args)?));
    }
    let (prefix, manifest) = npm_global_package(app_id, launcher, real)?;
    let name = manifest.get("name")?.as_str()?;
    let package = npm_package_candidates(app_id)
        .into_iter()
        .find(|candidate| *candidate == name)?;
    if app_id == "openclaw" {
        return Some(("npm", openclaw_update_command(launcher, target_version)?));
    }
    let npm = manager_executable_near(launcher, "npm")?;
    let target = format!("{package}@{}", target_version.unwrap_or("latest"));
    let args = npm_install_args(app_id, package);
    #[cfg(windows)]
    let command = format!(
        "{} install -g --prefix {} --engine-strict --include=optional {target}{args}",
        win_quote_path_for_batch(windows_shell_compatible_path(&npm).to_str()?),
        win_quote_path_for_batch(windows_shell_compatible_path(&prefix).to_str()?),
    );
    #[cfg(not(windows))]
    let command = format!(
        "PATH={}:\"$PATH\" {} install -g --prefix {} --engine-strict --include=optional {}{args}",
        shell_single_quote(npm.parent()?.to_str()?),
        shell_single_quote(npm.to_str()?),
        shell_single_quote(prefix.to_str()?),
        shell_single_quote(&target),
    );
    Some(("npm", command))
}

pub(crate) async fn selected_tool_update_command(
    app_id: &str,
    launcher: &Path,
    real: &Path,
    target_version: Option<&str>,
    _local_version: Option<&str>,
) -> Option<(&'static str, String)> {
    #[cfg(windows)]
    if let Some(app) = scoop_shim_app(launcher.to_str()?) {
        return Some(("scoop", scoop_update_command(launcher.to_str()?, &app)?));
    }
    if is_brew_managed_path(real) {
        let install = homebrew_installation(real)?;
        let greedy = if app_id == "agy"
            && install.kind == "cask"
            && install.token == "antigravity-cli"
        {
            " --greedy"
        } else {
            ""
        };
        #[cfg(windows)]
        let brew_q = win_quote_path_for_batch(
            windows_shell_compatible_path(&install.brew).to_str()?,
        );
        #[cfg(not(windows))]
        let brew_q = shell_single_quote(install.brew.to_str()?);
        return Some((
            "homebrew",
            format!(
                "{brew_q} upgrade --{}{greedy} {}",
                install.kind,
                quote_target(&install.token),
            ),
        ));
    }
    if app_id == "omp" && is_omp_standalone_install(launcher, real) {
        return Some(("curl", omp_native_update_command(launcher)?));
    }
    if app_id == "codex" && is_standalone_codex(launcher, real) {
        return Some((script_source(), codex_installer_update_command(launcher, real)?));
    }
    if is_standard_curl_install(app_id, real) {
        return match app_id {
            "claude" => Some((script_source(), official_update_command("claude", launcher)?)),
            "opencode" => {
                #[cfg(not(windows))]
                {
                    Some((
                        "curl",
                        format!("{} upgrade --method curl", shell_single_quote(launcher.to_str()?)),
                    ))
                }
                #[cfg(windows)]
                {
                    None
                }
            }
            _ => None,
        };
    }
    if matches!(app_id, "hermes" | "agy") {
        return Some((script_source(), official_update_command(app_id, launcher)?));
    }
    if app_id == "qoder"
        && !normalized_lower(real).contains("/node_modules/")
        && is_native_executable(real)
    {
        return Some((script_source(), official_update_command(app_id, launcher)?));
    }
    if app_id == "grok"
        && !normalized_lower(real).contains("/node_modules/")
        && is_native_executable(real)
    {
        let update = official_update_command(app_id, launcher)?;
        #[cfg(not(windows))]
        let update = format!("{}{update}", npm_scripts_env_prefix("@xai-official/grok"));
        return Some((script_source(), update));
    }

    let package_command =
        package_manager_update_command(app_id, launcher, real, target_version).await;
    if prefers_official_update(app_id) {
        let skip = matches!(infer_install_source(launcher), "pnpm" | "bun")
            || pnpm_global_package(app_id, launcher, real).is_some()
            || bun_global_package(app_id, launcher, real).is_some();
        if !skip {
            if let Some(update) = official_update_command(app_id, launcher) {
                #[cfg(not(windows))]
                let update = {
                    let mut update = update;
                    let real_lower = normalized_lower(real);
                    let npm_scripts_package = match app_id {
                        "claude" => Some("@anthropic-ai/claude-code".to_string()),
                        "opencode" if !real_lower.contains("/.bun/") => {
                            npm_package_for_version(app_id, _local_version).map(str::to_string)
                        }
                        _ => None,
                    };
                    if let Some(package) = npm_scripts_package {
                        if real_lower.contains(&format!("/node_modules/{package}/")) {
                            update = format!("{}{update}", npm_scripts_env_prefix(&package));
                        }
                    }
                    update
                };
                let command = match package_command {
                    Some((_, fallback)) => {
                        #[cfg(windows)]
                        {
                            format!("{update} || call {fallback}")
                        }
                        #[cfg(not(windows))]
                        {
                            format!("{update} || {fallback}")
                        }
                    }
                    None => update,
                };
                return Some((script_source(), command));
            }
        }
    }
    package_command
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdatePlan {
    pub app_id: String,
    pub path: String,
    pub real_path: String,
    pub version: Option<String>,
    pub target_version: Option<String>,
    pub source: String,
    pub command: String,
}

pub(crate) async fn plan_update(
    app_id: &str,
    path: &str,
    local_version: Option<&str>,
    target_version: Option<&str>,
) -> Result<AppUpdatePlan, String> {
    if let Some(target) = target_version {
        if target.is_empty()
            || !target
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+'))
        {
            return Err("目标版本号格式无效。".to_string());
        }
    }
    let launcher = Path::new(path);
    let real = std::fs::canonicalize(launcher).unwrap_or_else(|_| launcher.to_path_buf());
    if local_version.is_some_and(version_is_prerelease)
        && !target_version.is_some_and(version_is_prerelease)
    {
        return Err("当前是预发布版本，不会自动切换到稳定版；请按原渠道手动升级。".to_string());
    }
    let (source, command) = if let Some(manager) = verified_volta_manager(launcher) {
        if local_version.is_some_and(version_is_prerelease) {
            return Err("Volta 安装不支持自动升级预发布版本。".to_string());
        }
        let package = npm_package_for_version(app_id, local_version)
            .ok_or_else(|| format!("{app_id} 没有对应的 npm 包，无法通过 Volta 升级。"))?;
        let command = render_volta_update_command(package, &manager)
            .ok_or_else(|| "无法生成 Volta 升级命令。".to_string())?;
        ("volta".to_string(), command)
    } else {
        let (source, command) =
            selected_tool_update_command(app_id, launcher, &real, target_version, local_version)
                .await
                .ok_or_else(|| {
                    "无法识别该副本的安装方式，请使用原来的安装渠道手动升级。".to_string()
                })?;
        (source.to_string(), command)
    };
    Ok(AppUpdatePlan {
        app_id: app_id.to_string(),
        path: path.to_string(),
        real_path: real.to_string_lossy().into_owned(),
        version: local_version.map(str::to_string),
        target_version: target_version.map(str::to_string),
        source,
        command,
    })
}

/// 执行一条已生成的 shell / 批处理命令。Windows 写入临时 `.bat`（UTF-8）再 `cmd /D /C`，
/// 避免 `cmd /C` 直接解析嵌套引号、`&&` 与 `||` 时的转义问题。
pub(crate) async fn run_shell_command(
    command: &str,
    timeout: std::time::Duration,
) -> Result<std::process::Output, String> {
    #[cfg(windows)]
    {
        use std::io::Write;
        let line = windows_wrap_batch_command(command);
        let script = format!("@echo off\r\nchcp 65001 >nul\r\n{line}\r\n");
        let mut file = tempfile::Builder::new()
            .suffix(".bat")
            .tempfile()
            .map_err(|error| format!("无法创建临时脚本：{error}"))?;
        file.write_all(script.as_bytes())
            .map_err(|error| format!("无法写入临时脚本：{error}"))?;
        file.flush().ok();
        let path = file.path().to_path_buf();
        let mut cmd = hidden("cmd");
        cmd.args(["/D", "/C"]).arg(&path);
        let output = app_manager::run_with_timeout(&mut cmd, timeout)
            .await
            .map_err(|error| format!("无法运行命令：{error}"))?;
        drop(file);
        Ok(output)
    }
    #[cfg(not(windows))]
    {
        let mut cmd = hidden("sh");
        cmd.args(["-lc", command]);
        app_manager::run_with_timeout(&mut cmd, timeout)
            .await
            .map_err(|error| format!("无法运行命令：{error}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(windows))]
    #[test]
    fn shell_single_quote_escapes_embedded_quotes() {
        assert_eq!(shell_single_quote("a'b"), "'a'\"'\"'b'");
    }

    #[test]
    fn pnpm_allow_build_detection_matches_minimum_version() {
        assert!(pnpm_supports_allow_build("10.4.0"));
        assert!(!pnpm_supports_allow_build("10.3.9"));
        assert!(!pnpm_supports_allow_build("unknown"));
    }

    #[test]
    fn npm_install_args_keep_required_flags() {
        assert!(npm_install_args("claude", "@anthropic-ai/claude-code")
            .contains("--allow-scripts=@anthropic-ai/claude-code"));
        assert_eq!(npm_install_args("codex", "@openai/codex"), "");
    }

    #[cfg(windows)]
    #[test]
    fn batch_path_quoting_escapes_percent_for_call() {
        let quoted = win_quote_path_for_batch(r"C:\100% real\claude.cmd");
        assert!(quoted.starts_with('"') && quoted.ends_with('"'));
        assert!(quoted.contains("100%%%%"));
        assert_eq!(
            win_quote_path_for_batch(r"C:\plain\tool.exe"),
            r"C:\plain\tool.exe"
        );
    }

    #[tokio::test]
    async fn plan_update_rejects_invalid_target_versions() {
        let error = plan_update("claude", r"C:\missing\claude.exe", None, Some("1.0.0;calc"))
            .await
            .unwrap_err();
        assert!(error.contains("目标版本号格式无效"), "{error}");
    }
}
