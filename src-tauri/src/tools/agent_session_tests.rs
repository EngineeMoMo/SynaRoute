use super::*;
use serde_json::json;

fn roots(directory: &Path) -> Roots {
    Roots { claude: directory.join("claude"), grok: directory.join("grok"), desktops: vec![directory.join("desktop/claude-code-sessions")] }
}

fn write(path: &Path, value: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, value).unwrap();
}

fn cli(roots: &Roots, id: &str) -> PathBuf {
    let path = roots.claude.join("projects/project").join(format!("{id}.jsonl"));
    write(&path, &json!({"type":"user","cwd":"D:/work/project","message":{"content":[{"type":"text","text":"Fix routing"}]}}).to_string());
    path
}

fn desktop(roots: &Roots, id: &str, current: &str, prior: &[&str]) -> PathBuf {
    let path = roots.desktops[0].join("account/org").join(format!("{id}.json"));
    write(&path, &json!({"sessionId":id,"cliSessionId":current,"priorCliSessionIds":prior,"title":"Desktop title","cwd":"D:/work/project","lastActivityAt":1796100000000_i64,"isArchived":true}).to_string());
    path
}

fn grok(roots: &Roots) -> Connection {
    fs::create_dir_all(roots.grok.join("sessions/project/grok-one")).unwrap();
    write(&roots.grok.join("sessions/project/grok-one/history.jsonl"), "original history");
    let connection = Connection::open(roots.grok.join("sessions/session_search.sqlite")).unwrap();
    connection.execute_batch("CREATE TABLE session_docs(session_id TEXT PRIMARY KEY,cwd TEXT,updated_at INTEGER,title TEXT);
        INSERT INTO session_docs VALUES ('grok-one','D:/work',1796100000,'Grok title'),('grok-two','D:/elsewhere',1796100000000000,'Another title');").unwrap();
    connection
}

#[test]
fn claude_scans_user_conversations_and_excludes_sidechains() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    cli(&roots, "main");
    cli(&roots, "agent-hidden");
    let sidechain = cli(&roots, "sidechain");
    write(&sidechain, r#"{"type":"user","isSidechain":true,"message":{"content":"internal"}}"#);
    write(&roots.claude.join("projects/project/main/subagents/nested.jsonl"), r#"{"type":"user"}"#);
    let (entries, warnings) = scan(&roots, "claude").unwrap();
    assert!(warnings.is_empty(), "{warnings:?}");
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].row.title, "Fix routing");
    assert_eq!(entries[0].row.cwd, "D:/work/project");
    assert_eq!(entries[0].row.resume_command.as_deref(), Some("claude --resume main"));
}

#[test]
fn latest_custom_title_is_read_from_the_tail_of_a_large_transcript() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let path = cli(&roots, "main");
    let mut content = fs::read_to_string(&path).unwrap() + "\n";
    content.push_str(&"{\"type\":\"assistant\"}\n".repeat(15000));
    content.push_str(r#"{"type":"custom-title","customTitle":"Renamed conversation"}"#);
    write(&path, &content);
    assert_eq!(scan(&roots, "claude").unwrap().0[0].row.title, "Renamed conversation");
}

#[test]
fn desktop_merges_current_prior_and_unarchived_cli_ids() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    for id in ["current", "prior", "unarchived", "standalone"] { cli(&roots, id); }
    let path = desktop(&roots, "local_desktop", "current", &["prior"]);
    let mut value: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    value["unarchivedCliSessionId"] = json!("unarchived");
    write(&path, &value.to_string());
    let (entries, warnings) = scan(&roots, "claude").unwrap();
    assert!(warnings.is_empty());
    assert_eq!(entries.len(), 2);
    let desktop = entries.iter().find(|entry| entry.kind == Kind::Desktop).unwrap();
    assert!(desktop.row.archived);
    assert_eq!(desktop.row.title, "Desktop title");
    assert_eq!(desktop.row.resume_command.as_deref(), Some("claude --resume current"));
}

