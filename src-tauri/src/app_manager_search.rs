//! 命令行客户端去哪些文件夹里找：Windows、macOS、Linux 各一份清单。
//!
//! 不能只看 PATH：从开始菜单、访达或桌面启动的程序拿不到 shell 里追加的那一段，而 npm、nvm、
//! pnpm、bun 和各家安装脚本恰好都是往那一段里加。
//!
//! 清单只看传进来的 [`Env`]，所以三个系统的规则在任何一台机器上都能测。

use std::path::{Path, PathBuf};

use super::{hidden, run_with_timeout, same_path, VERSION_TIMEOUT};
use crate::app_manager_catalog::{current_platform, Platform};
use crate::proc::environment::Environment;

/// 环境里和查找有关的部分。
pub(super) struct Env<'a> {
    pub home: Option<&'a Path>,
    /// 已经拆开的 PATH。
    pub path: &'a [PathBuf],
    /// 读一个环境变量；没设和设成空串都是 None。
    pub var: &'a dyn Fn(&str) -> Option<PathBuf>,
}

impl Env<'_> {
    fn in_home(&self, dirs: &[&str]) -> Vec<PathBuf> {
        self.home.map_or_else(Vec::new, |home| dirs.iter().map(|dir| home.join(dir)).collect())
    }

    /// `$名字/子目录`；子目录写空串就是变量指的那个文件夹本身。
    fn in_var(&self, name: &str, dirs: &[&str]) -> Vec<PathBuf> {
        (self.var)(name).map_or_else(Vec::new, |root| {
            dirs.iter().map(|dir| if dir.is_empty() { root.clone() } else { root.join(dir) }).collect()
        })
    }

    /// 三个系统落点相同的那些：各家安装脚本在用户目录下的固定位置，和能用环境变量改的位置。
    fn shared(&self) -> Vec<PathBuf> {
        let mut out = self.in_home(&[
            ".local/bin",
            ".pnpm-global",
            ".yarn/bin",
            ".bun/bin",
            ".volta/bin",
            ".cargo/bin",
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
            "bin",
        ]);
        for (name, dirs) in [
            ("PNPM_HOME", &["", "bin"][..]),
            ("VOLTA_HOME", &["bin"]),
            ("BUN_INSTALL", &["bin"]),
            ("GROK_BIN_DIR", &[""]),
            ("GROK_HOME", &["bin"]),
            ("KIMI_INSTALL_DIR", &["bin"]),
            ("QODER_CONFIG_DIR", &["bin"]),
            ("OPENCODE_INSTALL_DIR", &[""]),
            ("XDG_BIN_DIR", &[""]),
            ("PI_CODING_AGENT_DIR", &["bin"]),
        ] {
            out.extend(self.in_var(name, dirs));
        }
        out
    }
}

/// 当前这台机器上要查的文件夹，先查到的排前面。
pub(crate) async fn dirs() -> Vec<PathBuf> {
    let platform = current_platform();
    let mut out = {
        let home = dirs::home_dir();
        let environment = Environment::now();
        let var = |name: &str| environment.var(name);
        for_platform(platform, &Env { home: home.as_deref(), path: &environment.path(), var: &var })
    };
    // npm 自己报的 prefix 最权威，但 npm 可能不在 PATH 上，取不到不影响其它目录。
    out.extend(npm_prefix().await.map(|prefix| npm_launcher_dir(platform, prefix)));
    tidy(out)
}

/// 去重，并把分隔符换成这个系统自己的。清单里写的都是 `/`，在 Windows 上原样显示会两种斜杠混着。
fn tidy(dirs: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::with_capacity(dirs.len());
    for dir in dirs {
        let dir: PathBuf = merged_sbin(&dir).unwrap_or(dir).components().collect();
        if !out.iter().any(|known| same_path(known, &dir)) {
            out.push(dir);
        }
    }
    out
}

/// Arch、Fedora 这些系统把 `sbin` 并进了 `bin`，只留下一个链接。从链接找到的也按 `bin` 算：
/// 认是谁装的，要看文件夹叫什么。真有单独的 `sbin` 时不动。
fn merged_sbin(dir: &Path) -> Option<PathBuf> {
    let real = (cfg!(unix) && dir.ends_with("sbin")).then(|| std::fs::canonicalize(dir).ok()).flatten()?;
    real.ends_with("bin").then_some(real)
}

fn for_platform(platform: Platform, env: &Env) -> Vec<PathBuf> {
    match platform {
        Platform::Windows => windows(env),
        Platform::Macos => macos(env),
        Platform::Linux => linux(env),
    }
}

