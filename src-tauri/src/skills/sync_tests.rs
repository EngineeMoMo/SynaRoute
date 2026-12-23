//! 归属、同步、接管与体检。所有目录都在临时目录里，不碰真实的工具目录。

use super::doctor::{EntryKind, IssueCode};
use super::plan::Action;
use super::{files::*, manager::Manager, model::*};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

const BOTH: SkillTargets = SkillTargets {
    claude_cli: true,
    codex: true,
    antigravity: false,
};
const ALL: SkillTargets = SkillTargets {
    antigravity: true,
    ..BOTH
};
const CODEX: SkillTargets = SkillTargets {
    claude_cli: false,
    ..BOTH
};
const ANTIGRAVITY: SkillTargets = SkillTargets {
    claude_cli: false,
    codex: false,
    antigravity: true,
};

/// 已装好三个工具的环境。
fn fixture(method: SyncMethod) -> (TempDir, Manager) {
    let temp = skill_tempdir().unwrap();
    let manager = Manager::with_roots(
        temp.path().join("data"),
        temp.path().join("home"),
        None,
        None,
    )
    .unwrap();
    for target in TARGETS {
        fs::create_dir_all(manager.target_root(target).parent().unwrap()).unwrap();
    }
    let mut manifest = Manifest::default();
    manifest.settings.sync_method = method;
    manager.save(&manifest).unwrap();
    (temp, manager)
}

fn skill(root: &Path, name: &str, body: &str) -> PathBuf {
    let path = root.join(name);
    fs::create_dir_all(path.join("scripts")).unwrap();
    let text = format!("---\nname: {name}\ndescription: test\n---\n{body}");
    fs::write(path.join(MARKER), text).unwrap();
    fs::write(path.join("scripts/run.py"), body).unwrap();
    path
}

fn install(manager: &Manager, source: &Path, targets: SkillTargets) -> ManagedSkill {
    let name = source.file_name().unwrap().to_string_lossy();
    manager.install(source, &name, targets, None, None).unwrap()
}

fn settings(manager: &Manager) -> StorageSettings {
    manager.load().unwrap().settings
}

fn actions(manager: &Manager) -> Vec<(String, String, Action)> {
    manager
        .preview(&settings(manager))
        .unwrap()
        .items
        .into_iter()
        .map(|item| (item.directory, item.target, item.action))
        .collect()
}

fn body(path: &Path) -> String {
    fs::read_to_string(path.join("scripts/run.py")).unwrap()
}

/// 整棵目录树的样子：文件内容、链接指向、目录本身。不跟随链接。
fn snapshot(root: &Path) -> BTreeMap<PathBuf, String> {
    fn visit(path: &Path, seen: &mut BTreeMap<PathBuf, String>) {
        for entry in fs::read_dir(path).unwrap() {
            let path = entry.unwrap().path();
            let state = if is_link(&path) {
                format!("link {}", fs::read_link(&path).unwrap().display())
            } else if path.is_dir() {
                visit(&path, seen);
                "dir".into()
            } else {
                format!("file {:?}", fs::read(&path).unwrap())
            };
            seen.insert(path, state);
        }
    }
    let mut seen = BTreeMap::new();
    visit(root, &mut seen);
    seen
}

#[test]
fn antigravity_always_gets_a_real_directory() {
    let (temp, manager) = fixture(SyncMethod::Symlink);
    let installed = install(&manager, &skill(temp.path(), "演示 技能", "v1"), ALL);
    let at = |target| manager.target_root(target).join("演示 技能");

    assert!(is_link(&at(Target::ClaudeCli)));
    assert!(is_link(&at(Target::Codex)));
    assert!(!is_link(&at(Target::Antigravity)));
    assert_eq!(body(&at(Target::Antigravity)), "v1");
    assert_eq!(actions(&manager), []);

    // 改了主副本：链接立即生效，副本要同步一次，源里已删的文件不残留。
    let managed = PathBuf::from(&installed.managed_path);
    fs::write(managed.join("scripts/run.py"), "v2").unwrap();
    fs::write(managed.join("extra.md"), "extra").unwrap();
    manager.resync(None).unwrap();
    assert!(at(Target::Antigravity).join("extra.md").exists());
    fs::remove_file(managed.join("extra.md")).unwrap();
    assert_eq!(
        actions(&manager),
        [("演示 技能".into(), "antigravity".into(), Action::Update)]
    );
    manager.resync(None).unwrap();
    assert_eq!(body(&at(Target::Antigravity)), "v2");
    assert!(!at(Target::Antigravity).join("extra.md").exists());
}

