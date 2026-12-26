//! 「应用」页的安装来源识别：识别安装来源并校验包管理器归属。
//!
//! 对齐 CC Switch 的 `tool_lifecycle_command.rs` / `tool_discovery.rs`：
//! - 只对确认归属的全局包执行包管理器升级，不把原生安装误当 npm 包另装一份；
//! - 支持 Homebrew / Scoop / Volta / npm / pnpm / bun / yarn / Vite+ 的归属校验。

use std::path::{Path, PathBuf};

use crate::app_manager::parse_version;
use crate::app_manager_plan_command::openclaw::release_in_use;
use crate::app_manager_updates::npm_package_candidates;
use crate::proc::environment::Environment;
#[cfg(windows)]
use crate::app_manager_plan_command::win_quote_path_for_batch;

pub(crate) fn parent_dir(path: &str) -> String {
    match path.rfind(['\\', '/']) {
        Some(index) if index > 0 => path[..index].to_string(),
        _ => String::new(),
    }
}

pub(crate) fn normalized_lower(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").to_ascii_lowercase()
}

fn has_nvm_version_segment(normalized: &str) -> bool {
    let mut rest = normalized;
    while let Some(index) = rest.find("/nvm/v") {
        let after = &rest[index + "/nvm/v".len()..];
        if after.starts_with(|c: char| c.is_ascii_digit()) {
            return true;
        }
        rest = &rest[index + 1..];
    }
    false
}

/// 按路径归类安装来源（与 CC Switch 的 `infer_install_source` 一致）。
pub(crate) fn infer_install_source(path: &Path) -> &'static str {
    let normalized = normalized_lower(path);
    if normalized.contains("/.nvm/")
        || normalized.contains("/appdata/roaming/nvm/")
        || has_nvm_version_segment(&normalized)
    {
        "nvm"
    } else if normalized.contains("/homebrew/")
        || normalized.contains("/cellar/")
        || normalized.contains("/caskroom/")
    {
        "homebrew"
    } else if normalized.contains("/.volta/") || normalized.contains("/volta/") {
        "volta"
    } else if normalized.contains("fnm_multishells") {
        "fnm"
    } else if normalized.contains("/mise/") {
        "mise"
    } else if normalized.contains("/.bun/") {
        "bun"
    } else if normalized.contains("/pnpm/") {
        "pnpm"
    } else if normalized.contains("/scoop/") {
        "scoop"
    } else if normalized.contains("/microsoft/winget/packages/")
        || normalized.contains("/microsoft/winget/links/")
    {
        "winget"
    } else if normalized.contains("/chocolatey/bin/") || normalized.contains("/chocolatey/lib/") {
        "choco"
    } else if normalized.contains("/nix/store/") || normalized.contains("/.nix-profile/") {
        "nix"
    } else if normalized.contains("/library/python")
        || normalized.contains("/scripts/")
        || normalized.contains("/site-packages/")
    {
        "pip"
    } else {
        "system"
    }
}

/// 读取文件头判断是不是原生可执行文件（PE / ELF / Mach-O）。
pub(crate) fn is_native_executable(path: &Path) -> bool {
    use std::io::Read;
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut magic = [0u8; 4];
    let read = file.read(&mut magic).unwrap_or(0);
    if read >= 2 && &magic[..2] == b"MZ" {
        return true;
    }
    if read >= 4
        && (&magic == b"\x7fELF"
            || magic == [0xcf, 0xfa, 0xed, 0xfe]
            || magic == [0xfe, 0xed, 0xfa, 0xcf]
            || magic == [0xca, 0xfe, 0xba, 0xbe])
    {
        return true;
    }
    false
}

// ---------------------------------------------------------------------------
// 原生安装识别
// ---------------------------------------------------------------------------

pub(crate) fn is_standalone_codex(launcher: &Path, real: &Path) -> bool {
    let normalized_real = normalized_lower(real);
    if normalized_real.contains("/packages/standalone/") {
        return true;
    }
    normalized_lower(launcher).contains("/programs/openai/codex/bin/")
}

