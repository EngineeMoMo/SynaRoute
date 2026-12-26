//! Grok 用 npm 或 Yarn 装时，包里只有压缩过的程序，安装脚本把它解到 `~/.grok/bin`：带版本号的
//! `grok-1.0.116`，加上指向它的 `grok` 和 `gork`（Windows 上是复制出来的）。所以同一份安装在两个地方
//! 都找得到；包卸载以后，那些文件还留着，照样能运行。
//!
//! 官方脚本也往这个文件夹里装，不过它在设置里记的是 `installer = "internal"`，文件名也不带版本号。
//! 那是另外一份，不能合并，也不能跟着删。

use std::env::consts::EXE_SUFFIX;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use crate::app_manager::same_path;
use crate::app_manager_plan::{global_node_package, npm_global_package, yarn_global_package};
use crate::app_manager_updates::parse_semver;

/// Grok 放自己东西的文件夹。
#[cfg(not(test))]
pub(crate) fn home() -> PathBuf {
    let chosen = crate::proc::environment::Environment::now().var("GROK_HOME");
    chosen.unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join(".grok"))
}

/// 测试不看这台电脑上真正的那一个，只看自己放好的。
#[cfg(test)]
pub(crate) fn home() -> PathBuf {
    tests::HOME.with_borrow(PathBuf::clone)
}

/// 包装的那一份还在时，它解出来的程序不另算一处。
pub(super) fn merge(found: &mut Vec<PathBuf>, home: &Path) {
    if found.iter().any(|copy| uses_unpacked(copy)) {
        let unpacked = unpacked(home);
        found.retain(|copy| !unpacked.iter().any(|file| same_path(file, copy)));
    }
}

/// 卸载 `launcher` 这一处以后还会留下、要一起删掉的文件，按该删的顺序。`others` 是另外装着的几处；
/// `removable`：有没有命令能卸载这一处的包。
pub(crate) fn leftovers(launcher: &Path, others: &[&Path], removable: bool, home: &Path) -> Vec<PathBuf> {
    let from_package = uses_unpacked(launcher);
    if from_package && !removable {
        return Vec::new();
    }
    let mut out = if from_package { second_launchers(launcher) } else { Vec::new() };
    let unpacked = unpacked(home);
    // 别的包也要用解出来的程序时，留给它。
    let needed = others.iter().any(|copy| uses_unpacked(copy));
    if !needed && (from_package || unpacked.iter().any(|file| same_path(file, launcher))) {
        out.extend(unpacked);
    }
    out
}

/// 这一份运行的是解在外面的程序。npm 和 Yarn 装的都是；pnpm、Bun 装的，安装脚本会把程序解在包里，
/// 没跑过脚本时才用外面的。
fn uses_unpacked(copy: &Path) -> bool {
    let real = std::fs::canonicalize(copy).unwrap_or_else(|_| copy.to_path_buf());
    let own_program = Path::new("bin").join(format!("grok-native{EXE_SUFFIX}"));
    npm_global_package("grok", copy, &real).is_some()
        || yarn_global_package("grok", copy, &real).is_some()
        || global_node_package("grok", copy, &real).is_some_and(|package| !package.directory.join(own_program).exists())
}

/// 包解在 `home/bin` 里的全部文件，按该删的顺序：`grok` 之后才是带版本号的，前面没删成，
/// 再来一次还认得出。那里现在是官方脚本装的，或者看不明白的，一个也不算。
fn unpacked(home: &Path) -> Vec<PathBuf> {
    if !home.is_absolute() || !set_up_by_package(home) {
        return Vec::new();
    }
    let bin = home.join("bin");
    let names = std::fs::read_dir(&bin).into_iter().flatten().flatten().filter_map(|file| file.file_name().into_string().ok());
    let versioned: Vec<String> = names.filter(|name| is_versioned(name)).collect();
    // `grok` 本身得是其中一份，才说明这里是它放的。
    let points_here = |name: &str| {
        let file = bin.join(name);
        #[cfg(unix)]
        {
            std::fs::read_link(file).is_ok_and(|target| versioned.iter().any(|name| Path::new(name) == target))
        }
        #[cfg(windows)]
        {
            let size = |file: &Path| std::fs::metadata(file).ok().filter(std::fs::Metadata::is_file).map(|file| file.len());
            size(&file).is_some_and(|size_here| versioned.iter().any(|name| size(&bin.join(name)) == Some(size_here)))
        }
    };
    let [grok, gork] = ["grok", "gork"].map(|name| format!("{name}{EXE_SUFFIX}"));
    if !points_here(&grok) {
        return Vec::new();
    }
    // 升级时旧程序还在运行，Windows 上换不掉它，只能先改个名字。
    let replaced = [&grok, &gork].map(|name| format!("{name}.old")).into_iter().filter(|name| cfg!(windows) && bin.join(name).is_file());
    let mut names: Vec<String> = replaced.collect();
    names.extend(Some(gork).filter(|gork| points_here(gork)));
    names.push(grok);
    names.extend(versioned);
    names.iter().map(|name| bin.join(name)).collect()
}