#[test]
fn a_missing_antigravity_is_never_created_and_never_blocks_other_tools() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let gemini = manager.home.join(".gemini");
    fs::remove_dir_all(&gemini).unwrap();

    let root = &manager.catalog().unwrap().roots[2];
    assert_eq!(root.status, RootStatus::NotInstalled);
    assert!(!root.available);
    let error = manager.set_target(&installed.id, "antigravity", true);
    assert!(error.unwrap_err().to_string().contains("没有检测到"));
    assert!(!gemini.exists());

    // 启用之后工具被卸载：设置保留，同步跳过它，其他工具照常。
    fs::create_dir_all(gemini.join("config")).unwrap();
    manager
        .set_target(&installed.id, "antigravity", true)
        .unwrap();
    fs::remove_dir_all(&gemini).unwrap();
    remove_entry(&manager.target_root(Target::Codex).join("demo")).unwrap();
    let result = manager.resync(None).unwrap();
    assert_eq!(result.skipped, ["antigravity"]);
    assert_eq!(result.completed, ["demo · codex"]);
    assert!(result.failures.is_empty());
    assert!(!gemini.exists());
    assert!(manager.load().unwrap().skills[0].targets.antigravity);
    manager.uninstall(&installed.id).unwrap();
}

/// Python 脚本跑过一次就会多出 `__pycache__`，不能当成用户改了内容。
#[test]
fn generated_files_do_not_turn_a_copy_into_a_modified_one() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let copy = manager.target_root(Target::Codex).join("demo");
    fs::create_dir(copy.join("scripts/__pycache__")).unwrap();
    fs::write(copy.join("scripts/__pycache__/run.pyc"), "cache").unwrap();
    fs::write(copy.join("Thumbs.db"), "cache").unwrap();
    assert!(manager.catalog().unwrap().skills[0].sync_errors.is_empty());
    assert_eq!(actions(&manager), []);
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!copy.exists());
}

/// 忽略规则上线前，清单、部署记录和备份里的哈希都算进了 `.DS_Store` 这类文件。
#[test]
fn hashes_written_before_the_ignore_list_are_still_recognised() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let managed = PathBuf::from(&installed.managed_path);
    let copy = manager.target_root(Target::Codex).join("demo");
    for place in [&managed, &copy] {
        fs::write(place.join(".DS_Store"), "finder").unwrap();
        fs::create_dir(place.join(".git")).unwrap();
        fs::write(place.join(".git/HEAD"), "ref").unwrap();
    }
    let old = digests(&managed, Scope::All).unwrap();
    assert_ne!(old.plain, installed.content_hash);
    let mut manifest = manager.load().unwrap();
    manifest.skills[0].content_hash = old.plain.clone();
    let deployment = manifest.skills[0].deployments.get_mut("codex").unwrap();
    deployment.hash = old.plain;
    deployment.secure_hash = Some(old.secure);
    manager.save(&manifest).unwrap();

    let current = manager.catalog().unwrap().skills.remove(0);
    assert!(!current.local_modified);
    assert!(current.sync_errors.is_empty(), "{:?}", current.sync_errors);

    let backup = manager.backup(&current, &managed, "test").unwrap();
    assert_eq!(manager.backups().unwrap().backups.len(), 1);
    let incoming = skill(temp.path(), "incoming", "v2");
    manager.update(&current, &incoming).unwrap();
    assert_eq!(body(&copy), "v2");
    manager.uninstall(&installed.id).unwrap();
    assert!(!copy.exists());

    // 恢复后按新口径记基准，不会一直显示「本地已修改」。
    manager.restore(&backup.backup_id, CODEX).unwrap();
    assert!(!manager.catalog().unwrap().skills[0].local_modified);
}

