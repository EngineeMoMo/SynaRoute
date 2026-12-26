use super::desktop::{display_name_matches, entry_candidates, uninstall_entries, UninstallEntry};
use super::same_path;
use std::path::{Component, Path, PathBuf, Prefix};

const GUI_NAMES: [&str; 2] = ["opencode-desktop.exe", "OpenCode.exe"];
const CLI: &str = "opencode-cli.exe";

fn has_gui(dir: &Path) -> bool {
    GUI_NAMES.iter().any(|name| dir.join(name).is_file())
}

fn sidecar(dir: &Path) -> Option<PathBuf> {
    [dir.join(CLI), dir.join("resources").join(CLI)]
        .into_iter()
        .find(|path| path.is_file())
}

fn bundled_path(path: &Path) -> bool {
    if !path.file_name().is_some_and(|name| name.eq_ignore_ascii_case(CLI)) {
        return false;
    }
    path.parent().is_some_and(|dir| {
        has_gui(dir)
            || (dir.file_name().is_some_and(|name| name.eq_ignore_ascii_case("resources"))
                && dir.parent().is_some_and(has_gui))
    })
}

pub(super) fn is_bundled(path: &Path) -> bool {
    bundled_path(path) || path.canonicalize().is_ok_and(|real| bundled_path(&real))
}

fn desktop_dirs(roots: &[PathBuf], entries: &[UninstallEntry]) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for root in roots {
        for name in ["ai.opencode.desktop", "@opencode-aidesktop"] {
            dirs.push(root.join(name));
        }
    }
    for entry in entries {
        if !display_name_matches(&entry.display_name, "OpenCode") {
            continue;
        }
        for exe in GUI_NAMES {
            for candidate in entry_candidates(entry, exe) {
                if let Some(parent) = candidate.parent() {
                    dirs.push(parent.to_path_buf());
                }
            }
        }
    }
    dirs.retain(|dir| {
        dir.is_absolute() && matches!(dir.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
    });
    dirs
}

fn merge_paths(paths: &mut Vec<PathBuf>, search: &[PathBuf], desktop: &[PathBuf]) {
    paths.retain(|path| {
        if !path.file_name().is_some_and(|name| name.eq_ignore_ascii_case("opencode.exe")) {
            return true;
        }
        !path.parent().is_some_and(|dir| {
            desktop.iter().any(|known| same_path(dir, known))
                || dir.join("resources/app.asar").is_file()
                || sidecar(dir).is_some()
        })
    });
    for dir in search.iter().chain(desktop) {
        if !has_gui(dir) {
            continue;
        }
        if let Some(cli) = sidecar(dir) {
            if !paths.iter().any(|known| same_path(known, &cli)) {
                paths.push(cli);
            }
        }
    }
}

pub(super) fn include_desktop_cli(paths: &mut Vec<PathBuf>, search: &[PathBuf]) {
    let configured = |name| std::env::var_os(name).filter(|value| !value.is_empty()).map(PathBuf::from);
    let roots: Vec<_> = [
        configured("LOCALAPPDATA").map(|dir| dir.join("Programs")),
        dirs::data_local_dir().map(|dir| dir.join("Programs")),
        configured("ProgramFiles"),
        configured("ProgramFiles(x86)"),
    ]
    .into_iter()
    .flatten()
    .collect();
    merge_paths(paths, search, &desktop_dirs(&roots, &uninstall_entries()));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn standalone_precedes_both_layouts_and_gui_is_never_a_cli() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let legacy = root.join("@opencode-aidesktop");
        let current = root.join("ai.opencode.desktop");
        let custom = root.join("Custom Location");
        let standalone = root.join("bin/opencode.exe");
        let old_cli = legacy.join(CLI);
        let new_cli = current.join("resources").join(CLI);
        let entry = UninstallEntry {
            display_name: "OpenCode Desktop v2.6.4".into(),
            display_icon: Some(format!("\"{}\",0", custom.join(GUI_NAMES[0]).display())),
            display_version: None,
            install_location: None,
            uninstall_string: None,
        };
        for path in [standalone.clone(), legacy.join(GUI_NAMES[1]), current.join(GUI_NAMES[0]),
            custom.join(GUI_NAMES[0]), old_cli.clone(), new_cli.clone(), custom.join(CLI)] {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, []).unwrap();
        }
        let mut paths = vec![legacy.join("opencode.exe"), standalone.clone()];
        let dirs = desktop_dirs(&[root.to_path_buf()], &[entry]);
        merge_paths(&mut paths, &[legacy], &dirs);
        assert_eq!(paths, [standalone, old_cli, new_cli, custom.join(CLI)]);
        assert!(!is_bundled(&paths[0]));
        assert!(paths[1..].iter().all(|path| is_bundled(path)));
        let mut desktop_only = Vec::new();
        merge_paths(&mut desktop_only, &[], &dirs);
        assert_eq!(desktop_only.len(), 3);
        assert!(desktop_only.iter().all(|path| is_bundled(path)));
    }

    #[test]
    fn unrelated_sidecar_and_gui_without_cli_are_not_launched() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let gui = root.join("desktop/OpenCode.exe");
        fs::create_dir_all(root.join("desktop/resources")).unwrap();
        fs::write(root.join("desktop/resources/app.asar"), []).unwrap();
        fs::write(&gui, []).unwrap();
        fs::write(root.join(CLI), []).unwrap();
        let mut paths = vec![gui];
        merge_paths(&mut paths, &[root.to_path_buf(), root.join("desktop")], &[]);
        assert!(paths.is_empty());
        assert!(!is_bundled(&root.join(CLI)));
    }
}
