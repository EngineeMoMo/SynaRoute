use super::{files::*, manager::Manager, model::*, remote};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};
use super::files::skill_tempdir as tempdir;
use tempfile::TempDir;
use zip::write::SimpleFileOptions;

fn fixture() -> (TempDir, Manager) {
    let temp = tempdir().unwrap();
    let manager = Manager::with_roots(temp.path().join("data"), temp.path().join("home"), None, None).unwrap();
    let mut manifest = Manifest::default();
    manifest.settings.sync_method = SyncMethod::Copy;
    manager.save(&manifest).unwrap();
    (temp, manager)
}

fn skill(root: &Path, name: &str, body: &str) -> PathBuf {
    let path = root.join(name);
    fs::create_dir_all(path.join("scripts")).unwrap();
    fs::write(
        path.join(MARKER),
        format!("---\nname: {name}\ndescription: >\n  A useful\n  skill\n---\n{body}"),
    )
    .unwrap();
    fs::write(path.join("scripts").join("example.txt"), body).unwrap();
    path
}

fn both() -> SkillTargets {
    SkillTargets {
        claude_cli: true,
        codex: true,
    }
}

fn repo() -> SkillRepo {
    SkillRepo {
        host: "github.com".into(),
        owner: "example".into(),
        name: "skills".into(),
        branch: "main".into(),
        enabled: true,
    }
}

fn zip_bytes(entries: &[(&str, &str)]) -> Vec<u8> {
    let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        writer
            .start_file(name, SimpleFileOptions::default())
            .unwrap();
        writer.write_all(content.as_bytes()).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

#[test]
fn rejects_traversal_windows_aliases_and_special_names() {
    for name in [
        "",
        ".",
        "..",
        "../escape",
        "a/b",
        "a\\b",
        "C:",
        ".hidden",
        "trailing.",
        "name ",
        "CON",
        "NUL.txt",
        "COM1",
        "bad:stream",
    ] {
        assert!(safe_name(name).is_err(), "{name}");
    }
    for path in [
        "/absolute",
        "../escape",
        "nested/../escape",
        "C:/escape",
        "a\\b",
        "a//b",
        "nested/NUL.md",
        "a/./b",
    ] {
        assert!(relative_path(path).is_err(), "{path}");
    }
    assert!(relative_path(".github/prompts/demo.md").is_ok());
}

#[test]
fn rejects_private_and_local_repository_addresses() {
    for address in [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.1.1",
        "::1",
        "fc00::1",
        "fe80::1",
        "::ffff:192.168.1.1",
        "2001:db8::1",
        "2002::1",
    ] {
        assert!(remote::is_private_address(address.parse().unwrap()), "{address}");
    }
    assert!(!remote::is_private_address("8.8.8.8".parse().unwrap()));
    assert!(!remote::is_private_address("2001:4860:4860::8888".parse().unwrap()));
}

#[test]
fn metadata_reads_multiline_yaml_and_heading_fallback() {
    let temp = tempdir().unwrap();
    let path = skill(temp.path(), "demo", "body");
    assert_eq!(
        metadata(&path).unwrap(),
        ("demo".into(), Some("A useful skill".into()))
    );
    assert_eq!(
        parse_metadata("# Heading\n\nDescription", "folder"),
        ("Heading".into(), Some("Description".into()))
    );
}

#[test]
fn hash_detects_content_and_path_changes() {
    let temp = tempdir().unwrap();
    let path = skill(temp.path(), "demo", "one");
    let first = hash(&path).unwrap();
    fs::write(path.join("scripts/example.txt"), "two").unwrap();
    let second = hash(&path).unwrap();
    assert_ne!(first, second);
    fs::rename(
        path.join("scripts/example.txt"),
        path.join("scripts/renamed.txt"),
    )
    .unwrap();
    assert_ne!(second, hash(&path).unwrap());
}

#[test]
fn import_toggle_uninstall_and_restore_round_trip() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "original");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    assert_eq!(
        hash(&manager.target_root(Target::Codex).join("demo")).unwrap(),
        installed.content_hash
    );
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!exists(&manager.target_root(Target::Codex).join("demo")));
    manager.uninstall(&installed.id).unwrap();
    assert!(source.exists());
    assert!(manager.load().unwrap().skills.is_empty());
    let backups = manager.backups().unwrap();
    assert_eq!(backups.backups.len(), 1);
    manager
        .restore(&backups.backups[0].backup_id, both())
        .unwrap();
    assert_eq!(
        manager.load().unwrap().skills[0].content_hash,
        installed.content_hash
    );
    assert!(manager
        .restore(&backups.backups[0].backup_id, both())
        .is_err());
    manager
        .delete_backup(&backups.backups[0].backup_id)
        .unwrap();
    assert!(manager.backups().unwrap().backups.is_empty());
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
        .backup(
            &installed,
            &PathBuf::from(&installed.managed_path),
            "test",
        )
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
    let sparse = fs::File::create(existing.join("large.bin")).unwrap();
    sparse.set_len(2 * 1024 * 1024 * 1024).unwrap();
    let error = manager
        .backup(&installed, &PathBuf::from(&installed.managed_path), "test")
        .unwrap_err();
    assert!(error.to_string().contains("2 GiB 上限"));
}