#[test]
fn adopting_an_identical_original_backs_it_up_and_then_links_it() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let original = skill(&manager.target_root(Target::Codex), "demo", "v1");
    fs::create_dir(original.join("__pycache__")).unwrap();
    fs::write(original.join("__pycache__/x.pyc"), "cache").unwrap();
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), BOTH);
    assert!(installed.external_targets.codex);
    assert!(!is_link(&original));
    // 保留原目录时停用会报错，接管之后可以停用。
    assert!(manager.set_target(&installed.id, "codex", false).is_err());

    manager.adopt(&installed.id, "codex").unwrap();
    assert!(is_link(&original));
    let backups = manager.backups().unwrap().backups;
    assert_eq!(backups[0].reason, "adopt");
    let saved = manager
        .data
        .join("skill-backups")
        .join(&backups[0].backup_id)
        .join("skill");
    assert_eq!(body(&saved), "v1");
    assert!(saved.join("__pycache__/x.pyc").exists());

    let current = manager.catalog().unwrap().skills.remove(0);
    assert!(!current.external_targets.codex);
    assert!(current.sync_errors.is_empty());
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!exists(&original));
    assert_eq!(body(Path::new(&installed.managed_path)), "v1");
}

#[test]
fn adoption_refuses_different_content_and_version_history() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let original = skill(&manager.target_root(Target::Codex), "demo", "v1");
    fs::create_dir(original.join(".git")).unwrap();
    fs::write(original.join(".git/HEAD"), "ref").unwrap();
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), BOTH);
    let error = manager.adopt(&installed.id, "codex").unwrap_err();
    assert!(error.to_string().contains(".git"), "{error}");

    fs::remove_dir_all(original.join(".git")).unwrap();
    fs::write(original.join("scripts/run.py"), "mine").unwrap();
    let before = snapshot(&manager.home);
    assert!(manager.adopt(&installed.id, "codex").is_err());
    assert_eq!(snapshot(&manager.home), before);
    assert!(manager.backups().unwrap().backups.is_empty());
}

#[test]
fn importing_from_a_tool_can_adopt_the_original_in_one_step() {
    let (_temp, manager) = fixture(SyncMethod::Auto);
    let original = skill(&manager.target_root(Target::Codex), "demo", "v1");
    let kept = skill(&manager.target_root(Target::Codex), "kept", "v1");
    manager
        .import(&kept, SkillTargets::default(), false)
        .unwrap();
    assert!(!is_link(&kept));

    let targets = SkillTargets {
        claude_cli: true,
        ..SkillTargets::default()
    };
    let installed = manager.import(&original, targets, true).unwrap();
    assert_eq!(installed.targets, BOTH);
    assert!(is_link(&original));
    assert_eq!(body(&original), "v1");
    assert_eq!(manager.backups().unwrap().backups.len(), 1);
    assert_eq!(actions(&manager), []);
}

/// 同一个技能散在几个工具里：第一份成为主副本，其余内容相同的直接接管，不同的报出来。
#[test]
fn importing_everything_merges_identical_originals_and_reports_different_ones() {
    let (_temp, manager) = fixture(SyncMethod::Auto);
    let place = |target| manager.target_root(target);
    let paths = [
        skill(&place(Target::ClaudeCli), "shared", "v1"),
        skill(&place(Target::Codex), "shared", "v1"),
        skill(&place(Target::ClaudeCli), "split", "one"),
        skill(&place(Target::Codex), "split", "two"),
    ];
    let result = manager.import_all(&paths, &SkillTargets::default(), true);
    assert_eq!(result.completed.len(), 3, "{result:?}");
    assert!(result.failures[0].error.contains("内容不同"));
    assert!(is_link(&paths[0]) && is_link(&paths[1]) && is_link(&paths[2]));
    assert_eq!(body(&paths[3]), "two");
    let skills = manager.catalog().unwrap().skills;
    assert_eq!(skills.len(), 2);
    assert_eq!(skills[0].targets, BOTH);

    // 不接管时不改原目录，重复的只算跳过。
    let kept = [
        skill(&place(Target::ClaudeCli), "kept", "v1"),
        skill(&place(Target::Codex), "kept", "v1"),
    ];
    let result = manager.import_all(&kept, &SkillTargets::default(), false);
    assert_eq!((result.completed.len(), result.skipped.len()), (1, 1));
    assert!(!is_link(&kept[0]) && !is_link(&kept[1]));

    // 两边都读不了不等于内容相同。
    let main_copy = manager.data.join("skills/kept");
    fs::remove_dir_all(&main_copy).unwrap();
    let inner = kept[1].join("inner");
    link_dir(&kept[0].canonicalize().unwrap(), &inner).unwrap();
    let result = manager.import_all(&kept[1..], &SkillTargets::default(), false);
    assert_eq!((result.failures.len(), result.skipped.len()), (1, 0));
}