fn windows(env: &Env) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = env.path.iter().filter(|dir| !is_store_alias_dir(dir)).cloned().collect();
    out.extend(env.shared());
    out.extend(env.in_home(&[".npm-global", "scoop/shims"]));
    out.extend(env.in_var("APPDATA", &["npm", "fnm/aliases/default"]));
    for nvm in env.in_var("APPDATA", &["nvm"]) {
        push_nvm_windows_versions(&nvm, &mut out);
    }
    out.extend(env.in_var(
        "LOCALAPPDATA",
        &[
            "pnpm",
            "pnpm/bin",
            "Volta/bin",
            "Yarn/bin",
            "mise/shims",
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
        ],
    ));
    out.extend(env.in_var("FNM_DIR", &["aliases/default"]));
    out.extend(env.in_var("MCODE_INSTALL_DIR", &[""]));
    out.extend(env.in_var("SCOOP", &["shims"]));
    out.extend(env.in_var("SCOOP_GLOBAL", &["shims"]));
    out.extend(env.in_var("ProgramData", &["scoop/shims", "chocolatey/bin"]));
    for name in ["NVM_HOME", "NVM_SYMLINK", "NVM_DIR"] {
        out.extend(env.in_var(name, &["", ".shim", ".nodejs"]));
        if let Some(root) = (env.var)(name) {
            push_nvm_windows_versions(&root, &mut out);
            if let Some(parent) = root.parent() {
                push_nvm_windows_versions(parent, &mut out);
            }
        }
    }
    out.extend(env.in_var("ProgramFiles", &["nodejs", "WinGet/Links"]));
    out
}

fn macos(env: &Env) -> Vec<PathBuf> {
    let mut out = unix(env);
    out.extend(env.in_home(&["Library/pnpm", "Library/Application Support/fnm/aliases/default/bin"]));
    out.extend(env.in_var("MACPORTS_PREFIX", &["bin"]));
    out.extend(["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"].map(PathBuf::from));
    out
}

fn linux(env: &Env) -> Vec<PathBuf> {
    let mut out = unix(env);
    out.extend(env.in_home(&[".local/share/pnpm"]));
    out.extend(["/usr/local/bin", "/usr/bin", "/home/linuxbrew/.linuxbrew/bin"].map(PathBuf::from));
    out
}

/// macOS 和 Linux 相同的部分。
fn unix(env: &Env) -> Vec<PathBuf> {
    let mut out = env.path.to_vec();
    out.extend(env.shared());
    out.extend(env.in_home(&[
        ".npm-global/bin",
        "n/bin",
        ".nix-profile/bin",
        ".local/share/mise/shims",
        ".local/share/fnm/aliases/default/bin",
    ]));
    out.extend(env.in_var("FNM_DIR", &["aliases/default/bin"]));
    out.extend(env.in_var("MCODE_INSTALL_DIR", &["bin"]));
    out.extend(env.in_var("HOMEBREW_PREFIX", &["bin"]));
    out.extend(nvm_versions(env));
    // NIX_PROFILES 用空格分隔，不是冒号。
    if let Some(profiles) = (env.var)("NIX_PROFILES") {
        out.extend(profiles.to_string_lossy().split_whitespace().map(|profile| Path::new(profile).join("bin")));
    }
    out
}

/// macOS / Linux 的 nvm：每个 Node 版本装在 `versions/node/v*`，全局包的启动文件在各自的 `bin` 里。
/// 图形界面启动的程序拿不到 nvm 设的 PATH，只能自己列。新版本排前面。
fn nvm_versions(env: &Env) -> Vec<PathBuf> {
    let Some(root) = (env.var)("NVM_DIR").or_else(|| env.home.map(|home| home.join(".nvm"))) else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(root.join("versions/node")) else {
        return Vec::new();
    };
    let mut versions: Vec<(Vec<u64>, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let version = name.strip_prefix('v')?.split('.').map(|part| part.parse().ok()).collect::<Option<_>>()?;
            Some((version, entry.path().join("bin")))
        })
        .collect();
    versions.sort_by(|a, b| b.0.cmp(&a.0));
    versions.into_iter().map(|(_, bin)| bin).collect()
}

fn push_nvm_windows_versions(root: &Path, out: &mut Vec<PathBuf>) {
    for base in [root.to_path_buf(), root.join("installs")] {
        let Ok(entries) = std::fs::read_dir(&base) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && entry.file_name().to_string_lossy().starts_with('v') {
                out.push(path.join("node_global"));
                out.push(path.join("bin"));
                out.push(path);
            }
        }
    }
}

/// 这个文件夹里是商店应用的 0 字节别名，不是安装；商店应用由 `desktop` 按包名查。
fn is_store_alias_dir(dir: &Path) -> bool {
    let normalized = dir.to_string_lossy().replace('/', "\\").to_ascii_lowercase();
    normalized.trim_end_matches('\\').ends_with("\\microsoft\\windowsapps")
}