#[test]
fn custom_client_roots_are_used_for_discovery_install_and_uninstall() {
    let (temp, default) = fixture();
    let claude = temp.path().join("custom-claude");
    let codex = temp.path().join("custom-codex");
    let custom = Manager::with_roots(default.data.clone(), default.home.clone(), Some(claude.clone().into()), Some(codex.clone().into())).unwrap();
    skill(&claude.join("skills"), "external", "external");
    assert_eq!(custom.catalog().unwrap().unmanaged[0].directory, "external");
    let source = skill(temp.path(), "demo", "initial");
    let entry = custom.install(&source, "demo", both(), None, None).unwrap();
    assert!(claude.join("skills/demo/SKILL.md").exists());
    assert!(codex.join("skills/demo/SKILL.md").exists());
    custom.set_target(&entry.id, "codex", false).unwrap();
    assert!(!codex.join("skills/demo").exists());
    custom.uninstall(&entry.id).unwrap();
    assert!(!claude.join("skills/demo").exists());
    assert!(!default.target_root(Target::ClaudeCli).exists());
    assert!(!default.target_root(Target::Codex).exists());
}

#[test]
fn changing_client_roots_does_not_claim_an_identical_external_copy() {
    let (temp, default) = fixture();
    let source = skill(temp.path(), "demo", "initial");
    let entry = default.install(&source, "demo", both(), None, None).unwrap();
    let custom = Manager::with_roots(default.data.clone(), default.home.clone(), None, Some(temp.path().join("other").into())).unwrap();
    let external = skill(&custom.target_root(Target::Codex), "demo", "initial");
    custom.uninstall(&entry.id).unwrap();
    assert!(external.join(MARKER).exists());
    assert!(default.target_root(Target::Codex).join("demo").exists());
}

#[test]
fn installation_rolls_back_first_target_when_second_conflicts() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "new");
    let external = skill(&manager.target_root(Target::Codex), "demo", "external");
    let external_hash = hash(&external).unwrap();
    assert!(manager
        .install(&source, "demo", both(), None, None)
        .is_err());
    assert!(!exists(&manager.data.join("skills/demo")));
    assert!(!exists(
        &manager.target_root(Target::ClaudeCli).join("demo")
    ));
    assert_eq!(hash(&external).unwrap(), external_hash);
    assert!(manager.load().unwrap().skills.is_empty());
}

#[test]
fn external_original_cannot_be_disabled_or_removed() {
    let (_temp, manager) = fixture();
    let external = skill(&manager.target_root(Target::ClaudeCli), "demo", "external");
    let installed = manager
        .install(&external, "demo", both(), None, None)
        .unwrap();
    assert!(installed.external_targets.claude_cli);
    assert!(manager
        .set_target(&installed.id, "claude-cli", false)
        .is_err());
    let result = manager.uninstall(&installed.id).unwrap();
    assert_eq!(result.preserved_targets, vec!["claude-cli"]);
    assert!(external.join(MARKER).exists());
}