#[test]
fn a_lost_main_copy_can_still_be_disabled_and_uninstalled() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let linked = install(&manager, &skill(temp.path(), "linked", "v1"), BOTH);
    let copied = install(&manager, &skill(temp.path(), "copied", "v1"), ANTIGRAVITY);
    for skill in [&linked, &copied] {
        fs::remove_dir_all(&skill.managed_path).unwrap();
    }
    let catalog = manager.catalog().unwrap();
    assert!(catalog
        .skills
        .iter()
        .all(|skill| skill.sync_errors.contains_key("source")));

    manager.set_target(&linked.id, "codex", false).unwrap();
    assert!(!exists(&manager.target_root(Target::Codex).join("linked")));
    let result = manager.uninstall(&linked.id).unwrap();
    assert_eq!(result.backup_path, None);
    assert!(!exists(
        &manager.target_root(Target::ClaudeCli).join("linked")
    ));

    let result = manager.uninstall(&copied.id).unwrap();
    let backup = PathBuf::from(result.backup_path.unwrap());
    assert_eq!(body(&backup.join("skill")), "v1");
    assert!(manager.load().unwrap().skills.is_empty());
}

/// 文件已经换好、清单还没写就中断。再同步一次应当恢复正常，而不是报「已被修改」。
#[test]
fn an_interrupted_sync_heals_on_the_next_run() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let installed = install(
        &manager,
        &skill(temp.path(), "demo", "v1"),
        SkillTargets {
            antigravity: true,
            ..CODEX
        },
    );
    let mut manifest = manager.load().unwrap();
    // 链接建好了但没有记录；副本已是新内容而记录还是旧的。
    manifest.skills[0].deployments.remove("codex");
    let managed = PathBuf::from(&installed.managed_path);
    let copy = manager.target_root(Target::Antigravity).join("demo");
    for place in [&managed, &copy] {
        fs::write(place.join("scripts/run.py"), "v2").unwrap();
    }
    manager.save(&manifest).unwrap();

    let result = manager.resync(None).unwrap();
    assert!(result.failures.is_empty(), "{:?}", result.failures);
    assert!(manager.catalog().unwrap().skills[0].sync_errors.is_empty());
    assert!(manager.load().unwrap().skills[0]
        .deployments
        .contains_key("codex"));
    assert_eq!(actions(&manager), []);
    for target in ["codex", "antigravity"] {
        manager.set_target(&installed.id, target, false).unwrap();
    }
    assert!(!exists(&copy));
}

#[test]
fn links_made_by_other_tools_are_left_alone() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let foreign = skill(&temp.path().join("other"), "demo", "theirs");
    let place = manager.target_root(Target::Codex).join("demo");
    ensure_root(place.parent().unwrap()).unwrap();
    link_dir(&foreign.canonicalize().unwrap(), &place).unwrap();
    let before = snapshot(&manager.home);

    let source = skill(temp.path(), "demo", "ours");
    let refused = manager.install(&source, "demo", CODEX, None, None);
    assert!(refused.unwrap_err().to_string().contains("链接"));
    let installed = install(&manager, &source, SkillTargets::default());
    for enabled in [true, false] {
        let _ = manager.set_target(&installed.id, "codex", enabled);
        assert_eq!(snapshot(&manager.home), before);
    }
    assert!(manager.adopt(&installed.id, "codex").is_err());
    manager.uninstall(&installed.id).unwrap();
    assert_eq!(snapshot(&manager.home), before);
    assert_eq!(body(&foreign), "theirs");
}