/// 官方 curl / PowerShell 安装脚本的固定落点。
pub(crate) fn is_standard_curl_install(app_id: &str, real: &Path) -> bool {
    let Some(home) = dirs::home_dir() else {
        return false;
    };
    match app_id {
        "claude" => {
            let in_versions = real.parent().is_some_and(|dir| {
                home.join(".local/share/claude/versions")
                    .canonicalize()
                    .is_ok_and(|versions| versions == dir)
            });
            if in_versions {
                return true;
            }
            #[cfg(windows)]
            {
                if !is_native_executable(real) {
                    return false;
                }
                let home_bin = home.join(".local/bin/claude.exe");
                if home_bin.canonicalize().ok().as_deref() == Some(real) {
                    return true;
                }
                dirs::data_local_dir()
                    .map(|dir| dir.join("Programs/claude/claude.exe"))
                    .and_then(|path| path.canonicalize().ok())
                    .is_some_and(|path| path == real)
            }
            #[cfg(not(windows))]
            {
                false
            }
        }
        "opencode" => {
            let bin_name = if cfg!(windows) { "opencode.exe" } else { "opencode" };
            home.join(".opencode/bin")
                .join(bin_name)
                .canonicalize()
                .is_ok_and(|entry| entry == real)
        }
        _ => false,
    }
}

fn omp_managed_path(path: &Path) -> bool {
    let normalized = normalized_lower(path);
    let distro_owned = (path.starts_with("/usr") && !path.starts_with("/usr/local"))
        || ["/bin", "/sbin", "/lib", "/lib64"]
            .iter()
            .any(|root| path.starts_with(root));
    distro_owned
        || path.with_extension("shim").is_file()
        || path.with_extension("bunx").is_file()
        || matches!(
            infer_install_source(path),
            "npm" | "pnpm" | "bun" | "mise" | "volta" | "nvm" | "fnm" | "nix" | "scoop"
        )
        || [
            "/node_modules/",
            "/cellar/",
            "/caskroom/",
            "/nix/store/",
            "/.bun/",
            "/.volta/",
            "/.local/share/mise/",
            "/.local/share/pnpm/",
        ]
        .iter()
        .any(|marker| normalized.contains(marker))
}

pub(crate) fn is_omp_standalone_install(launcher: &Path, real: &Path) -> bool {
    if !launcher.is_absolute()
        || !launcher.file_name().is_some_and(|name| {
            name.eq_ignore_ascii_case("omp") || name.eq_ignore_ascii_case("omp.exe")
        })
        || !is_native_executable(real)
        || launcher.canonicalize().ok().as_deref() != Some(real)
        || omp_managed_path(real)
    {
        return false;
    }
    let mut path = launcher.to_path_buf();
    for _ in 0..16 {
        if omp_managed_path(&path) {
            return false;
        }
        let Some(parent) = path.parent() else {
            return true;
        };
        if parent == path {
            return true;
        }
        let Ok(target) = std::fs::read_link(parent) else {
            return true;
        };
        path = if target.is_absolute() {
            target.join(path.strip_prefix(parent).unwrap_or(Path::new("")))
        } else {
            parent.join(target).join(path.strip_prefix(parent).unwrap_or(Path::new("")))
        };
    }
    false
}

// ---------------------------------------------------------------------------
// Volta / Homebrew / Scoop
// ---------------------------------------------------------------------------

/// Volta 装的每个程序，启动文件都由它来写。确实是它写的，就返回它的主程序。
pub(crate) fn verified_volta_manager(launcher: &Path) -> Option<PathBuf> {
    let bin = launcher.parent()?;
    if !bin.file_name()?.to_str()?.eq_ignore_ascii_case("bin") || !launcher.is_file() {
        return None;
    }
    // Volta 2 在 Windows 上写的是脚本，内容都一样；它的主程序在另一个文件夹里，那个文件夹登记在 PATH 里。
    #[cfg(windows)]
    if shim_text_lower(launcher).is_some_and(|text| text.lines().any(|line| line.trim() == "volta run %~n0 %*")) {
        return manager_executable_near(launcher, "volta");
    }
    #[cfg(windows)]
    let names = ("volta.exe", "volta-shim.exe");
    #[cfg(not(windows))]
    let names = ("volta", "volta-shim");
    let real = std::fs::canonicalize(launcher).ok()?;
    let mut manager_dirs = vec![bin.to_path_buf()];
    if real.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.eq_ignore_ascii_case(names.1)) {
        if let Some(parent) = real.parent() {
            manager_dirs.push(parent.to_path_buf());
        }
    }
    #[cfg(windows)]
    manager_dirs.extend(Environment::now().var("ProgramFiles").map(|dir| dir.join("Volta")));
    for dir in manager_dirs {
        let manager = dir.join(names.0);
        let shim = dir.join(names.1);
        if !manager.is_file() || !shim.is_file() {
            continue;
        }
        let same_target = std::fs::canonicalize(&shim).ok().as_ref() == Some(&real);
        let same_contents = std::fs::metadata(launcher)
            .ok()
            .filter(|meta| meta.is_file() && meta.len() <= 32 * 1024)
            .and_then(|_| std::fs::read(launcher).ok())
            .zip(std::fs::read(&shim).ok())
            .is_some_and(|(left, right)| !left.is_empty() && left == right);
        if same_target || same_contents {
            return Some(manager);
        }
    }
    None
}