#[test]
fn edited_target_is_preserved_on_disable_and_uninstall() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "source");
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let target = manager.target_root(Target::Codex).join("demo");
    fs::write(target.join(MARKER), "# User edits").unwrap();
    assert!(manager.set_target(&installed.id, "codex", false).is_err());
    assert!(manager.uninstall(&installed.id).is_err());
    assert_eq!(
        fs::read_to_string(target.join(MARKER)).unwrap(),
        "# User edits"
    );
    assert!(manager.catalog().unwrap().skills[0]
        .sync_errors
        .contains_key("codex"));
}

#[test]
fn update_rolls_back_source_and_first_deployment_if_external_second_target_differs() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "old");
    let external = manager.target_root(Target::Codex).join("demo");
    ensure_root(external.parent().unwrap()).unwrap();
    copy_skill(&source, &external).unwrap();
    let installed = manager
        .install(
            &source,
            "demo",
            both(),
            Some(SkillSource {
                repo: repo(),
                path: "demo".into(),
            }),
            None,
        )
        .unwrap();
    let incoming = skill(temp.path(), "next", "new");
    assert!(manager.update(&installed, &incoming).is_err());
    assert_eq!(
        hash(&PathBuf::from(&installed.managed_path)).unwrap(),
        installed.content_hash
    );
    assert_eq!(
        hash(&manager.target_root(Target::ClaudeCli).join("demo")).unwrap(),
        installed.content_hash
    );
    assert_eq!(hash(&external).unwrap(), installed.content_hash);
    assert_eq!(
        manager.load().unwrap().skills[0].content_hash,
        installed.content_hash
    );
    assert_eq!(manager.backups().unwrap().backups[0].reason, "update");
}

#[test]
fn update_preserves_baseline_and_refuses_locally_modified_source() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "old");
    let installed = manager
        .install(
            &source,
            "demo",
            both(),
            Some(SkillSource {
                repo: repo(),
                path: "demo".into(),
            }),
            None,
        )
        .unwrap();
    let incoming = skill(temp.path(), "next", "new");
    manager.update(&installed, &incoming).unwrap();
    let updated = manager.load().unwrap().skills[0].clone();
    assert_eq!(updated.content_hash, hash(&incoming).unwrap());
    assert_eq!(
        hash(&manager.target_root(Target::Codex).join("demo")).unwrap(),
        updated.content_hash
    );
    fs::write(
        PathBuf::from(&updated.managed_path).join(MARKER),
        "# Local changes",
    )
    .unwrap();
    assert!(manager.catalog().unwrap().skills[0].local_modified);
    assert_eq!(
        manager.load().unwrap().skills[0].content_hash,
        updated.content_hash
    );
    assert!(manager.update(&updated, &source).is_err());
}

#[test]
fn migration_moves_only_owned_skills_and_rolls_back_on_collision() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "old");
    manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let second = skill(temp.path(), "second", "second");
    manager
        .install(&second, "second", both(), None, None)
        .unwrap();
    let shared = manager.home.join(".agents/skills");
    let conflict = skill(&shared, "second", "unmanaged");
    let before = hash(&conflict).unwrap();
    let settings = StorageSettings {
        location: StorageLocation::Agents,
        sync_method: SyncMethod::Copy,
    };
    assert!(manager.settings(settings.clone()).is_err());
    assert!(!shared.join("demo").exists());
    assert!(manager.data.join("skills/demo").exists());
    assert_eq!(hash(&conflict).unwrap(), before);
    assert_eq!(
        manager.load().unwrap().settings.location,
        StorageLocation::App
    );
    fs::rename(&conflict, shared.join("unmanaged")).unwrap();
    manager.settings(settings).unwrap();
    assert!(shared.join("demo/SKILL.md").exists());
    assert!(!manager.data.join("skills/demo").exists());
    assert!(shared.join("unmanaged").exists());
    manager
        .settings(StorageSettings {
            location: StorageLocation::App,
            sync_method: SyncMethod::Copy,
        })
        .unwrap();
    assert!(manager.data.join("skills/demo").exists());
    assert!(shared.join("unmanaged").exists());
}