/// npm 把全局命令的启动文件放哪：Windows 直接放 prefix 下，macOS / Linux 放 prefix 的 `bin` 里。
fn npm_launcher_dir(platform: Platform, prefix: PathBuf) -> PathBuf {
    match platform {
        Platform::Windows => prefix,
        Platform::Macos | Platform::Linux => prefix.join("bin"),
    }
}

async fn npm_prefix() -> Option<PathBuf> {
    let mut npm = hidden(if cfg!(windows) { "npm.cmd" } else { "npm" });
    npm.args(["config", "get", "prefix"]);
    let output = run_with_timeout(&mut npm, VERSION_TIMEOUT).await.ok()?;
    let prefix = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (output.status.success() && !prefix.is_empty() && prefix != "undefined").then(|| PathBuf::from(prefix))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 三个系统都拿到同一份「什么变量都设了」的环境：清单串了系统，断言才看得出来。
    fn dirs_on(platform: Platform, home: &Path, path: &[&str]) -> Vec<PathBuf> {
        let path: Vec<PathBuf> = path.iter().map(PathBuf::from).collect();
        let var = |name: &str| {
            Some(PathBuf::from(match name {
                "APPDATA" => "E:/roaming",
                "LOCALAPPDATA" => "E:/local",
                "ProgramFiles" => "E:/programs",
                "ProgramData" => "E:/shared",
                "BUN_INSTALL" => "/custom/bun",
                "FNM_DIR" => "/custom/fnm",
                "MCODE_INSTALL_DIR" => "/custom/mcode",
                "GROK_HOME" => "/custom/grok",
                "HOMEBREW_PREFIX" => "/custom/brew",
                "NIX_PROFILES" => "/nix/default /nix/user",
                _ => return None,
            }))
        };
        for_platform(platform, &Env { home: Some(home), path: &path, var: &var })
    }

    fn assert_dirs(found: &[PathBuf], present: &[&str], absent: &[&str]) {
        for dir in present {
            assert!(found.contains(&PathBuf::from(dir)), "缺少 {dir}：{found:#?}");
        }
        for dir in absent {
            assert!(!found.contains(&PathBuf::from(dir)), "不该有 {dir}");
        }
    }

    #[test]
    fn windows_searches_windows_locations_only() {
        let found = dirs_on(
            Platform::Windows,
            Path::new("E:/home"),
            &["E:/on-path", "E:/local/Microsoft/WindowsApps", r"E:\local\Microsoft\WindowsApps\"],
        );
        assert_eq!(found[0], Path::new("E:/on-path"));
        assert_dirs(
            &found,
            &[
                "E:/home/.local/bin",
                "E:/home/.npm-global",
                "E:/home/scoop/shims",
                "E:/roaming/npm",
                "E:/local/Programs/OpenAI/Codex/bin",
                "E:/local/Microsoft/WinGet/Links",
                "E:/shared/chocolatey/bin",
                "E:/programs/nodejs",
                "/custom/bun/bin",
                "/custom/fnm/aliases/default",
                "/custom/mcode",
                "/custom/grok/bin",
            ],
            &[
                "E:/local/Microsoft/WindowsApps",
                "C:/Program Files/nodejs",
                "E:/home/.npm-global/bin",
                "E:/home/.nix-profile/bin",
                "E:/home/Library/pnpm",
                "/custom/brew/bin",
                "/custom/mcode/bin",
                "/nix/default/bin",
                "/usr/bin",
                "/usr/local/bin",
                "/opt/homebrew/bin",
            ],
        );
    }

    #[test]
    fn macos_searches_macos_locations_only() {
        let found = dirs_on(Platform::Macos, Path::new("/Users/me"), &["/on-path"]);
        assert_eq!(found[0], Path::new("/on-path"));
        assert_dirs(
            &found,
            &[
                "/Users/me/.local/bin",
                "/Users/me/.npm-global/bin",
                "/Users/me/Library/pnpm",
                "/Users/me/Library/Application Support/fnm/aliases/default/bin",
                "/custom/bun/bin",
                "/custom/fnm/aliases/default/bin",
                "/custom/mcode/bin",
                "/custom/grok/bin",
                "/custom/brew/bin",
                "/nix/default/bin",
                "/nix/user/bin",
                "/opt/homebrew/bin",
                "/usr/local/bin",
                "/opt/local/bin",
            ],
            &[
                "/Users/me/.npm-global",
                "/Users/me/.local/share/pnpm",
                "/Users/me/scoop/shims",
                "/home/linuxbrew/.linuxbrew/bin",
                "/custom/mcode",
                "E:/roaming/npm",
                "E:/local/Programs/OpenAI/Codex/bin",
                "E:/programs/nodejs",
            ],
        );
    }

    #[test]
    fn linux_searches_linux_locations_only() {
        let found = dirs_on(Platform::Linux, Path::new("/home/me"), &["/on-path"]);
        assert_eq!(found[0], Path::new("/on-path"));
        assert_dirs(
            &found,
            &[
                "/home/me/.local/bin",
                "/home/me/.npm-global/bin",
                "/home/me/.local/share/pnpm",
                "/home/me/.local/share/mise/shims",
                "/custom/fnm/aliases/default/bin",
                "/custom/mcode/bin",
                "/custom/grok/bin",
                "/nix/user/bin",
                "/usr/local/bin",
                "/usr/bin",
                "/home/linuxbrew/.linuxbrew/bin",
            ],
            &[
                "/home/me/Library/pnpm",
                "/home/me/scoop/shims",
                "/opt/homebrew/bin",
                "/opt/local/bin",
                "/custom/mcode",
                "E:/roaming/npm",
                "E:/programs/nodejs",
            ],
        );
    }

    #[test]
    fn nvm_versions_are_found_without_its_shell_setup_and_newest_first() {
        let home = tempfile::tempdir().unwrap();
        let node = home.path().join(".nvm/versions/node");
        for version in ["v9.11.2", "v22.4.0", "v22.11.0", "not-a-version"] {
            std::fs::create_dir_all(node.join(version).join("bin")).unwrap();
        }
        let expected = ["v22.11.0", "v22.4.0", "v9.11.2"].map(|version| node.join(version).join("bin"));
        for platform in [Platform::Macos, Platform::Linux] {
            let found = dirs_on(platform, home.path(), &[]);
            let nvm: Vec<&PathBuf> = found.iter().filter(|dir| dir.starts_with(&node)).collect();
            assert_eq!(nvm, expected.iter().collect::<Vec<_>>());
        }
        assert!(!dirs_on(Platform::Windows, home.path(), &[]).iter().any(|dir| dir.starts_with(&node)));
    }

    #[test]
    fn nvm_windows_versions_are_searched_under_every_nvm_folder() {
        let root = tempfile::tempdir().unwrap();
        for version in ["v24.1.0", "installs/v22.0.0"] {
            std::fs::create_dir_all(root.path().join("nvm").join(version)).unwrap();
        }
        let nvm_home = root.path().join("nvm");
        let var = |name: &str| (name == "NVM_HOME").then(|| nvm_home.clone());
        let found = for_platform(Platform::Windows, &Env { home: None, path: &[], var: &var });
        for dir in ["", ".nodejs", "v24.1.0", "v24.1.0/node_global", "installs/v22.0.0"] {
            assert!(found.contains(&nvm_home.join(dir)), "缺少 {dir}：{found:#?}");
        }
    }

    /// 界面和命令里显示的就是这些文件夹，斜杠要统一。
    #[test]
    fn folders_are_listed_once_and_written_the_way_the_system_does() {
        let given = ["/home/me/.local/bin", "/home/me/.local/bin/", "/home/me/bin"].map(PathBuf::from).to_vec();
        let shown: Vec<String> = tidy(given).iter().map(|dir| dir.to_string_lossy().into_owned()).collect();
        assert_eq!(shown, ["/home/me/.local/bin", "/home/me/bin"].map(|dir| dir.replace('/', std::path::MAIN_SEPARATOR_STR)));
    }

    #[cfg(unix)]
    #[test]
    fn an_sbin_that_is_only_a_link_counts_as_the_bin_it_points_to() {
        let root = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(root.path()).unwrap();
        for dir in ["merged/bin", "split/sbin", "split/bin"] {
            std::fs::create_dir_all(root.join(dir)).unwrap();
        }
        std::os::unix::fs::symlink("bin", root.join("merged/sbin")).unwrap();
        let given = ["merged/sbin", "merged/bin", "split/sbin", "split/bin", "missing/sbin"].map(|dir| root.join(dir));
        let expected = ["merged/bin", "split/sbin", "split/bin", "missing/sbin"].map(|dir| root.join(dir));
        assert_eq!(tidy(given.to_vec()), expected);
    }

    #[test]
    fn npm_launchers_sit_in_the_prefix_on_windows_and_in_its_bin_elsewhere() {
        let prefix = PathBuf::from("/prefix");
        assert_eq!(npm_launcher_dir(Platform::Windows, prefix.clone()), prefix);
        for platform in [Platform::Macos, Platform::Linux] {
            assert_eq!(npm_launcher_dir(platform, prefix.clone()), prefix.join("bin"));
        }
    }
}