/// 启动文件所在的 Volta 文件夹。没设 `VOLTA_HOME` 时，各个系统的默认位置不一样，所以不去猜。
pub(crate) fn volta_home(launcher: &Path) -> Option<&Path> {
    launcher.parent()?.parent()
}

/// Volta 记着每个命令来自哪个包、是哪个版本。返回包名和整份记录。
pub(crate) fn volta_record(app_id: &str, launcher: &Path) -> Option<(&'static str, serde_json::Value)> {
    let record = format!("tools/user/bins/{}.json", launcher.file_stem()?.to_str()?);
    let record = install_json(&volta_home(launcher)?.join(record))?;
    let name = record.get("package")?.as_str()?;
    let package = npm_package_candidates(app_id).into_iter().find(|candidate| *candidate == name)?;
    Some((package, record))
}

pub(crate) struct HomebrewInstallation {
    pub brew: PathBuf,
    pub kind: &'static str,
    pub token: String,
    /// 每个版本一个文件夹，例如 `Cellar/codebuddy-code/2.192.0_1`。
    pub version: Option<String>,
}

fn brew_token_from_path(real: &str, marker: &str) -> Option<String> {
    let mut segments = real.split(['/', '\\']);
    while let Some(segment) = segments.next() {
        if segment.eq_ignore_ascii_case(marker) {
            return segments
                .next()
                .filter(|token| {
                    token
                        .as_bytes()
                        .first()
                        .is_some_and(u8::is_ascii_alphanumeric)
                        && token
                            .bytes()
                            .all(|ch| ch.is_ascii_alphanumeric() || b"-.+_@".contains(&ch))
                })
                .map(str::to_owned);
        }
    }
    None
}

pub(crate) fn is_brew_managed_path(real: &Path) -> bool {
    let text = real.to_string_lossy();
    brew_token_from_path(&text, "Cellar").is_some()
        || brew_token_from_path(&text, "Caskroom").is_some()
}

pub(crate) fn homebrew_installation(real: &Path) -> Option<HomebrewInstallation> {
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
    let text = real.to_string_lossy();
    let token = if kind == "cask" {
        brew_token_from_path(&text, "Caskroom")?
    } else {
        brew_token_from_path(&text, "Cellar")?
    };
    let brew = directory.parent()?.join("bin/brew");
    let folder = real.strip_prefix(directory).ok()?.iter().nth(1)?.to_string_lossy();
    brew.is_file().then_some(HomebrewInstallation {
        brew,
        kind,
        token,
        version: parse_version(&folder),
    })
}

#[cfg(windows)]
fn sibling_bin_with_ext(bin_path: &str, exe: &str, exts: &[&str]) -> Option<String> {
    let dir = parent_dir(bin_path);
    if dir.is_empty() {
        return None;
    }
    for ext in exts {
        let candidate = Path::new(&dir).join(format!("{exe}.{ext}"));
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().into_owned());
        }
    }
    None
}

fn scoop_app_from_shim_text(text: &str) -> Option<String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let target = text.lines().find_map(|line| {
        let (key, value) = line.split_once('=')?;
        if !key.trim().eq_ignore_ascii_case("path") {
            return None;
        }
        let value = value.trim().trim_matches('"');
        (!value.is_empty()).then(|| value.to_string())
    })?;
    let normalized = target.replace('\\', "/").to_ascii_lowercase();
    let rest = normalized.split("/apps/").nth(1)?;
    let app = rest.split('/').next()?;
    (!app.is_empty()).then(|| app.to_string())
}

#[cfg(windows)]
pub(crate) fn scoop_shim_app(bin_path: &str) -> Option<String> {
    let stem = Path::new(bin_path)
        .file_stem()?
        .to_string_lossy()
        .to_ascii_lowercase();
    let shim = sibling_bin_with_ext(bin_path, &stem, &["shim"])?;
    scoop_app_from_shim_text(&std::fs::read_to_string(shim).ok()?)
}