#[test]
fn managed_link_targets_must_be_direct_and_absolute() {
    let temp = tempdir().unwrap();
    let managed = skill(temp.path(), "managed", "body");
    let other = skill(temp.path(), "other", "other");
    assert!(is_direct_target(&managed, &managed).unwrap());
    assert!(!is_direct_target(Path::new("managed"), &managed).unwrap());
    assert!(!is_direct_target(&other, &managed).unwrap());
    let mut indirect = other.as_os_str().to_os_string();
    indirect.push(std::path::MAIN_SEPARATOR_STR);
    indirect.push("..");
    indirect.push(std::path::MAIN_SEPARATOR_STR);
    indirect.push("managed");
    assert!(!is_direct_target(Path::new(&indirect), &managed).unwrap());
    let alias = temp.path().join("alias");
    if link_dir(&managed, &alias).is_ok() {
        assert!(!is_direct_target(&alias, &managed).unwrap());
    }
    #[cfg(windows)]
    {
        let ordinary = std::env::temp_dir().join(temp.path().file_name().unwrap()).join("managed");
        assert!(is_direct_target(&ordinary, &managed.canonicalize().unwrap()).unwrap());
    }
}

#[test]
fn auto_sync_falls_back_and_explicit_symlink_is_atomic() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "body");
    manager.settings(StorageSettings::default()).unwrap();
    let installed = manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    assert!(installed.deployments.values().all(|deployment| [
        SyncMethod::Copy,
        SyncMethod::Symlink
    ]
    .contains(&deployment.method)));
    let result = manager.settings(StorageSettings {
        location: StorageLocation::App,
        sync_method: SyncMethod::Symlink,
    });
    match result {
        Ok(()) => {
            let current = manager.load().unwrap().skills[0].clone();
            assert!(current
                .deployments
                .values()
                .all(|deployment| deployment.method == SyncMethod::Symlink));
            let incoming = skill(temp.path(), "new", "updated");
            manager.update(&current, &incoming).unwrap();
            assert_eq!(
                fs::read_to_string(
                    manager
                        .target_root(Target::Codex)
                        .join("demo/scripts/example.txt")
                )
                .unwrap(),
                "updated"
            );
        }
        Err(error) => {
            assert!(error.to_string().contains("软链接"));
            assert_eq!(
                manager.load().unwrap().settings.sync_method,
                SyncMethod::Auto
            );
        }
    }
    manager
        .settings(StorageSettings {
            location: StorageLocation::App,
            sync_method: SyncMethod::Copy,
        })
        .unwrap();
    manager.uninstall(&installed.id).unwrap();
    assert!(source.exists());
}

#[test]
fn storage_alias_and_source_links_are_rejected_when_os_supports_links() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "body");
    let alias = temp.path().join("alias");
    if link_dir(&source, &alias).is_err() {
        return;
    }
    assert!(manager
        .install(&alias, "alias", both(), None, None)
        .is_err());
    manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    ensure_root(&manager.home.join(".agents")).unwrap();
    link_dir(
        &manager.data.join("skills"),
        &manager.home.join(".agents/skills"),
    )
    .unwrap();
    assert!(manager
        .settings(StorageSettings {
            location: StorageLocation::Agents,
            sync_method: SyncMethod::Copy
        })
        .is_err());
    assert!(manager.data.join("skills/demo").exists());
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

#[test]
fn restoring_modified_remote_backup_keeps_local_edit_protection() {
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "remote");
    let installed = manager
        .install(
            &source,
            "demo",
            SkillTargets::default(),
            Some(SkillSource {
                repo: repo(),
                path: "demo".into(),
            }),
            None,
        )
        .unwrap();
    fs::write(
        PathBuf::from(&installed.managed_path).join(MARKER),
        "# Local edits",
    )
    .unwrap();
    manager.uninstall(&installed.id).unwrap();
    let backup = manager.backups().unwrap().backups.remove(0);
    manager
        .restore(&backup.backup_id, SkillTargets::default())
        .unwrap();
    let restored = manager.catalog().unwrap().skills.remove(0);
    assert!(restored.local_modified);
    assert_eq!(restored.content_hash, installed.content_hash);
    assert!(manager.update(&restored, &source).is_err());
}