/// 主副本放在 `~/.agents/skills` 时，别的工具也会建指向那里的链接。
#[test]
fn links_into_the_shared_directory_need_a_record_to_count_as_ours() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let mut moved = settings(&manager);
    moved.location = StorageLocation::Agents;
    manager.settings(moved, None).unwrap();
    let installed = install(
        &manager,
        &skill(temp.path(), "demo", "v1"),
        SkillTargets {
            claude_cli: true,
            ..SkillTargets::default()
        },
    );
    let theirs = manager.target_root(Target::Codex).join("demo");
    ensure_root(theirs.parent().unwrap()).unwrap();
    link_dir(
        &Path::new(&installed.managed_path).canonicalize().unwrap(),
        &theirs,
    )
    .unwrap();
    assert_eq!(actions(&manager), []);
    // 明确接管之后才算我们的，停用时会移除。
    manager.adopt(&installed.id, "codex").unwrap();
    manager.set_target(&installed.id, "codex", false).unwrap();
    assert!(!exists(&theirs));
    link_dir(
        &Path::new(&installed.managed_path).canonicalize().unwrap(),
        &theirs,
    )
    .unwrap();
    let result = manager.uninstall(&installed.id).unwrap();
    assert_eq!(result.preserved_targets, ["codex"]);
    assert!(is_link(&theirs));
    assert!(!exists(
        &manager.target_root(Target::ClaudeCli).join("demo")
    ));
}

#[test]
fn preview_writes_nothing_and_a_second_sync_has_nothing_to_do() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    install(&manager, &skill(temp.path(), "demo", "v1"), ALL);
    // 旧版「自动」退回复制留下的副本，预览后才换成链接。
    let mut manifest = manager.load().unwrap();
    manifest.settings.sync_method = SyncMethod::Auto;
    manager.save(&manifest).unwrap();
    assert!(manager.catalog().unwrap().skills[0].sync_errors.is_empty());

    let before = snapshot(temp.path());
    let plan = manager.preview(&settings(&manager)).unwrap();
    manager.diagnose().unwrap();
    assert_eq!(snapshot(temp.path()), before);
    let targets: Vec<_> = plan.items.iter().map(|item| item.target.as_str()).collect();
    assert_eq!(targets, ["claude-cli", "codex"]);

    let result = manager.resync(Some(&plan.token)).unwrap();
    assert_eq!(result.completed.len(), 2);
    assert!(is_link(&manager.target_root(Target::Codex).join("demo")));
    let after = snapshot(temp.path());
    assert!(manager
        .preview(&settings(&manager))
        .unwrap()
        .items
        .is_empty());
    manager.resync(None).unwrap();
    assert_eq!(snapshot(temp.path()), after);
}

#[test]
fn a_plan_is_refused_once_the_directories_have_changed() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), BOTH);
    fs::write(
        Path::new(&installed.managed_path).join("scripts/run.py"),
        "v2",
    )
    .unwrap();
    let plan = manager.preview(&settings(&manager)).unwrap();
    let copy = manager.target_root(Target::Codex).join("demo");
    fs::write(copy.join("scripts/run.py"), "mine").unwrap();
    let before = snapshot(temp.path());
    let mut next = settings(&manager);
    next.sync_method = SyncMethod::Symlink;
    for error in [
        manager.resync(Some(&plan.token)).map(|_| ()).unwrap_err(),
        manager.settings(next, Some(&plan.token)).unwrap_err(),
    ] {
        assert!(error.to_string().contains("重新预览"), "{error}");
    }
    assert_eq!(snapshot(temp.path()), before);
}

#[test]
fn one_conflict_does_not_hold_back_the_rest() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    for name in ["alpha", "beta"] {
        let installed = install(&manager, &skill(temp.path(), name, "v1"), BOTH);
        fs::write(
            Path::new(&installed.managed_path).join("scripts/run.py"),
            "v2",
        )
        .unwrap();
    }
    let edited = manager.target_root(Target::ClaudeCli).join("alpha");
    fs::write(edited.join("scripts/run.py"), "mine").unwrap();
    let result = manager.resync(None).unwrap();
    assert_eq!(
        result.completed,
        ["alpha · codex", "beta · claude-cli", "beta · codex"]
    );
    assert_eq!(result.failures.len(), 1);
    assert_eq!(result.failures[0].key, "alpha · claude-cli");
    assert_eq!(body(&edited), "mine");
    assert_eq!(body(&manager.target_root(Target::Codex).join("beta")), "v2");
}