#[cfg(windows)]
pub(crate) fn scoop_update_command(bin_path: &str, app: &str) -> Option<String> {
    let scoop = sibling_bin_with_ext(bin_path, "scoop", &["cmd", "exe"])?;
    Some(format!("{} update {app}", win_quote_path_for_batch(&scoop)))
}

// ---------------------------------------------------------------------------
// 全局包归属校验：只认 package.json / 启动器 / 依赖声明三方一致的安装
// ---------------------------------------------------------------------------

/// 安装清单读到多大为止。OpenClaw 的 package.json 有 160 KB（多半是 scripts 和 exports），
/// 读不到就等于认不出它是哪个包管理器装的。
const MANIFEST_LIMIT: u64 = 1024 * 1024;

fn install_json(path: &Path) -> Option<serde_json::Value> {
    use std::io::Read;
    let metadata = std::fs::metadata(path).ok()?;
    if !metadata.is_file() || metadata.len() > MANIFEST_LIMIT {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(MANIFEST_LIMIT + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= MANIFEST_LIMIT as usize)
        .then(|| serde_json::from_slice(&bytes).ok())
        .flatten()
}

fn read_bounded_launcher_text(launcher: &Path) -> Option<String> {
    use std::io::Read;
    const LIMIT: u64 = 32 * 1024;
    if !std::fs::metadata(launcher).is_ok_and(|meta| meta.is_file() && meta.len() <= LIMIT)
        || is_native_executable(launcher)
    {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(launcher)
        .ok()?
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= LIMIT as usize)
        .then(|| String::from_utf8(bytes).ok())
        .flatten()
}

fn shim_text_lower(launcher: &Path) -> Option<String> {
    read_bounded_launcher_text(launcher).map(|text| text.replace('\\', "/").to_ascii_lowercase())
}

pub(crate) fn find_manager_in_dir(dir: &Path, manager: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let names = [
        format!("{manager}.cmd"),
        format!("{manager}.exe"),
        format!("{manager}.bat"),
        manager.to_string(),
    ];
    #[cfg(not(windows))]
    let names = [manager.to_string()];
    names
        .iter()
        .map(|name| dir.join(name))
        .find(|path| path.is_file())
}

pub(crate) fn manager_executable_near(launcher: &Path, manager: &str) -> Option<PathBuf> {
    if let Some(dir) = launcher.parent() {
        if let Some(found) = find_manager_in_dir(dir, manager) {
            return Some(found);
        }
    }
    Environment::now().path().iter().find_map(|dir| find_manager_in_dir(dir, manager))
}

/// 包管理器装的一个包：正在用的那一版放在哪里，里面登记了什么。
pub(crate) struct Package {
    pub directory: PathBuf,
    pub manifest: serde_json::Value,
}

/// 名字要对得上。OpenClaw 可能已经转到它自己下载的那一版，这时以那一版的为准。
fn package_in(directory: &Path, name: &str) -> Option<Package> {
    let registered = |directory: PathBuf| {
        install_json(&directory.join("package.json"))
            .filter(|manifest| manifest.get("name").and_then(|value| value.as_str()) == Some(name))
            .map(|manifest| Package { directory, manifest })
    };
    let package = registered(directory.to_path_buf())?;
    let in_use = (name == "openclaw").then(|| release_in_use(directory)).flatten();
    Some(in_use.and_then(registered).unwrap_or(package))
}

/// 全局 npm 安装：`<prefix>/{lib/,}node_modules/<pkg>` 的 package.json 名字对得上，
/// 且启动器确实指向该包（POSIX 看真身、Windows 看 `.cmd` shim 内容）。
pub(crate) fn npm_global_package(
    app_id: &str,
    launcher: &Path,
    real: &Path,
) -> Option<(PathBuf, Package)> {
    let bin = launcher.parent()?;
    let prefix = if cfg!(windows) {
        if bin.file_name().is_some_and(|name| name == ".bin") {
            return None;
        }
        bin.to_path_buf()
    } else {
        if bin.file_name()? != "bin" {
            return None;
        }
        bin.parent()?.to_path_buf()
    };
    let modules = prefix.join(if cfg!(windows) {
        "node_modules"
    } else {
        "lib/node_modules"
    });
    let shim = if cfg!(windows) {
        shim_text_lower(launcher)
    } else {
        None
    };
    let mut owners = npm_package_candidates(app_id).into_iter().filter_map(|package| {
        let directory = std::fs::canonicalize(modules.join(package)).ok()?;
        let found = package_in(&directory, package)?;
        let package_lower = package.to_ascii_lowercase();
        let owns = real.starts_with(&directory)
            || shim
                .as_ref()
                .is_some_and(|text| text.contains(&format!("node_modules/{package_lower}/")));
        owns.then_some(found)
    });
    let package = owners.next()?;
    owners.next().is_none().then_some((prefix, package))
}

fn collect_pnpm_layout_dirs(root: &Path, include_root: bool) -> Vec<(PathBuf, PathBuf)> {
    let mut dirs = Vec::new();
    if include_root {
        dirs.push((root.to_path_buf(), root.to_path_buf()));
    }
    if let Ok(entries) = std::fs::read_dir(root.join("global")) {
        for entry in entries.take(16).flatten() {
            if !entry.path().is_dir() {
                continue;
            }
            let version_dir = entry.path();
            dirs.push((root.to_path_buf(), version_dir.clone()));
            if let Ok(sub_entries) = std::fs::read_dir(&version_dir) {
                for sub in sub_entries.take(128).flatten() {
                    if sub.path().is_dir() {
                        dirs.push((root.to_path_buf(), sub.path()));
                    }
                }
            }
        }
    }
    dirs
}

pub(crate) fn pnpm_global_package(
    app_id: &str,
    launcher: &Path,
    real: &Path,
) -> Option<(PathBuf, &'static str, Package)> {
    let bin = launcher.parent()?;
    let mut layout_dirs = Vec::new();
    if bin
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("bin"))
    {
        if let Some(parent) = bin.parent() {
            layout_dirs.extend(collect_pnpm_layout_dirs(parent, false));
        }
    }
    layout_dirs.extend(collect_pnpm_layout_dirs(bin, true));
    let launcher_text = shim_text_lower(launcher);
    let mut seen = std::collections::HashSet::new();
    let mut owners = Vec::new();
    for (root, layout_dir) in layout_dirs {
        let Some(project) = install_json(&layout_dir.join("package.json")) else {
            continue;
        };
        let modules = layout_dir.join("node_modules");
        let rel_prefix = layout_dir
            .strip_prefix(&root)
            .ok()
            .filter(|rel| !rel.as_os_str().is_empty())
            .map(|rel| {
                let mut text = rel.to_string_lossy().replace('\\', "/").to_ascii_lowercase();
                if !text.ends_with('/') {
                    text.push('/');
                }
                text
            })
            .unwrap_or_default();
        for package in npm_package_candidates(app_id) {
            if project.get("dependencies").and_then(|deps| deps.get(package)).is_none() {
                continue;
            }
            let Some(directory) = modules.join(package).canonicalize().ok() else {
                continue;
            };
            let Some(found) = package_in(&directory, package) else {
                continue;
            };
            let package_lower = package.to_ascii_lowercase();
            let package_plus = package_lower.replace('/', "+");
            let owns = real.starts_with(&directory)
                || launcher_text.as_ref().is_some_and(|text| {
                    text.contains(&format!("{rel_prefix}node_modules/{package_lower}/"))
                        || text.contains(&format!("{rel_prefix}node_modules/.pnpm/{package_plus}@"))
                        || text.contains(&format!("{rel_prefix}.pnpm/{package_plus}@"))
                });
            if owns && seen.insert((root.clone(), package, directory)) {
                owners.push((root.clone(), package, found));
            }
        }
    }
    let mut iter = owners.into_iter();
    let only = iter.next()?;
    iter.next().is_none().then_some(only)
}

