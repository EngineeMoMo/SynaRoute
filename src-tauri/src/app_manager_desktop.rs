//! 桌面应用：Windows、macOS、Linux 各自从哪里认出它，版本从哪里读。
//!
//! Windows 有两种装法，要分开查：应用商店 / MSIX 包不在卸载列表里，安装目录名又带着版本号，
//! 只能按包的系列名问系统；普通安装器看卸载列表，再看默认目录。
//!
//! 只有 `store_package` 和 `uninstall_entries` 两个系统查询分系统编译，其余规则在哪台机器上都能测。

use std::path::{Path, PathBuf};

use super::{same_path, Installation};
use crate::app_manager_catalog::{current_platform, Platform};
use crate::app_manager_window::Launch;

/// 一个应用的桌面版在三个系统上怎么认。
struct DesktopRule {
    app: &'static str,
    /// Windows 应用商店 / MSIX 包：系列名，和包里主应用的 id。两者合起来就是启动用的标识。
    store: Option<(&'static str, &'static str)>,
    /// Windows 普通安装器：卸载列表里的产品名，主程序是「产品名.exe」。
    setup: Option<&'static str>,
    /// macOS：应用名；光看名字不够时，再核对 bundle id。
    bundles: &'static [(&'static str, Option<&'static str>)],
    /// Linux：软件包的名字，和它装的文件。文件都在才算装了，第一个是启动文件。
    linux: Option<(&'static str, &'static [&'static str])>,
}

const RULES: [DesktopRule; 4] = [
    DesktopRule {
        app: "claude-desktop",
        store: Some(("Claude_pzs8sxrjxfjjc", "Claude")),
        setup: Some("Claude"),
        bundles: &[("Claude.app", None)],
        linux: Some(("claude-desktop", &["usr/bin/claude-desktop"])),
    },
    // Codex 桌面版现在的程序名是 ChatGPT，容易和别的应用混，所以每个系统都只认它自己的标识：
    // Windows 只认包的系列名；macOS 的 ChatGPT.app 要核对 bundle id，普通的 ChatGPT 应用不是它；
    // Linux 上别的工具也会装 `chatgpt` 命令，要连安装包里的主程序一起看。
    DesktopRule {
        app: "codex",
        store: Some(("OpenAI.Codex_2p2nqsd0c76g0", "App")),
        setup: None,
        bundles: &[("ChatGPT.app", Some("com.openai.codex")), ("Codex.app", None)],
        linux: Some(("chatgpt", &["usr/bin/chatgpt", "usr/lib/chatgpt/ChatGPT"])),
    },
    DesktopRule { app: "workbuddy", store: None, setup: Some("WorkBuddy"), bundles: &[("WorkBuddy.app", None)], linux: None },
    DesktopRule { app: "zcode", store: None, setup: Some("ZCode"), bundles: &[("ZCode.app", None)], linux: None },
];

/// 这个应用装在本机的全部桌面版；没有桌面版的应用返回空。
pub(super) fn find(app_id: &str) -> Vec<Installation> {
    let Some(rule) = RULES.iter().find(|rule| rule.app == app_id) else {
        return Vec::new();
    };
    match current_platform() {
        Platform::Windows => windows(rule, store_package, uninstall_entries, default_exes),
        Platform::Macos => {
            let mut dirs = vec![PathBuf::from("/Applications")];
            dirs.extend(dirs::home_dir().map(|home| home.join("Applications")));
            macos(rule, &dirs)
        }
        Platform::Linux => linux(rule, Path::new("/"), rpm_version).into_iter().collect(),
    }
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

/// 三个来源由调用方传进来，所以这套规则不依赖本机装了什么，在哪台机器上都能测。
fn windows(
    rule: &DesktopRule,
    store_package: impl Fn(&str) -> Option<(String, PathBuf)>,
    uninstall_entries: impl Fn() -> Vec<UninstallEntry>,
    default_exes: impl Fn(&str) -> Vec<PathBuf>,
) -> Vec<Installation> {
    let mut found = Vec::new();
    if let Some((family, app)) = rule.store {
        found.extend(store_package(family).map(|(full_name, dir)| from_store(&full_name, dir, family, app)));
    }
    if let Some(product) = rule.setup {
        found.extend(from_uninstall_list(&uninstall_entries(), product));
        // 默认目录只在系统里查不到任何登记时才看：卸载后留下的旧文件不能多算成一处安装。
        if found.is_empty() {
            found.extend(
                default_exes(product)
                    .into_iter()
                    .find(|exe| exe.is_file())
                    .map(|path| Installation { path, launch: Launch::Window, version: None }),
            );
        }
    }
    found
}

/// 当前用户装着的这个系列的包：(完整包名, 安装目录)。
#[cfg(windows)]
fn store_package(family: &str) -> Option<(String, PathBuf)> {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS};
    use windows::Win32::Storage::Packaging::Appx::{GetPackagePathByFullName, GetPackagesByPackageFamily};

    let family = HSTRING::from(family);
    let (mut count, mut len) = (0, 0);
    // SAFETY: 不传缓冲区，只问需要多大；一个包都没有时返回成功、数量为 0。
    let status = unsafe { GetPackagesByPackageFamily(&family, &mut count, None, &mut len, PWSTR::null()) };
    if status != ERROR_INSUFFICIENT_BUFFER {
        return None;
    }
    let mut names = vec![PWSTR::null(); count as usize];
    let mut text = vec![0u16; len as usize];
    // SAFETY: 两个缓冲区的大小就是上一次调用给的 count 和 len，调用期间都活着。
    let status = unsafe {
        GetPackagesByPackageFamily(&family, &mut count, Some(names.as_mut_ptr()), &mut len, PWSTR(text.as_mut_ptr()))
    };
    if status != ERROR_SUCCESS {
        return None;
    }
    // SAFETY: 调用成功后，names 里的指针都指向 text 中以 NUL 结尾的包名。
    let full_name = unsafe { names.first()?.to_string() }.ok()?;

    let mut path = vec![0u16; 1024];
    let mut len = path.len() as u32;
    // SAFETY: len 就是 path 的容量；写回的长度包含结尾的 NUL。
    let status = unsafe { GetPackagePathByFullName(&HSTRING::from(&full_name), &mut len, PWSTR(path.as_mut_ptr())) };
    if status != ERROR_SUCCESS {
        return None;
    }
    path.truncate((len as usize).saturating_sub(1));
    Some((full_name, PathBuf::from(String::from_utf16(&path).ok()?)))
}

#[cfg(not(windows))]
fn store_package(_family: &str) -> Option<(String, PathBuf)> {
    None
}

/// 完整包名是「名字_版本_架构_资源_发布者」。版本固定四段，末段留给商店、通常是 0，不显示。
fn from_store(full_name: &str, dir: PathBuf, family: &str, app: &str) -> Installation {
    let version = full_name.split('_').nth(1);
    Installation {
        path: dir,
        launch: Launch::StoreApp(format!("{family}!{app}")),
        version: version.map(|version| version.strip_suffix(".0").unwrap_or(version).to_string()),
    }
}

pub(super) struct UninstallEntry {
    pub display_name: String,
    pub display_version: Option<String>,
    pub display_icon: Option<String>,
    pub install_location: Option<String>,
    pub uninstall_string: Option<String>,
}

#[cfg(windows)]
pub(super) fn uninstall_entries() -> Vec<UninstallEntry> {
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

#[cfg(not(windows))]
fn uninstall_entries() -> Vec<UninstallEntry> {
    Vec::new()
}

fn from_uninstall_list(entries: &[UninstallEntry], product: &str) -> Vec<Installation> {
    let exe_name = format!("{product}.exe");
    let mut found: Vec<Installation> = Vec::new();
    for entry in entries.iter().filter(|entry| display_name_matches(&entry.display_name, product)) {
        let Some(path) = entry_candidates(entry, &exe_name).into_iter().find(|exe| exe.is_file()) else {
            continue;
        };
        // 同一处安装可能在用户和系统两份列表里各登记一次。
        if !found.iter().any(|known| same_path(&known.path, &path)) {
            found.push(Installation { path, launch: Launch::Window, version: entry.display_version.clone() });
        }
    }
    found
}

/// 卸载列表里的显示名是不是这个应用：产品名本身，或后面只跟 Desktop / 版本号。
pub(super) fn display_name_matches(display_name: &str, product_name: &str) -> bool {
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

fn uninstaller_dir(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    let exe = match trimmed.strip_prefix('"') {
        Some(rest) => rest.split_once('"')?.0,
        None => trimmed.split_whitespace().next()?,
    };
    Path::new(exe).parent().map(Path::to_path_buf)
}

pub(super) fn entry_candidates(entry: &UninstallEntry, exe_name: &str) -> Vec<PathBuf> {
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

fn default_exes(product: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let exe_name = format!("{product}.exe");
    if let Some(local) = dirs::data_local_dir() {
        out.push(local.join("Programs").join(product).join(&exe_name));
        out.push(local.join(product).join(&exe_name));
        if product == "Claude" {
            out.push(local.join("AnthropicClaude").join("claude.exe"));
        }
    }
    for key in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(root) = std::env::var_os(key).filter(|value| !value.is_empty()) {
            out.push(PathBuf::from(root).join(product).join(&exe_name));
        }
    }
    out
}

// ---------------------------------------------------------------------------
// macOS
// ---------------------------------------------------------------------------

fn macos(rule: &DesktopRule, application_dirs: &[PathBuf]) -> Vec<Installation> {
    let mut found = Vec::new();
    for (name, bundle_id) in rule.bundles {
        for dir in application_dirs {
            let path = dir.join(name);
            // 二进制格式的 plist 读不出字段：版本显示未知，要核对 bundle id 的则不认。
            let Ok(plist) = std::fs::read(path.join("Contents/Info.plist")) else { continue };
            let plist = String::from_utf8_lossy(&plist);
            if bundle_id.is_some() && plist_string(&plist, "CFBundleIdentifier") != *bundle_id {
                continue;
            }
            let version = plist_string(&plist, "CFBundleShortVersionString").map(str::to_string);
            found.push(Installation { path, launch: Launch::Window, version });
        }
    }
    found
}

fn plist_string<'a>(plist: &'a str, key: &str) -> Option<&'a str> {
    let (_, rest) = plist.split_once(&format!("<key>{key}</key>"))?;
    let (value, _) = rest.split_once("<string>")?.1.split_once("</string>")?;
    Some(value.trim()).filter(|value| !value.is_empty())
}

// ---------------------------------------------------------------------------
// Linux
// ---------------------------------------------------------------------------

fn linux(rule: &DesktopRule, root: &Path, rpm_version: impl Fn(&str) -> Option<String>) -> Option<Installation> {
    let (package, files) = rule.linux?;
    let files: Vec<PathBuf> = files.iter().map(|file| root.join(file)).collect();
    let launcher = files.first().filter(|_| files.iter().all(|file| file.is_file()))?;
    let version = deb_version(root, package).or_else(|| rpm_version(package));
    Some(Installation { path: launcher.clone(), launch: Launch::Window, version })
}

/// Debian 和 Ubuntu 登记在一个文件里，一段一个包。卸载过的也可能留着一段，要看状态。
fn deb_version(root: &Path, package: &str) -> Option<String> {
    let records = std::fs::read(root.join("var/lib/dpkg/status")).ok()?;
    String::from_utf8_lossy(&records).split("\n\n").find_map(|record| {
        let field = |name: &str| record.lines().find_map(|line| line.strip_prefix(name)?.strip_prefix(": "));
        let installed = field("Package")? == package && field("Status")?.ends_with(" installed");
        field("Version").filter(|_| installed).map(str::to_string)
    })
}

/// Fedora 一系登记在数据库里，只能问 rpm。别的系统上没有这个命令，或者答不上来。
fn rpm_version(package: &str) -> Option<String> {
    let mut rpm = crate::proc::environment::Environment::now().command("rpm");
    let output = rpm.args(["-q", "--qf", "%{VERSION}\n", package]).as_std_mut().output().ok()?;
    let version = String::from_utf8_lossy(&output.stdout).lines().next()?.to_string();
    output.status.success().then_some(version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager_catalog::{AppKind, APPS};

    fn rule(app: &str) -> &'static DesktopRule {
        RULES.iter().find(|rule| rule.app == app).unwrap()
    }

    fn write(path: &Path, text: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    fn found(copies: &[Installation]) -> Vec<(PathBuf, Option<&str>)> {
        copies.iter().map(|copy| (copy.path.clone(), copy.version.as_deref())).collect()
    }

    #[test]
    fn every_desktop_app_in_the_catalog_has_a_rule() {
        for app in APPS.iter().filter(|app| app.kind == AppKind::Desktop) {
            assert_eq!(rule(app.id).setup, Some(app.binary), "{}", app.id);
            assert!(!rule(app.id).bundles.is_empty(), "{}", app.id);
        }
        for rule in &RULES {
            assert!(APPS.iter().any(|app| app.id == rule.app), "{}", rule.app);
        }
        assert!(find("gemini").is_empty());
    }

    // -- Windows --

    #[test]
    fn a_store_package_gives_version_and_launch_id() {
        for (app, full_name, version, id) in [
            ("claude-desktop", "Claude_20.3155.1.0_x64__pzs8sxrjxfjjc", "20.3155.1", "Claude_pzs8sxrjxfjjc!Claude"),
            ("codex", "OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0", "26.1218.6710", "OpenAI.Codex_2p2nqsd0c76g0!App"),
            ("codex", "OpenAI.Codex_26.0.0.7_arm64__2p2nqsd0c76g0", "26.0.0.7", "OpenAI.Codex_2p2nqsd0c76g0!App"),
        ] {
            let (family, main_app) = rule(app).store.unwrap();
            let copy = from_store(full_name, PathBuf::from("store").join(full_name), family, main_app);
            assert_eq!(copy.version.as_deref(), Some(version));
            assert_eq!(copy.launch, Launch::StoreApp(id.to_string()));
            assert!(copy.path.ends_with(full_name));
        }
    }

    /// 系统登记表里这个用户装着的包：(系列名, 安装目录)。它不经过查询接口，可以拿来对账。
    #[cfg(windows)]
    fn registered_packages() -> Vec<(String, PathBuf)> {
        let packages = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
            .open_subkey(r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages");
        packages.iter().flat_map(|packages| {
            packages.enum_keys().flatten().filter_map(|name| {
                let dir: String = packages.open_subkey(&name).ok()?.get_value("PackageRootFolder").ok()?;
                let [title, _, _, _, publisher] = name.split('_').collect::<Vec<_>>()[..] else { return None };
                Some((format!("{title}_{publisher}"), PathBuf::from(dir)))
            })
        }).collect()
    }

    #[cfg(windows)]
    #[test]
    fn the_system_reports_packages_registered_for_this_user() {
        let registered = registered_packages();
        let reported = |(family, dir): &(String, PathBuf)| store_package(family).is_some_and(|(_, path)| same_path(&path, dir));
        assert!(registered.is_empty() || registered.iter().any(reported), "{registered:?}");
        assert!(store_package("SynaRoute.NotInstalled_0000000000000").is_none());
    }

    /// 系统说这个用户装了 Claude Desktop 或 Codex，列表里就必须有它。
    /// 两个都没装的机器上这条什么都不验证；那时靠 clippy：`find` 没接进列表就是没人用的函数。
    #[cfg(windows)]
    #[test]
    fn a_client_registered_with_the_system_is_on_the_list() {
        let registered = registered_packages();
        for rule in &RULES {
            let Some((family, _)) = rule.store else { continue };
            let dirs: Vec<&PathBuf> = registered.iter().filter(|(name, _)| name == family).map(|(_, dir)| dir).collect();
            let def = APPS.iter().find(|app| app.id == rule.app).unwrap();
            let listed = super::super::find_installations(def, &[]);
            assert!(
                dirs.is_empty() || listed.iter().any(|copy| dirs.iter().any(|dir| same_path(&copy.path, dir))),
                "{} 装在 {dirs:?}，列表里却是 {:?}",
                rule.app,
                found(&listed)
            );
        }
    }

    #[test]
    fn windows_adds_up_store_and_setup_copies_and_only_then_tries_default_folders() {
        let tmp = tempfile::tempdir().unwrap();
        let [setup, leftover] = ["setup", "leftover"].map(|name| tmp.path().join(name).join("Claude.exe"));
        for exe in [&setup, &leftover] {
            write(exe, "");
        }
        let package = "Claude_1.2.3.0_x64__pzs8sxrjxfjjc";
        let store = tmp.path().join(package);
        for (in_store, registered, expected) in [
            (true, true, vec![(store.clone(), Some("1.2.3")), (setup.clone(), Some("1.2.0"))]),
            (true, false, vec![(store.clone(), Some("1.2.3"))]),
            (false, true, vec![(setup.clone(), Some("1.2.0"))]),
            (false, false, vec![(leftover.clone(), None)]),
        ] {
            let copies = windows(
                rule("claude-desktop"),
                |family| (in_store && family == "Claude_pzs8sxrjxfjjc").then(|| (package.to_string(), store.clone())),
                || registered.then(|| entry("Claude", "1.2.0", setup.parent().unwrap())).into_iter().collect(),
                |product| ["gone", "leftover"].map(|dir| tmp.path().join(dir).join(format!("{product}.exe"))).into(),
            );
            assert_eq!(found(&copies), expected, "商店包 {in_store}，安装器登记 {registered}");
        }
    }

    fn entry(name: &str, version: &str, dir: &Path) -> UninstallEntry {
        UninstallEntry {
            display_name: name.into(),
            display_version: Some(version.into()),
            display_icon: None,
            install_location: Some(dir.to_string_lossy().into_owned()),
            uninstall_string: None,
        }
    }

    #[test]
    fn the_uninstall_list_gives_each_location_once() {
        let tmp = tempfile::tempdir().unwrap();
        let [user, system, removed] = ["user", "system", "removed"].map(|name| tmp.path().join(name));
        for dir in [&user, &system] {
            write(&dir.join("Claude.exe"), "");
        }
        let entries = [
            entry("Claude", "1.2.0", &user),
            entry("Claude Code", "9.9.9", &system),
            entry("Claude 1.2.0", "1.2.0", &user),
            entry("Claude", "0.9.0", &removed),
            entry("Claude", "1.1.0", &system),
        ];
        assert_eq!(
            found(&from_uninstall_list(&entries, "Claude")),
            [(user.join("Claude.exe"), Some("1.2.0")), (system.join("Claude.exe"), Some("1.1.0"))]
        );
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

    // -- macOS --

    fn write_bundle(dir: &Path, name: &str, id: &str, version: &str) -> PathBuf {
        let bundle = dir.join(name);
        write(
            &bundle.join("Contents/Info.plist"),
            &format!(
                "<plist><dict>\n<key>CFBundleIdentifier</key>\n<string>{id}</string>\n\
                 <key>CFBundleShortVersionString</key>\n<string>{version}</string>\n</dict></plist>"
            ),
        );
        bundle
    }

    #[test]
    fn macos_finds_apps_for_everyone_and_for_this_user() {
        let tmp = tempfile::tempdir().unwrap();
        let [shared, own] = ["Applications", "me/Applications"].map(|name| tmp.path().join(name));
        let claude = write_bundle(&shared, "Claude.app", "com.anthropic.claudefordesktop", "1.2.3");
        let zcode = write_bundle(&own, "ZCode.app", "any", "3.11.2");
        let dirs = [shared, own];
        assert_eq!(found(&macos(rule("claude-desktop"), &dirs)), [(claude, Some("1.2.3"))]);
        assert_eq!(found(&macos(rule("zcode"), &dirs)), [(zcode, Some("3.11.2"))]);
        assert!(macos(rule("workbuddy"), &dirs).is_empty());
    }

    #[test]
    fn macos_tells_codex_from_the_ordinary_chatgpt_app() {
        let tmp = tempfile::tempdir().unwrap();
        let dirs = [tmp.path().to_path_buf()];
        let chatgpt = write_bundle(tmp.path(), "ChatGPT.app", "com.openai.chat", "1.2026.1");
        assert!(macos(rule("codex"), &dirs).is_empty());
        write_bundle(tmp.path(), "ChatGPT.app", "com.openai.codex", "26.1218.1");
        let older = write_bundle(tmp.path(), "Codex.app", "com.openai.codex", "26.422.1");
        assert_eq!(
            found(&macos(rule("codex"), &dirs)),
            [(chatgpt, Some("26.1218.1")), (older, Some("26.422.1"))]
        );
    }

    // -- Linux --

    fn not_asked(package: &str) -> Option<String> {
        panic!("不该去问 rpm：{package}")
    }

    #[test]
    fn linux_needs_every_file_of_the_package() {
        let tmp = tempfile::tempdir().unwrap();
        let find = |app| linux(rule(app), tmp.path(), |_| None);
        let launcher = tmp.path().join("usr/bin/chatgpt");
        write(&launcher, "");
        assert!(find("codex").is_none(), "别的工具也会装 chatgpt 命令");
        write(&tmp.path().join("usr/lib/chatgpt/ChatGPT"), "");
        assert_eq!(found(&[find("codex").unwrap()]), [(launcher, None)]);
        assert!(find("claude-desktop").is_none());
        write(&tmp.path().join("usr/bin/claude-desktop"), "");
        assert!(find("claude-desktop").is_some());
        assert!(find("zcode").is_none(), "没有 Linux 版的应用不能算装了");
    }

    /// 两个官方源里登记的样子：名字、版本都照抄。
    #[test]
    fn linux_reads_the_version_from_the_package_records() {
        let tmp = tempfile::tempdir().unwrap();
        for file in ["usr/bin/chatgpt", "usr/lib/chatgpt/ChatGPT", "usr/bin/claude-desktop"] {
            write(&tmp.path().join(file), "");
        }
        let version = |app, rpm: fn(&str) -> Option<String>| linux(rule(app), tmp.path(), rpm).unwrap().version;
        // Fedora 上没有 Debian 的登记文件。
        let rpm = |package: &str| (package == "chatgpt").then(|| "26.1218.51550".to_string());
        assert_eq!(version("codex", rpm).as_deref(), Some("26.1218.51550"));
        assert_eq!(version("claude-desktop", rpm), None);

        write(
            &tmp.path().join("var/lib/dpkg/status"),
            "Package: chatgpt-notes\nStatus: install ok installed\nVersion: 1.0\n\n\
             Package: claude-desktop\nStatus: install ok installed\nPriority: optional\nDescription: Desktop application for Claude.ai\n\
             \x20Version: 9.9.9\nMaintainer: Anthropic PBC\nVersion: 20.3155.1\n\n\
             Package: chatgpt\nStatus: deinstall ok config-files\nVersion: 26.1120.50957\n",
        );
        assert_eq!(version("claude-desktop", not_asked).as_deref(), Some("20.3155.1"));
        // 卸载后留下的那一段不算。
        assert_eq!(version("codex", |_| None), None);
    }
}