#[test]
fn root_and_nested_repository_skills_have_stable_paths() {
    let temp = tempdir().unwrap();
    let root = skill(temp.path(), "archive", "root");
    skill(&root.join("nested"), "demo", "nested");
    skill(&root.join(".claude/skills"), "hidden", "hidden");
    let repository = remote::Repository {
        root,
        repo: repo(),
        _temp: temp,
    };
    let skills = remote::discover(&repository).unwrap();
    assert_eq!(skills.len(), 3);
    assert!(skills
        .iter()
        .any(|skill| skill.source.path.is_empty() && skill.directory == "skills"));
    assert!(skills
        .iter()
        .any(|skill| skill.source.path == "nested/demo"));
    assert!(skills
        .iter()
        .any(|skill| skill.source.path == ".claude/skills/hidden"));
}

#[tokio::test]
#[ignore = "requires public GitHub network access"]
async fn live_repository_download_install_and_update_check() {
    let source = SkillRepo {
        host: "github.com".into(),
        owner: "vercel-labs".into(),
        name: "skills".into(),
        branch: String::new(),
        enabled: true,
    };
    let repository = remote::fetch_repo(source).await.unwrap();
    let candidates = remote::discover(&repository).unwrap();
    assert!(!candidates.is_empty());
    let candidate = candidates
        .iter()
        .find(|skill| skill.directory == "find-skills")
        .unwrap();
    let (_temp, manager) = fixture();
    let source_path = repository.root.join(&candidate.source.path);
    let installed = manager
        .install(
            &source_path,
            &candidate.directory,
            both(),
            Some(candidate.source.clone()),
            Some(candidate.readme_url.clone()),
        )
        .unwrap();
    manager.update(&installed, &source_path).unwrap();
    manager.uninstall(&installed.id).unwrap();
    let backup = manager.backups().unwrap().backups.remove(0);
    manager.restore(&backup.backup_id, both()).unwrap();
    assert_eq!(manager.load().unwrap().skills.len(), 1);
}

#[tokio::test]
#[ignore = "requires public skills.sh network access"]
async fn live_skills_sh_search_contract() {
    let result = remote::search("find skills".into(), 5, 0).await.unwrap();
    assert!(!result.skills.is_empty());
    assert!(result
        .skills
        .iter()
        .all(|skill| skill.search_hint && skill.source.repo.host == "github.com"));
}

#[test]
fn repository_coordinates_and_gitlab_urls_are_validated() {
    let mut source = repo();
    for name in ["../other", "a/b", "evil?key=value", "NUL"] {
        source.name = name.into();
        assert!(remote::validate_repo(&source).is_err());
    }
    source = repo();
    source.host = "gitlab.example.com".into();
    source.owner = "group/team".into();
    source.branch = "feature/skills".into();
    let url = remote::archive_url(&source).unwrap();
    assert!(url.path().contains("group%2Fteam%2Fskills"));
    assert_eq!(
        url.query_pairs().find(|(key, _)| key == "sha").unwrap().1,
        "feature/skills"
    );
    source.host = "github.com@evil.example".into();
    assert!(remote::validate_repo(&source).is_err());
}

#[test]
fn skills_sh_resolves_unique_metadata_and_reports_unsupported_sources() {
    let bytes = br#"{"count":2,"skills":[{"id":"one","skillId":"demo","name":"Demo","source":"owner/repo","installs":7},{"id":"bad","skillId":"../../x","name":"bad","source":"owner/repo"}]}"#;
    let search = remote::parse_search(bytes, 20).unwrap();
    assert_eq!(search.skills.len(), 1);
    assert_eq!(search.failures.len(), 1);
    assert!(search.skills[0].search_hint);
    assert_eq!(search.total_count, 21);
    let temp = tempdir().unwrap();
    skill(temp.path(), "demo", "first");
    let repository = remote::Repository {
        root: temp.path().to_path_buf(),
        repo: repo(),
        _temp: temp,
    };
    assert_eq!(
        remote::resolve_skill(&repository, &search.skills[0])
            .unwrap()
            .source
            .path,
        "demo"
    );
    skill(&repository.root.join("nested"), "demo", "second");
    assert!(remote::resolve_skill(&repository, &search.skills[0]).is_err());
}