pub(crate) fn bun_global_package(
    app_id: &str,
    launcher: &Path,
    real: &Path,
) -> Option<(PathBuf, &'static str, Package)> {
    let bin = launcher.parent()?;
    if !bin
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("bin"))
    {
        return None;
    }
    let bun_root = bin.parent()?;
    let global_dir = bun_root.join("install").join("global");
    let project = install_json(&global_dir.join("package.json"))?;
    let modules = global_dir.join("node_modules");
    let windows_bun_shim = cfg!(windows)
        && bin.join("bun.exe").is_file()
        && launcher
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"));
    let mut owners = npm_package_candidates(app_id).into_iter().filter_map(|package| {
        project.get("dependencies")?.get(package)?;
        let directory = modules.join(package).canonicalize().ok()?;
        let found = package_in(&directory, package)?;
        let owns = real.starts_with(&directory)
            || (windows_bun_shim && found.manifest.get("bin").is_some());
        owns.then_some((package, found))
    });
    let (package, found) = owners.next()?;
    owners
        .next()
        .is_none()
        .then(|| (bun_root.to_path_buf(), package, found))
}

fn yarn_default_global_dir() -> PathBuf {
    #[cfg(windows)]
    let (data, as_root) = (dirs::data_local_dir().map(|root| root.join("Yarn/Data")), false);
    #[cfg(unix)]
    let (data, as_root) = (
        Environment::now().var("XDG_DATA_HOME").map(|root| root.join("yarn")),
        unsafe { libc::getuid() } == 0,
    );
    yarn_global_dir(data, dirs::home_dir().unwrap_or_default(), as_root)
}