#[test]
fn an_unusable_target_root_is_reported_and_skipped() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    fs::write(
        Path::new(&installed.managed_path).join("scripts/run.py"),
        "v2",
    )
    .unwrap();
    let elsewhere = temp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    let claude = manager.target_root(Target::ClaudeCli);
    link_dir(&elsewhere.canonicalize().unwrap(), &claude).unwrap();
    assert!(manager
        .set_target(&installed.id, "claude-cli", true)
        .is_err());
    let mut manifest = manager.load().unwrap();
    manifest.skills[0].targets.claude_cli = true;
    manager.save(&manifest).unwrap();

    let result = manager.resync(None).unwrap();
    assert_eq!(result.completed, ["demo · codex"]);
    assert_eq!(result.failures[0].key, "claude-cli");
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
    let state = &manager.catalog().unwrap().roots[0];
    assert_eq!(state.status, RootStatus::Blocked);
    assert!(!state.available);
}

/// 一个要链接、一个要副本，共用目录时会互相覆盖。
#[test]
fn two_tools_sharing_one_directory_are_both_refused() {
    let temp = skill_tempdir().unwrap();
    let home = temp.path().join("home");
    let shared = home.join(".gemini").join("config");
    fs::create_dir_all(&shared).unwrap();
    let codex = Some(shared.into_os_string());
    let manager = Manager::with_roots(temp.path().join("data"), home, None, codex).unwrap();
    let source = skill(temp.path(), "demo", "v1");
    let installed = install(&manager, &source, SkillTargets::default());
    for target in ["codex", "antigravity"] {
        let error = manager.set_target(&installed.id, target, true).unwrap_err();
        assert!(error.to_string().contains("同一个技能目录"), "{error}");
    }
    assert!(!manager.target_root(Target::Codex).exists());
    let usable: Vec<_> = manager.catalog().unwrap().roots;
    assert_eq!(
        usable.iter().map(|root| root.available).collect::<Vec<_>>(),
        [true, false, false]
    );
    manager
        .set_target(&installed.id, "claude-cli", true)
        .unwrap();
}

/// 链接目录本身不会被写入，所以只停用它自己；被它指向的那个工具照常可用。
#[test]
fn a_tool_directory_linked_to_another_one_only_disables_itself() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let codex = manager.target_root(Target::Codex);
    link_dir(
        &codex.canonicalize().unwrap(),
        &manager.target_root(Target::Antigravity),
    )
    .unwrap();
    let roots = manager.catalog().unwrap().roots;
    assert_eq!(
        roots.iter().map(|root| root.available).collect::<Vec<_>>(),
        [true, true, false]
    );
    manager.set_target(&installed.id, "codex", false).unwrap();
    manager.set_target(&installed.id, "codex", true).unwrap();
    assert!(manager
        .set_target(&installed.id, "antigravity", true)
        .is_err());
}

/// 没有技能用到的工具，它的目录有问题也不该挡住设置；用到了就要整体拒绝。
#[test]
fn only_tools_in_use_can_hold_back_a_settings_change() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let library = manager.data.join("skills").canonicalize().unwrap();
    link_dir(&library, &manager.target_root(Target::Antigravity)).unwrap();
    let mut next = settings(&manager);
    next.sync_method = SyncMethod::Copy;
    manager.settings(next.clone(), None).unwrap();
    assert!(!is_link(&manager.target_root(Target::Codex).join("demo")));

    let mut manifest = manager.load().unwrap();
    manifest.skills[0].targets.antigravity = true;
    manager.save(&manifest).unwrap();
    next.sync_method = SyncMethod::Auto;
    let error = manager.settings(next, None).unwrap_err();
    assert!(error.to_string().contains("重叠"), "{error}");
    assert_eq!(settings(&manager).sync_method, SyncMethod::Copy);
    assert_eq!(body(Path::new(&installed.managed_path)), "v1");
}