/// 例如 `grok-1.0.116`。
fn is_versioned(name: &str) -> bool {
    name.strip_prefix("grok-").and_then(|name| name.strip_suffix(EXE_SUFFIX)).is_some_and(|version| parse_semver(version).is_some())
}

/// 设置里记着是谁装的。没记的，是包里的启动文件自己解出来的；换过官方的别的渠道，就不是了。
fn set_up_by_package(home: &Path) -> bool {
    let text = match std::fs::read_to_string(home.join("config.toml")) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => String::new(),
        Err(_) => return false,
    };
    toml::from_str::<toml::Table>(text.trim_start_matches('\u{feff}')).is_ok_and(|config| {
        let setting = |key| config.get("cli").and_then(|cli| cli.get(key));
        match setting("installer") {
            Some(installer) => installer.as_str() == Some("npm"),
            None => setting("channel").is_none() && !home.join("channel-switch.json").exists(),
        }
    })
}

/// 安装脚本在 npm 的 `grok` 旁边另放的 `gork`，和它一模一样。npm 不知道有它，卸载时不会删。
fn second_launchers(launcher: &Path) -> Vec<PathBuf> {
    let Some(bin) = launcher.parent() else {
        return Vec::new();
    };
    #[cfg(unix)]
    let same = |a: &Path, b: &Path| std::fs::read_link(a).ok().zip(std::fs::read_link(b).ok()).is_some_and(|(a, b)| a == b);
    #[cfg(windows)]
    let same = |a: &Path, b: &Path| std::fs::read(a).ok().zip(std::fs::read(b).ok()).is_some_and(|(a, b)| a == b);
    let pairs = ["", ".cmd", ".ps1"].map(|extension| ["grok", "gork"].map(|name| bin.join(format!("{name}{extension}"))));
    pairs.into_iter().filter(|[grok, gork]| same(grok, gork)).map(|[_, gork]| gork).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_manager::tests::install_broken_npm_cli;
    use crate::app_manager_catalog::find_app;
    use crate::app_manager_uninstall::plan_uninstall;
    use crate::app_manager_updates::tests::installed_cli;
    use std::cell::RefCell;

    const PACKAGE: &str = "@xai-official/grok";

    thread_local! {
        /// 这个测试放好的 `~/.grok`。
        pub(super) static HOME: RefCell<PathBuf> = RefCell::default();
    }

    /// 离开时把 `HOME` 清空：几个测试可能用同一个线程，一个接一个地跑。
    struct Home;

    impl Home {
        fn at(home: &Path) -> Self {
            HOME.set(home.to_path_buf());
            Self
        }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            HOME.take();
        }
    }

    /// 照安装脚本的样子放好：前一版和这一版，加上 `grok` 和 `gork`。返回 `grok`。
    fn unpack(home: &Path) -> PathBuf {
        let bin = home.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        for (version, content) in [("1.0.115", "old"), ("1.0.116", "current")] {
            let program = bin.join(format!("grok-{version}{EXE_SUFFIX}"));
            std::fs::write(&program, content).unwrap();
            #[cfg(unix)]
            std::fs::set_permissions(&program, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        }
        for name in ["grok", "gork"] {
            #[cfg(windows)]
            std::fs::write(bin.join(format!("{name}.exe")), "current").unwrap();
            #[cfg(unix)]
            std::os::unix::fs::symlink("grok-1.0.116", bin.join(name)).unwrap();
        }
        bin.join(format!("grok{EXE_SUFFIX}"))
    }

    /// 用 npm 装的那一份，连同它的安装脚本在旁边放的 `gork`。
    fn npm_copy(prefix: &Path) -> PathBuf {
        let launcher = install_broken_npm_cli(prefix, "grok", PACKAGE, "1.0.116");
        let bin = launcher.parent().unwrap();
        #[cfg(windows)]
        for extension in ["", ".cmd", ".ps1"] {
            let grok = bin.join(format!("grok{extension}"));
            if !grok.exists() {
                std::fs::write(&grok, format!("npm's launcher {extension}")).unwrap();
            }
            std::fs::copy(grok, bin.join(format!("gork{extension}"))).unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(std::fs::read_link(&launcher).unwrap(), bin.join("gork")).unwrap();
        launcher
    }

    fn names(files: &[PathBuf]) -> Vec<String> {
        let mut names: Vec<String> = files.iter().map(|file| file.file_name().unwrap().to_string_lossy().into_owned()).collect();
        names.sort();
        names
    }

    /// 解出来的全部文件，排列和 `names` 一样。
    fn everything_unpacked() -> Vec<String> {
        let mut names = ["gork", "grok", "grok-1.0.115", "grok-1.0.116"].map(|name| format!("{name}{EXE_SUFFIX}"));
        names.sort();
        names.to_vec()
    }

    /// npm 装的那一份和它解出来的程序，是同一处。
    #[test]
    fn the_unpacked_program_is_not_a_second_installation() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let (program, npm) = (unpack(&home), npm_copy(&tmp.path().join("npm")));
        let merged = |copies: &[&PathBuf]| {
            let mut found: Vec<PathBuf> = copies.iter().map(|copy| copy.to_path_buf()).collect();
            merge(&mut found, &home);
            found
        };
        // 没有设置文件的，是启动文件自己解出来的。
        for config in [None, Some("[cli]\ninstaller = \"npm\"\n"), Some("\u{feff}[ui]\ntheme = 'dark'\n")] {
            if let Some(config) = config {
                std::fs::write(home.join("config.toml"), config).unwrap();
            }
            for order in [[&npm, &program], [&program, &npm]] {
                assert_eq!(merged(&order), std::slice::from_ref(&npm), "{config:?}");
            }
        }
        // 包已经卸载了，剩下的照样能运行，要显示出来。
        let other = tmp.path().join("elsewhere").join("grok");
        assert_eq!(merged(&[&program, &other]), [program.clone(), other]);

        // 官方脚本装的是另外一份。设置写坏了，就看不出是谁装的。
        for config in ["[cli]\ninstaller = \"internal\"\n", "[cli]\nchannel = \"unified\"\n", "[cli\n", "cli = 1\ncli = 2\n"] {
            std::fs::write(home.join("config.toml"), config).unwrap();
            assert_eq!(merged(&[&npm, &program]), [npm.clone(), program.clone()], "{config}");
        }
        std::fs::remove_file(home.join("config.toml")).unwrap();
        std::fs::write(home.join("channel-switch.json"), "{}").unwrap();
        assert_eq!(merged(&[&npm, &program]), [npm, program], "正在换成官方的别的渠道");
    }

    /// 页面上只列一处；卸载计划里除了命令，还有解出来的文件。
    #[test]
    fn the_page_lists_one_copy_and_plans_to_remove_all_of_it() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let _home = Home::at(&home);
        let program = unpack(&home);
        // 看路径，后面那一处的 Node 归 Scoop 管，不知道该怎么卸载。
        for (prefix, removable) in [("npm", true), ("scoop/npm", false)] {
            let npm = npm_copy(&tmp.path().join(prefix));
            crate::app_manager::tests::install_cli(npm.parent().unwrap(), "npm", "");
            let dirs = [&program, &npm].map(|copy| copy.parent().unwrap().to_path_buf());
            let found = super::super::find_installations(find_app("grok").unwrap(), &dirs);
            assert_eq!(found.iter().map(|copy| &copy.path).collect::<Vec<_>>(), [&npm]);

            let copies = [npm.to_string_lossy().into_owned()];
            let plan = plan_uninstall(&installed_cli("grok", "Grok Build", &copies), &copies[0]);
            assert_eq!(plan.command.is_some(), removable, "{:?}", plan.command);
            let listed: Vec<PathBuf> = plan.leftovers.iter().map(PathBuf::from).collect();
            assert_eq!(listed, leftovers(&npm, &[], removable, &home));
            assert_eq!(listed.contains(&program), removable);
        }
    }

    /// pnpm 和 Bun 装的，安装脚本把程序解在包里，用不着外面那一份。脚本没跑过的才用外面的。
    #[test]
    fn a_package_with_its_own_program_does_not_need_the_unpacked_one() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let program = unpack(&home);
        let (bin, global) = (tmp.path().join("bun/bin"), tmp.path().join("bun/install/global"));
        let package = global.join("node_modules").join(PACKAGE);
        for folder in [&bin, &package.join("bin")] {
            std::fs::create_dir_all(folder).unwrap();
        }
        std::fs::write(global.join("package.json"), format!(r#"{{"dependencies":{{"{PACKAGE}":"1.0.116"}}}}"#)).unwrap();
        std::fs::write(package.join("package.json"), format!(r#"{{"name":"{PACKAGE}","bin":{{"grok":"bin/grok"}}}}"#)).unwrap();
        std::fs::write(package.join("bin/grok"), "").unwrap();
        let bun = bin.join(format!("grok{EXE_SUFFIX}"));
        #[cfg(windows)]
        for shim in [&bun, &bin.join("bun.exe")] {
            std::fs::write(shim, "shim").unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(package.join("bin/grok"), &bun).unwrap();
        let listed = || {
            let mut found = vec![bun.clone(), program.clone()];
            merge(&mut found, &home);
            found
        };
        assert_eq!(listed(), std::slice::from_ref(&bun));
        std::fs::write(package.join("bin").join(format!("grok-native{EXE_SUFFIX}")), "").unwrap();
        assert_eq!(listed(), [bun.clone(), program.clone()]);
    }

    /// `grok` 换成了别的程序，这个文件夹就不归安装脚本管了。
    #[test]
    fn a_program_that_was_replaced_stays_on_its_own() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let program = unpack(&home);
        assert_eq!(names(&unpacked(&home)), everything_unpacked());
        std::fs::remove_file(&program).unwrap();
        #[cfg(windows)]
        std::fs::write(&program, "someone else's program").unwrap();
        #[cfg(unix)]
        {
            std::fs::create_dir(home.join("downloads")).unwrap();
            std::fs::write(home.join("downloads/grok-1.0.116"), "current").unwrap();
            std::os::unix::fs::symlink("../downloads/grok-1.0.116", &program).unwrap();
        }
        assert!(unpacked(&home).is_empty());
        assert!(leftovers(&program, &[], true, &home).is_empty());
    }

    /// 升级时旧程序还在运行，Windows 上只能先给它改个名字，卸载时也要删；别的系统上没有这回事，
    /// 那样的文件就是别人的。`gork` 换成了别的程序，也不是它放的了。
    #[test]
    fn only_its_own_files_are_removed_from_the_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let program = unpack(&home);
        let [old, gork] = [format!("grok{EXE_SUFFIX}.old"), format!("gork{EXE_SUFFIX}")].map(|name| program.with_file_name(name));
        std::fs::write(&old, "old").unwrap();
        let files = unpacked(&home);
        assert_eq!([&old, &gork, &program].map(|file| files.contains(file)), [cfg!(windows), true, true]);

        std::fs::remove_file(&gork).unwrap();
        std::fs::write(&gork, "someone else's").unwrap();
        let files = unpacked(&home);
        assert_eq!([&gork, &program].map(|file| files.contains(file)), [false, true]);
    }

    /// 卸载包时，连它解出来的程序和旁边多放的 `gork` 一起删；设置、对话和别人的文件都不动。
    #[test]
    fn removing_the_package_also_removes_what_it_unpacked() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().join(".grok");
        let (program, npm) = (unpack(&home), npm_copy(&tmp.path().join("npm")));
        std::fs::write(home.join("config.toml"), "[cli]\ninstaller = \"npm\"\n").unwrap();
        for own in ["agent", "grok-thin", "grok-dev", "my-grok-1.0.0"] {
            std::fs::write(home.join("bin").join(format!("{own}{EXE_SUFFIX}")), "current").unwrap();
        }
        let gork = if cfg!(windows) { &["gork", "gork.cmd", "gork.ps1"][..] } else { &["gork"] };
        let unpacked = everything_unpacked();
        let beside: Vec<PathBuf> = gork.iter().map(|name| npm.with_file_name(name)).collect();
        let all = leftovers(&npm, &[], true, &home);
        assert_eq!(all[..beside.len()], beside);
        assert_eq!(names(&all[beside.len()..]), unpacked);

        // 包卸载不了时，不能只删这些：包还在，少了它们反而用不了。
        assert!(leftovers(&npm, &[], false, &home).is_empty());

        // 装了两套 Node 时，另一份还要用解出来的程序。
        let second = npm_copy(&tmp.path().join("npm-2"));
        assert_eq!(leftovers(&npm, &[&second], true, &home), beside);
        // 包早就卸载了，只剩下解出来的。先删 `grok`，正在运行删不掉时，剩下的还认得出，能再来一次。
        let files = leftovers(&program, &[], false, &home);
        assert_eq!(names(&files), unpacked);
        let place = |file: &str| files.iter().position(|path| path.ends_with(format!("{file}{EXE_SUFFIX}"))).unwrap();
        assert!(place("gork") < place("grok") && place("grok") < place("grok-1.0.115").min(place("grok-1.0.116")));
        // 官方脚本装的不归这里管。
        std::fs::write(home.join("config.toml"), "[cli]\ninstaller = \"internal\"\n").unwrap();
        assert_eq!(leftovers(&npm, &[], true, &home), beside);
        assert!(leftovers(&program, &[], true, &home).is_empty());

        // 别人的 gork 碰巧也在这里，内容不一样。
        for file in &beside {
            std::fs::remove_file(file).unwrap();
            std::fs::write(file, "someone else's").unwrap();
        }
        assert!(leftovers(&npm, &[], true, &home).is_empty());
    }
}