/// 照 Yarn 1 自己的规则。用 root 运行时，它不用 root 自己的主目录。
fn yarn_global_dir(data: Option<PathBuf>, home: PathBuf, as_root: bool) -> PathBuf {
    let home = if as_root { PathBuf::from("/usr/local/share") } else { home };
    data.unwrap_or_else(|| home.join(".config/yarn")).join("global")
}

fn yarn_cmd_points_to_package(
    launcher: &Path,
    package_dir: &Path,
    manifest: &serde_json::Value,
) -> bool {
    if !launcher
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("cmd"))
    {
        return false;
    }
    let Some(bin) = manifest.get("bin").and_then(|bins| {
        bins.get("qodercli")
            .or_else(|| bins.as_object().and_then(|map| map.values().next()))
            .and_then(|bin| bin.as_str())
            .or_else(|| bins.as_str())
    }) else {
        return false;
    };
    let Some(target) = package_dir
        .join(bin)
        .canonicalize()
        .ok()
        .filter(|target| target.starts_with(package_dir))
    else {
        return false;
    };
    let Some(parent) = launcher.parent() else {
        return false;
    };
    let Some(text) = read_bounded_launcher_text(launcher) else {
        return false;
    };
    let script = text.replace('\\', "/");
    script.split('"').skip(1).step_by(2).any(|quoted| {
        let quoted = quoted.replace('\\', "/");
        let relative = quoted
            .strip_prefix("%~dp0/")
            .or_else(|| quoted.strip_prefix("%dp0%/"));
        relative
            .filter(|relative| !relative.contains('%'))
            .is_some_and(|relative| {
                parent.join(relative).canonicalize().ok().as_ref() == Some(&target)
            })
    })
}

pub(crate) fn yarn_global_package(
    app_id: &str,
    launcher: &Path,
    real: &Path,
) -> Option<(PathBuf, &'static str, Package)> {
    let global = Environment::now().var("YARN_GLOBAL_FOLDER").unwrap_or_else(yarn_default_global_dir);
    if !global.is_absolute() || !global.join("yarn.lock").is_file() {
        return None;
    }
    let project = install_json(&global.join("package.json"))?;
    let mut owners = npm_package_candidates(app_id).into_iter().filter_map(|package| {
        project.get("dependencies")?.get(package)?;
        let directory = global.join("node_modules").join(package).canonicalize().ok()?;
        let found = package_in(&directory, package)?;
        let owns = real.starts_with(&directory)
            || yarn_cmd_points_to_package(launcher, &directory, &found.manifest);
        owns.then_some((package, found))
    });
    let (package, found) = owners.next()?;
    owners
        .next()
        .is_none()
        .then_some((global, package, found))
}

fn vite_global_dirs(launcher: &Path) -> Option<(PathBuf, PathBuf)> {
    let home = dirs::home_dir()?;
    let environment = Environment::now();
    if let Some(root) = environment.var("VP_HOME").filter(|root| root.is_absolute()) {
        return Some((root.join("bin"), root));
    }
    if std::fs::symlink_metadata(home.join(".vite-plus/current")).is_ok() {
        let root = home.join(".vite-plus");
        return Some((root.join("bin"), root));
    }
    if let (Some(bin), Some(data)) = (
        environment.var("VP_BIN_DIR"),
        environment.var("VP_DATA_DIR"),
    ) {
        if bin.is_absolute() && data.is_absolute() {
            return Some((bin, data));
        }
    }
    let bin = launcher.parent()?;
    let root = bin.parent()?;
    if root.join(".vp-owned").exists() {
        return Some((bin.to_path_buf(), root.to_path_buf()));
    }
    let data = environment
        .var("XDG_DATA_HOME")
        .filter(|path| path.is_absolute())
        .unwrap_or_else(|| home.join(".local/share"))
        .join("vite-plus");
    Some((data.join("bin"), data))
}

