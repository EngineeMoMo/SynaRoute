use super::{export, files::*, manager::Manager, model::*};
use std::fs;
use std::path::PathBuf;
use tempfile::TempDir;

fn fixture() -> (TempDir, Manager, ManagedSkill, PathBuf) {
    let temporary = skill_tempdir().unwrap();
    let manager = Manager::with_roots(
        temporary.path().join("data"),
        temporary.path().join("home"),
        None,
        None,
    )
    .unwrap();
    let source = temporary.path().join("demo");
    fs::create_dir_all(source.join("scripts")).unwrap();
    fs::write(
        source.join(MARKER),
        "---\nname: demo\ndescription: Example skill\n---\nInstructions",
    )
    .unwrap();
    fs::write(source.join("scripts/run.sh"), "echo example").unwrap();
    let mut manifest = Manifest::default();
    manifest.settings.sync_method = SyncMethod::Copy;
    manager.save(&manifest).unwrap();
    let skill = manager
        .install(
            &source,
            "demo",
            SkillTargets {
                claude_cli: true,
                codex: true,
                ..SkillTargets::default()
            },
            None,
            None,
        )
        .unwrap();
    (temporary, manager, skill, source)
}

#[test]
fn export_roundtrips_skill_folder_without_changing_managed_state() {
    let (temporary, manager, skill, source) = fixture();
    let manifest = fs::read(manager.data.join("skills.json")).unwrap();
    let archive = export::build(&manager, &skill.id).unwrap();
    assert_eq!(archive.filename, "demo.zip");
    let destination = temporary.path().join(&archive.filename);
    fs::write(&destination, "old export").unwrap();
    assert_eq!(
        archive.save(&manager, &destination).unwrap(),
        destination.to_string_lossy()
    );
    let expanded = temporary.path().join("expanded");
    fs::create_dir(&expanded).unwrap();
    extract_zip(fs::File::open(destination).unwrap(), &expanded).unwrap();
    assert_eq!(fs::read_dir(&expanded).unwrap().count(), 1);
    assert_eq!(
        hash(&expanded.join("demo")).unwrap(),
        hash(&source).unwrap()
    );
    assert_eq!(
        fs::read(manager.data.join("skills.json")).unwrap(),
        manifest
    );
    for target in [Target::ClaudeCli, Target::Codex] {
        assert_eq!(
            hash(&manager.target_root(target).join("demo")).unwrap(),
            hash(&source).unwrap()
        );
    }
}

#[test]
fn export_rejects_unknown_ids_and_missing_skill_files() {
    let (_temporary, manager, skill, _source) = fixture();
    assert!(export::build(&manager, "../demo").is_err());
    fs::remove_file(PathBuf::from(&skill.managed_path).join(MARKER)).unwrap();
    assert!(export::build(&manager, &skill.id).is_err());
}

#[test]
fn export_rejects_sensitive_files() {
    let (_temporary, manager, skill, _source) = fixture();
    fs::write(
        PathBuf::from(&skill.managed_path).join(".env"),
        "TOKEN=secret",
    )
    .unwrap();
    let error = match export::build(&manager, &skill.id) {
        Ok(_) => panic!("sensitive files must not be exported"),
        Err(error) => error,
    };
    assert!(error.to_string().contains(".env"));
}

#[test]
fn export_protects_source_and_target_directories_and_requires_zip_extension() {
    let (temporary, manager, skill, _source) = fixture();
    let archive = export::build(&manager, &skill.id).unwrap();
    let mut forbidden = vec![
        manager.data.join("demo.zip"),
        PathBuf::from(&skill.managed_path).join("demo.zip"),
        temporary.path().join("SKILL.md"),
    ];
    forbidden.extend(TARGETS.map(|target| manager.target_root(target).join("demo.zip")));
    for path in forbidden {
        assert!(archive.save(&manager, &path).is_err(), "{}", path.display());
        assert!(!path.exists());
    }
    assert!(archive
        .save(&manager, &PathBuf::from("relative.zip"))
        .is_err());
    #[cfg(windows)]
    {
        let root = manager.root(&manager.load().unwrap().settings);
        let alias = PathBuf::from(root.to_string_lossy().replace("\\data\\", "\\DATA\\"));
        assert!(archive
            .save(&manager, &alias.join("demo").join("case.zip"))
            .is_err());
    }
}

#[test]
fn export_rechecks_protected_roots_after_storage_changes() {
    let (_temporary, manager, skill, _source) = fixture();
    let archive = export::build(&manager, &skill.id).unwrap();
    let settings = StorageSettings {
        location: StorageLocation::Agents,
        sync_method: SyncMethod::Copy,
    };
    manager.settings(settings, None).unwrap();
    let root = manager.root(&manager.load().unwrap().settings);
    let destination = root.join("demo").join("export.zip");
    assert!(archive.save(&manager, &destination).is_err());
    assert!(!destination.exists());
}

#[test]
fn export_rejects_linked_contents_when_links_are_available() {
    let (temporary, manager, skill, source) = fixture();
    let archive = export::build(&manager, &skill.id).unwrap();
    let linked = PathBuf::from(&skill.managed_path).join("outside");
    if link_dir(&source, &linked).is_err() {
        return;
    }
    assert!(export::build(&manager, &skill.id).is_err());
    let alias = temporary.path().join("alias");
    link_dir(&source, &alias).unwrap();
    assert!(archive.save(&manager, &alias.join("demo.zip")).is_err());
}

#[cfg(unix)]
#[test]
fn export_preserves_executable_permissions() {
    use std::os::unix::fs::PermissionsExt;
    let (temporary, manager, skill, _source) = fixture();
    fs::set_permissions(
        PathBuf::from(&skill.managed_path).join("scripts/run.sh"),
        fs::Permissions::from_mode(0o755),
    )
    .unwrap();
    let destination = temporary.path().join("demo.zip");
    export::build(&manager, &skill.id)
        .unwrap()
        .save(&manager, &destination)
        .unwrap();
    let mut archive = zip::ZipArchive::new(fs::File::open(destination).unwrap()).unwrap();
    assert_eq!(
        archive
            .by_name("demo/scripts/run.sh")
            .unwrap()
            .unix_mode()
            .unwrap()
            & 0o777,
        0o755
    );
}