/// 清单里已经没有、但仍指向主副本库的链接，可以证明是我们留下的。
#[test]
fn abandoned_links_into_the_library_are_cleaned_up_by_a_sync() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    let library = manager.data.join("skills");
    let gone = skill(&library, "gone", "v1").canonicalize().unwrap();
    let codex = manager.target_root(Target::Codex);
    link_dir(&gone, &codex.join("gone")).unwrap();
    assert_eq!(
        actions(&manager),
        [("gone".into(), "codex".into(), Action::Remove)]
    );
    // 换设置时不顺手做，预览里也不列，两边一致。
    let mut next = settings(&manager);
    next.sync_method = SyncMethod::Symlink;
    assert!(manager.preview(&next).unwrap().items.is_empty());

    manager.resync(None).unwrap();
    assert!(!exists(&codex.join("gone")));
    assert!(gone.exists());
}

#[test]
fn changing_storage_moves_every_file_and_creates_no_unused_tool_directory() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), CODEX);
    fs::write(
        Path::new(&installed.managed_path).join("Thumbs.db"),
        "cache",
    )
    .unwrap();
    fs::remove_dir_all(manager.home.join(".gemini")).unwrap();
    let mut next = settings(&manager);
    next.location = StorageLocation::Agents;
    let plan = manager.preview(&next).unwrap();
    assert!(plan.moves_library);
    assert_eq!(plan.items[0].action, Action::Update);
    manager.settings(next, Some(&plan.token)).unwrap();

    let moved = manager.home.join(".agents/skills/demo");
    assert!(moved.join("Thumbs.db").exists());
    assert_eq!(body(&manager.target_root(Target::Codex).join("demo")), "v1");
    assert!(!manager.home.join(".gemini").exists());
    assert!(!manager.target_root(Target::ClaudeCli).exists());
    assert_eq!(actions(&manager), []);
}

#[test]
#[cfg(windows)]
fn a_directory_in_use_keeps_its_content_and_says_so() {
    use std::os::windows::fs::OpenOptionsExt;
    let (temp, manager) = fixture(SyncMethod::Copy);
    let installed = install(&manager, &skill(temp.path(), "demo", "v1"), BOTH);
    fs::write(
        Path::new(&installed.managed_path).join("scripts/run.py"),
        "v2",
    )
    .unwrap();
    let busy = manager.target_root(Target::ClaudeCli).join("demo");
    // 允许别人读，但不许改名和删除，和编辑器、终端占着目录时一样。
    let handle = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(busy.join("scripts/run.py"))
        .unwrap();
    let result = manager.resync(None).unwrap();
    assert_eq!(result.completed, ["demo · codex"]);
    assert!(result.failures[0].error.contains("占用"), "{result:?}");
    assert_eq!(body(&busy), "v1");
    drop(handle);
    assert!(manager.resync(None).unwrap().failures.is_empty());
    assert_eq!(body(&busy), "v2");
}

#[test]
fn manifests_written_before_antigravity_still_load() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    install(&manager, &skill(temp.path(), "demo", "v1"), BOTH);
    let path = manager.data.join("skills.json");
    let mut value: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    for field in ["targets", "externalTargets"] {
        let targets = value["skills"][0][field].as_object_mut().unwrap();
        assert!(targets.remove("antigravity").is_some());
    }
    fs::write(&path, value.to_string()).unwrap();
    let loaded = manager.load().unwrap();
    assert_eq!(loaded.skills[0].targets, BOTH);
    assert_eq!(loaded.version, 2);
    assert_eq!(actions(&manager), []);
}