pub(crate) fn vite_global_package(
    app_id: &str,
    launcher: &Path,
    real: &Path,
) -> Option<(PathBuf, PathBuf, &'static str, Package)> {
    let (bin, data) = vite_global_dirs(launcher)?;
    if launcher.parent()?.canonicalize().ok()? != bin.canonicalize().ok()? {
        return None;
    }
    if !["vp", "vp.exe"]
        .iter()
        .any(|name| bin.join(name).canonicalize().ok().as_deref() == Some(real))
    {
        return None;
    }
    let receipt = install_json(&data.join("bins").join(format!("{app_id}.json")))?;
    let package_name = receipt.get("package")?.as_str()?;
    if receipt.get("name")?.as_str()? != app_id || receipt.get("source")?.as_str()? != "vp" {
        return None;
    }
    let package = npm_package_candidates(app_id)
        .into_iter()
        .find(|expected| *expected == package_name)?;
    let version = receipt.get("version")?.as_str()?;
    let store = data.join("packages").join(package).canonicalize().ok()?;
    for entry in std::fs::read_dir(&store).ok()?.take(64).flatten() {
        if !entry.file_type().ok()?.is_dir() {
            continue;
        }
        let Some(directory) = entry
            .path()
            .join("lib/node_modules")
            .join(package)
            .canonicalize()
            .ok()
            .filter(|directory| directory.starts_with(&store))
        else {
            continue;
        };
        let Some(manifest) = install_json(&directory.join("package.json")) else {
            continue;
        };
        if manifest.get("name").and_then(|value| value.as_str()) == Some(package)
            && manifest.get("version").and_then(|value| value.as_str()) == Some(version)
        {
            return Some((bin, data, package, Package { directory, manifest }));
        }
    }
    None
}

pub(crate) fn global_node_package(app_id: &str, launcher: &Path, real: &Path) -> Option<Package> {
    npm_global_package(app_id, launcher, real)
        .map(|(_, package)| package)
        .or_else(|| pnpm_global_package(app_id, launcher, real).map(|(_, _, package)| package))
        .or_else(|| bun_global_package(app_id, launcher, real).map(|(_, _, package)| package))
        .or_else(|| yarn_global_package(app_id, launcher, real).map(|(_, _, package)| package))
        .or_else(|| vite_global_package(app_id, launcher, real).map(|(_, _, _, package)| package))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// 照 Volta 2 的样子装一个命令，返回它的启动文件。主程序由调用方放进 `bin`。
    pub(crate) fn volta_copy(home: &Path, command: &str, package: &str) -> PathBuf {
        let [bin, records] = ["bin", "tools/user/bins"].map(|folder| home.join(folder));
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::create_dir_all(&records).unwrap();
        let record = format!(r#"{{"name":"{command}","package":"{package}","version":"1.0.0","manager":"Npm"}}"#);
        std::fs::write(records.join(format!("{command}.json")), record).unwrap();
        #[cfg(windows)]
        {
            let launcher = bin.join(format!("{command}.cmd"));
            std::fs::write(&launcher, "@echo off\nvolta run %~n0 %*\n").unwrap();
            launcher
        }
        #[cfg(unix)]
        {
            std::fs::write(bin.join("volta-shim"), "shim").unwrap();
            std::os::unix::fs::symlink(bin.join("volta-shim"), bin.join(command)).unwrap();
            bin.join(command)
        }
    }

    /// 找错了文件夹，用 Yarn 装的那一份就认不出是谁装的，不能升级，也不能卸载。
    #[test]
    fn yarn_keeps_its_packages_where_its_own_rules_say() {
        let folder = |data: Option<&str>, as_root| yarn_global_dir(data.map(PathBuf::from), "/home/a".into(), as_root);
        assert_eq!(folder(None, false), Path::new("/home/a/.config/yarn/global"));
        assert_eq!(folder(Some("/data/yarn"), false), Path::new("/data/yarn/global"));
        assert_eq!(folder(None, true), Path::new("/usr/local/share/.config/yarn/global"));
    }
}