#[test]
fn duplicate_ids_have_distinct_keys_and_deletion_selects_only_one_path() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let first = cli(&roots, "same");
    let second = roots.claude.join("projects/another/same.jsonl");
    write(&second, &fs::read_to_string(&first).unwrap());
    let (entries, _) = scan(&roots, "claude").unwrap();
    assert_ne!(entries[0].row.key, entries[1].row.key);
    let selected = entries.iter().find(|entry| Path::new(&entry.row.path) == first.canonicalize().unwrap()).unwrap();
    deletion::delete(&roots, &directory.path().join("data"), "claude", &selected.row.key).unwrap();
    assert!(!first.exists());
    assert!(second.exists());
}

#[test]
fn claude_delete_backs_up_transcript_companions_and_project_index() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let path = cli(&roots, "main");
    cli(&roots, "keep");
    write(&path.with_file_name("main/subagents/agent.jsonl"), "child history");
    let index = path.with_file_name("sessions-index.json");
    write(&index, r#"{"version":1,"entries":[{"sessionId":"main"},{"sessionId":"keep"}]}"#);
    let (entries, _) = scan(&roots, "claude").unwrap();
    let entry = entries.iter().find(|entry| entry.row.id == "main").unwrap();
    let backup = deletion::delete(&roots, &directory.path().join("data"), "claude", &entry.row.key).unwrap();
    let manifest: Value = serde_json::from_slice(&fs::read(Path::new(&backup).join("manifest.json")).unwrap()).unwrap();
    assert_eq!(manifest["files"].as_array().unwrap().len(), 3);
    assert!(!path.exists());
    assert!(!path.with_file_name("main").exists());
    assert!(path.with_file_name("keep.jsonl").exists());
    let updated: Value = serde_json::from_slice(&fs::read(index).unwrap()).unwrap();
    assert_eq!(updated["entries"], json!([{"sessionId":"keep"}]));
    assert!(manifest["files"].as_array().unwrap().iter().all(|file| Path::new(file["backup"].as_str().unwrap()).exists()));
}

#[test]
fn desktop_delete_preserves_shared_history_and_records_a_tombstone() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let shared = cli(&roots, "shared");
    let orphan = cli(&roots, "orphan");
    let record = desktop(&roots, "local_first", "shared", &["orphan"]);
    let other = desktop(&roots, "local_second", "shared", &[]);
    let index = record.with_file_name("archived-sessions.idx");
    write(&index, r#"{"v":1,"archived":["local_first","local_second"]}"#);
    let (entries, _) = scan(&roots, "claude").unwrap();
    let entry = entries.iter().find(|entry| entry.row.id == "local_first").unwrap();
    deletion::delete(&roots, &directory.path().join("data"), "claude", &entry.row.key).unwrap();
    assert!(shared.exists());
    assert!(!orphan.exists());
    assert!(!record.exists());
    assert!(other.exists());
    assert!(record.with_file_name("deleted_first").exists());
    let updated: Value = serde_json::from_slice(&fs::read(index).unwrap()).unwrap();
    assert_eq!(updated["archived"], json!(["local_second"]));
}

#[test]
fn unreadable_desktop_metadata_blocks_deletion_without_touching_transcripts() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let path = cli(&roots, "main");
    let key = scan(&roots, "claude").unwrap().0[0].row.key.clone();
    let damaged = desktop(&roots, "local_damaged", "main", &[]);
    write(&damaged, "broken json");
    assert!(deletion::delete(&roots, &directory.path().join("data"), "claude", &key).is_err());
    assert!(path.exists());
}