#[test]
fn zip_rejects_traversal_absolute_names_links_and_case_collisions() {
    for name in [
        "../outside",
        "/outside",
        "C:/outside",
        "nested/../../outside",
        "nested\\outside",
        "NUL.txt",
    ] {
        let temp = tempdir().unwrap();
        let bytes = zip_bytes(&[(name, "bad")]);
        assert!(
            extract_zip(Cursor::new(bytes), temp.path()).is_err(),
            "{name}"
        );
        assert_eq!(fs::read_dir(temp.path()).unwrap().count(), 0);
    }
    let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
    writer
        .add_symlink("link", "../outside", SimpleFileOptions::default())
        .unwrap();
    let temp = tempdir().unwrap();
    assert!(extract_zip(
        Cursor::new(writer.finish().unwrap().into_inner()),
        temp.path()
    )
    .is_err());
    assert!(extract_zip(
        Cursor::new(zip_bytes(&[
            ("demo/SKILL.md", "one"),
            ("Demo/skill.md", "two")
        ])),
        temp.path()
    )
    .is_err());
}

#[test]
fn zip_limits_declared_size_and_entry_count_before_writing() {
    let mut bytes = zip_bytes(&[("demo/SKILL.md", "test")]);
    let central = bytes
        .windows(4)
        .position(|window| window == b"PK\x01\x02")
        .unwrap();
    bytes[central + 24..central + 28].copy_from_slice(&((MAX_FILE + 1) as u32).to_le_bytes());
    let temp = tempdir().unwrap();
    assert!(extract_zip(Cursor::new(bytes), temp.path()).is_err());
    let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for index in 0..=MAX_FILES {
        writer
            .start_file(format!("file-{index}"), SimpleFileOptions::default())
            .unwrap();
    }
    assert!(extract_zip(
        Cursor::new(writer.finish().unwrap().into_inner()),
        temp.path()
    )
    .is_err());
    assert_eq!(fs::read_dir(temp.path()).unwrap().count(), 0);
}

#[test]
fn zip_extracts_multiple_skills_without_executing_scripts() {
    let temp = tempdir().unwrap();
    let bytes = zip_bytes(&[
        ("demo/SKILL.md", "# Demo"),
        ("second/SKILL.md", "# Second"),
        ("demo/script.sh", "exit 99"),
    ]);
    extract_zip(Cursor::new(bytes), temp.path()).unwrap();
    assert_eq!(find_skills(temp.path()).unwrap().len(), 2);
    assert_eq!(
        fs::read_to_string(temp.path().join("demo/script.sh")).unwrap(),
        "exit 99"
    );
}

#[test]
fn rollback_preserves_concurrently_changed_new_content_and_keeps_recovery_copy() {
    let temp = tempdir().unwrap();
    let old = skill(temp.path(), "old", "old");
    let new = skill(temp.path(), "new", "new");
    let mut transaction = Transaction::default();
    transaction
        .replace(&old, Some(&new), SyncMethod::Copy)
        .unwrap();
    fs::write(old.join(MARKER), "# Concurrent edits").unwrap();
    let failures = transaction.rollback();
    assert_eq!(failures.len(), 1);
    assert!(failures[0].contains("恢复副本"));
    assert_eq!(
        fs::read_to_string(old.join(MARKER)).unwrap(),
        "# Concurrent edits"
    );
}

#[test]
fn discovery_result_and_manifest_match_frontend_contract() {
    let result = DiscoveryResult::default();
    let json = serde_json::to_value(result).unwrap();
    assert!(json.get("totalCount").is_some());
    let (temp, manager) = fixture();
    let source = skill(temp.path(), "demo", "body");
    manager
        .install(&source, "demo", both(), None, None)
        .unwrap();
    let json = serde_json::to_value(manager.catalog().unwrap()).unwrap();
    assert_eq!(json["skills"][0]["targets"]["claudeCli"], true);
    assert_eq!(json["settings"]["syncMethod"], "copy");
    assert_eq!(
        json["skills"][0]["syncErrors"],
        serde_json::to_value(BTreeMap::<String, String>::new()).unwrap()
    );
}
