use super::{files::*, manager::Manager, model::*};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

fn fixture() -> (TempDir, Manager) {
    let temporary = skill_tempdir().unwrap();
    let manager = Manager::with_roots(
        temporary.path().join("data"),
        temporary.path().join("home"),
        None,
        None,
    )
    .unwrap();
    let mut manifest = Manifest::default();
    manifest.settings.sync_method = SyncMethod::Copy;
    manager.save(&manifest).unwrap();
    (temporary, manager)
}

fn skill(root: &Path, name: &str, body: &str) -> PathBuf {
    let path = root.join(name);
    fs::create_dir_all(path.join("scripts")).unwrap();
    fs::write(
        path.join(MARKER),
        format!("---\nname: {name}\ndescription: test\n---\n{body}"),
    )
    .unwrap();
    fs::write(path.join("scripts/example.txt"), body).unwrap();
    path
}

fn both() -> SkillTargets {
    SkillTargets {
        claude_cli: true,
        codex: true,
        ..SkillTargets::default()
    }
}

#[test]
fn colliding_legacy_hash_does_not_authorize_deleting_an_edited_target() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    fs::write(source.join("a.bin"), b"one\0b.bin\0two").unwrap();
    let installed = manager
        .install(
            &source,
            "demo",
            SkillTargets {
                codex: true,
                ..SkillTargets::default()
            },
            None,
            None,
        )
        .unwrap();
    let target = manager.target_root(Target::Codex).join("demo");
    fs::write(target.join("a.bin"), b"one").unwrap();
    fs::write(target.join("b.bin"), b"two").unwrap();
    assert_eq!(hash(&source).unwrap(), hash(&target).unwrap());
    assert_ne!(secure_hash(&source).unwrap(), secure_hash(&target).unwrap());
    assert!(manager.set_target(&installed.id, "codex", false).is_err());
    assert!(target.exists());
}

#[test]
fn oversized_manifest_write_is_rejected_without_corrupting_existing_state() {
    let (temp, manager) = fixture();
    let source = temp.path().join("large-description");
    fs::create_dir_all(&source).unwrap();
    fs::write(
        source.join(MARKER),
        format!(
            "---\nname: demo\ndescription: {}\n---\nInstructions",
            "x".repeat(1_000_000)
        ),
    )
    .unwrap();
    for index in 0..17 {
        let result = manager.install(
            &source,
            &format!("demo-{index}"),
            SkillTargets::default(),
            None,
            None,
        );
        if index < 16 {
            result.unwrap();
        } else {
            assert!(result.is_err());
        }
    }
    let manifest_path = manager.data.join("skills.json");
    assert!(fs::metadata(&manifest_path).unwrap().len() <= 16 * 1024 * 1024);
    assert_eq!(manager.load().unwrap().skills.len(), 16);
    assert_eq!(manager.catalog().unwrap().skills.len(), 16);
    assert!(!manager
        .root(&manager.load().unwrap().settings)
        .join("demo-16")
        .exists());
}

#[test]
fn disabling_one_target_does_not_depend_on_edits_in_another() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let claude_marker = manager
        .target_root(Target::ClaudeCli)
        .join("demo")
        .join(MARKER);
    fs::write(&claude_marker, "User edits in Claude only").unwrap();
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!manager.target_root(Target::Codex).join("demo").exists());
    assert_eq!(
        fs::read_to_string(claude_marker).unwrap(),
        "User edits in Claude only"
    );
}

#[test]
fn toggling_one_target_does_not_rewrite_unchanged_deployments() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let claude_marker = manager
        .target_root(Target::ClaudeCli)
        .join("demo")
        .join(MARKER);
    let identity = temp.path().join("identity.md");
    fs::hard_link(&claude_marker, &identity).unwrap();
    manager.set_target(&installed.id, "codex", false).unwrap();
    fs::write(&identity, "Hard-link identity preserved").unwrap();
    assert_eq!(
        fs::read_to_string(claude_marker).unwrap(),
        "Hard-link identity preserved"
    );
}

#[test]
fn enabling_already_enabled_target_repairs_a_missing_deployment() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let codex_target = manager.target_root(Target::Codex).join("demo");
    fs::remove_dir_all(&codex_target).unwrap();
    manager.set_target(&installed.id, "codex", true).unwrap();
    assert!(codex_target.join(MARKER).is_file());
    assert_eq!(hash(&codex_target).unwrap(), installed.content_hash);
}