#[test]
fn the_checkup_reports_every_kind_of_problem_without_touching_anything() {
    let (temp, manager) = fixture(SyncMethod::Copy);
    let library = manager.data.join("skills");
    let codex = manager.target_root(Target::Codex);
    let antigravity = manager.target_root(Target::Antigravity);
    let lost = install(&manager, &skill(temp.path(), "lost", "v1"), CODEX);
    let edited = install(&manager, &skill(temp.path(), "edited", "v1"), CODEX);
    let stale = install(&manager, &skill(temp.path(), "stale", "v1"), CODEX);
    install(&manager, &skill(temp.path(), "Odd_Name", "v1"), CODEX);
    fs::remove_dir_all(&lost.managed_path).unwrap();
    fs::write(codex.join("edited/scripts/run.py"), "mine").unwrap();
    fs::write(Path::new(&edited.managed_path).join("scripts/run.py"), "v2").unwrap();
    fs::write(Path::new(&stale.managed_path).join("scripts/run.py"), "v2").unwrap();
    skill(&library, "unlisted", "v1");

    // 别的工具建的链接：一条有效、一条已失效
    let other = skill(&temp.path().join("other"), "foreign", "v1");
    ensure_root(&antigravity).unwrap();
    link_dir(&other.canonicalize().unwrap(), &antigravity.join("foreign")).unwrap();
    let gone = skill(&temp.path().join("other"), "gone", "v1");
    link_dir(&gone.canonicalize().unwrap(), &codex.join("gone")).unwrap();
    fs::remove_dir_all(&gone).unwrap();
    skill(&codex, "foreign", "v1");
    skill(&codex, ".system", "v1");
    skill(&manager.home.join(".agents/skills"), "stale", "v1");

    let staging = codex.parent().unwrap().join(format!("{STAGING_PREFIX}x"));
    fs::create_dir(&staging).unwrap();
    let claude = manager.target_root(Target::ClaudeCli);
    link_dir(&other.canonicalize().unwrap(), &claude).unwrap();
    let mut manifest = manager.load().unwrap();
    let record = manifest.skills[0].deployments["codex"].clone();
    manifest.skills[0]
        .deployments
        .insert("removed-tool".into(), record);
    manager.save(&manifest).unwrap();

    let before = snapshot(temp.path());
    let report = manager.diagnose().unwrap();
    assert_eq!(snapshot(temp.path()), before);
    let found = |code: IssueCode| -> Vec<(Option<&str>, Option<&str>)> {
        report
            .issues
            .iter()
            .filter(|issue| issue.code == code)
            .map(|issue| (issue.target.as_deref(), issue.directory.as_deref()))
            .collect()
    };
    let on = |target, name| vec![(Some(target), Some(name))];
    assert_eq!(found(IssueCode::SourceInvalid), [(None, Some("lost"))]);
    assert_eq!(found(IssueCode::NameMismatch), [(None, Some("Odd_Name"))]);
    assert_eq!(found(IssueCode::RootBlocked), [(Some("claude-cli"), None)]);
    assert_eq!(found(IssueCode::BrokenLink), on("codex", "gone"));
    assert_eq!(found(IssueCode::Conflict), on("codex", "edited"));
    assert_eq!(
        found(IssueCode::LinkInCopyTarget),
        on("antigravity", "foreign")
    );
    assert_eq!(found(IssueCode::OutOfSync), on("codex", "stale"));
    assert_eq!(found(IssueCode::Duplicate), on("codex", "stale"));
    assert_eq!(found(IssueCode::Unlisted), [(None, Some("unlisted"))]);
    assert_eq!(found(IssueCode::StaleRecord), on("removed-tool", "lost"));
    assert_eq!(found(IssueCode::Leftover).len(), 1);
    assert_eq!(found(IssueCode::SharedLibrary), []);

    let entry = |name: &str| {
        report
            .entries
            .iter()
            .find(|entry| entry.target == "codex" && entry.name == name)
    };
    assert!(entry(".system").is_none());
    assert!(entry("stale").unwrap().managed);
    assert_eq!(entry("gone").unwrap().kind, EntryKind::BrokenLink);
    assert_eq!(entry("foreign").unwrap().kind, EntryKind::Directory);
    assert_eq!(report.shared_names.len(), 1);
    assert_eq!(report.shared_names[0].name, "foreign");
    assert_eq!(report.shared_names[0].same, Some(true));
}

#[test]
fn keeping_the_library_in_the_shared_directory_is_pointed_out_once() {
    let (temp, manager) = fixture(SyncMethod::Auto);
    for name in ["one", "two"] {
        install(&manager, &skill(temp.path(), name, "v1"), CODEX);
    }
    let mut next = settings(&manager);
    next.location = StorageLocation::Agents;
    manager.settings(next, None).unwrap();
    let codes: Vec<_> = manager
        .diagnose()
        .unwrap()
        .issues
        .into_iter()
        .map(|issue| issue.code)
        .collect();
    assert_eq!(codes, [IssueCode::SharedLibrary]);
}