#[test]
fn grok_listing_normalizes_timestamps_and_delete_preserves_other_rows() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let database = grok(&roots);
    let (entries, warnings) = scan(&roots, "grok").unwrap();
    assert!(warnings.is_empty());
    assert!(entries.iter().all(|entry| entry.row.updated_at_ms == 1796100000000));
    let entry = entries.iter().find(|entry| entry.row.id == "grok-one").unwrap();
    let backup = deletion::delete(&roots, &directory.path().join("data"), "grok", &entry.row.key).unwrap();
    assert_eq!(database.query_row("SELECT count(*) FROM session_docs", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
    assert!(!roots.grok.join("sessions/project/grok-one").exists());
    let original = Connection::open(Path::new(&backup).join("database.sqlite")).unwrap();
    assert_eq!(original.query_row("SELECT count(*) FROM session_docs", [], |row| row.get::<_, i64>(0)).unwrap(), 2);
}

#[test]
fn grok_index_failure_keeps_files_and_rows() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let database = grok(&roots);
    database.execute_batch("CREATE TRIGGER protect BEFORE DELETE ON session_docs BEGIN SELECT RAISE(ABORT, 'injected failure'); END;").unwrap();
    let entries = scan(&roots, "grok").unwrap().0;
    let entry = entries.iter().find(|entry| entry.row.id == "grok-one").unwrap();
    assert!(deletion::delete(&roots, &directory.path().join("data"), "grok", &entry.row.key).is_err());
    assert!(roots.grok.join("sessions/project/grok-one/history.jsonl").exists());
    assert_eq!(database.query_row("SELECT count(*) FROM session_docs", [], |row| row.get::<_, i64>(0)).unwrap(), 2);
}

#[test]
fn ids_paths_and_clients_cannot_escape_the_selected_source() {
    for id in ["../escape", "--help", "a;shutdown", "a b", ""] { assert!(!valid_id(id)); }
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let path = cli(&roots, "main");
    let outside = directory.path().join("outside.jsonl");
    write(&outside, "untouched");
    assert!(checked_path(&roots.claude, &outside).is_err());
    let key = scan(&roots, "claude").unwrap().0[0].row.key.clone();
    assert!(deletion::delete(&roots, &directory.path().join("data"), "grok", &key).is_err());
    assert!(scan(&roots, "unknown").is_err());
    assert!(path.exists());
    assert_eq!(fs::read_to_string(outside).unwrap(), "untouched");
}

#[test]
fn damaged_grok_database_reports_an_error_instead_of_an_empty_list() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    write(&roots.grok.join("sessions/session_search.sqlite"), "not a database");
    assert!(scan(&roots, "grok").is_err());
}

#[test]
fn desktop_tombstones_do_not_resurrect_owned_cli_transcripts() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    cli(&roots, "leftover");
    let record = desktop(&roots, "local_deleted", "leftover", &[]);
    write(&record.with_file_name("deleted_deleted"), "1796100000000");
    assert!(scan(&roots, "claude").unwrap().0.is_empty());
}

#[test]
fn byte_limits_do_not_reject_valid_multibyte_transcripts() {
    let directory = tempfile::tempdir().unwrap();
    let roots = roots(directory.path());
    let path = cli(&roots, "large");
    let text = fs::read_to_string(&path).unwrap() + "\n" + &json!({"type":"assistant","message":{"content":"中文字".repeat(100000)}}).to_string();
    write(&path, &text);
    let (entries, warnings) = scan(&roots, "claude").unwrap();
    assert!(warnings.is_empty());
    assert_eq!(entries[0].row.title, "Fix routing");
}

#[test]
#[ignore = "read-only inspection of installed client history"]
fn inspect_installed_clients_read_only() {
    let roots = Roots::discover().unwrap();
    for client in ["claude", "grok"] {
        let (entries, warnings) = scan(&roots, client).unwrap();
        let desktop = entries.iter().filter(|entry| entry.kind == Kind::Desktop).count();
        println!("{client}: sessions={}, desktop={desktop}, warnings={}", entries.len(), warnings.len());
        assert!(entries.iter().all(|entry| !entry.row.key.is_empty()));
    }
}