#[test]
fn edited_managed_source_does_not_block_disabling_an_unchanged_copy() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let marker = Path::new(&installed.managed_path).join(MARKER);
    fs::write(&marker, "Local source edits").unwrap();
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!manager.target_root(Target::Codex).join("demo").exists());
    assert_eq!(fs::read_to_string(marker).unwrap(), "Local source edits");
    assert!(manager.target_root(Target::ClaudeCli).join("demo").exists());
}

#[test]
fn updating_legacy_deployments_records_independent_secure_baselines() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let mut manifest = manager.load().unwrap();
    for deployment in manifest.skills[0].deployments.values_mut() {
        deployment.secure_hash = None;
    }
    manager.save(&manifest).unwrap();
    let incoming = skill(temp.path(), "incoming", "updated");
    manager.update(&installed, &incoming).unwrap();
    let updated = manager.load().unwrap().skills.remove(0);
    let expected = secure_hash(&incoming).unwrap();
    let managed = Path::new(&updated.managed_path);
    let library = super::ownership::Library::new(managed, managed);
    for target in [Target::ClaudeCli, Target::Codex] {
        assert_eq!(
            updated.deployments[target.key()].secure_hash.as_ref(),
            Some(&expected)
        );
        manager.verify(&updated, target, &library).unwrap();
    }
}

#[test]
fn corrupt_backup_is_not_listed_as_actionable_or_deleted() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let backup = manager
        .backup(&installed, Path::new(&installed.managed_path), "test")
        .unwrap();
    let backup_path = manager.data.join("skill-backups").join(&backup.backup_id);
    fs::write(
        backup_path.join("skill").join(MARKER),
        "tampered backup content",
    )
    .unwrap();
    assert!(manager.backups().unwrap().backups.is_empty());
    assert_eq!(manager.backups().unwrap().failures.len(), 1);
    assert!(manager.delete_backup(&backup.backup_id).is_err());
    assert!(backup_path.exists());
}

#[test]
fn backup_rejects_excessive_backup_count() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "original");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let backup_root = manager.data.join("skill-backups");
    for index in 0..100 {
        fs::create_dir_all(backup_root.join(format!("existing-{index}"))).unwrap();
    }
    let error = manager
        .backup(&installed, &PathBuf::from(&installed.managed_path), "test")
        .unwrap_err();
    assert!(error.to_string().contains("备份数量已达到上限"));
}

#[test]
fn backup_rejects_excessive_backup_storage() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "original");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let existing = manager
        .data
        .join("skill-backups")
        .join("existing")
        .join("skill");
    fs::create_dir_all(&existing).unwrap();
    fs::File::create(existing.join("large.bin"))
        .unwrap()
        .set_len(2 * 1024 * 1024 * 1024)
        .unwrap();
    let error = manager
        .backup(&installed, &PathBuf::from(&installed.managed_path), "test")
        .unwrap_err();
    assert!(error.to_string().contains("2 GiB 上限"));
}

#[test]
fn backup_metadata_and_identifier_cannot_escape_backup_root() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "body");
    let installed = manager
        .install(&source, "demo", SkillTargets::default(), None, None)
        .unwrap();
    manager.uninstall(&installed.id).unwrap();
    assert!(manager.restore("../escape", both()).is_err());
    let mut entry = manager.backups().unwrap().backups[0].clone();
    entry.skill.directory = "../escape".into();
    fs::write(
        manager
            .data
            .join("skill-backups")
            .join(&entry.backup_id)
            .join("meta.json"),
        serde_json::to_vec(&entry).unwrap(),
    )
    .unwrap();
    assert!(manager.restore(&entry.backup_id, both()).is_err());
    assert_eq!(manager.backups().unwrap().failures.len(), 1);
}

#[test]
fn version_one_manifest_retains_copy_ownership() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "body");
    manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let mut manifest = manager.load().unwrap();
    manifest.version = 1;
    manifest.skills[0].deployments.clear();
    manager.save(&manifest).unwrap();
    let loaded = manager.load().unwrap();
    assert_eq!(loaded.version, 2);
    assert_eq!(loaded.skills[0].deployments.len(), 2);
    manager.uninstall(&loaded.skills[0].id).unwrap();
}
