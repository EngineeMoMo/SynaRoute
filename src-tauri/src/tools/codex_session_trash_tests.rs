use super::*;
use rusqlite::Connection;

struct Fixture { _temp: tempfile::TempDir, home: PathBuf, data: PathBuf, id: String, relative: String }
impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().join("codex");
        let data = temp.path().join("data");
        fs::create_dir_all(home.join("sessions")).unwrap();
        fs::create_dir(home.join("tmp")).unwrap();
        fs::create_dir(&data).unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        let relative = format!("sessions/rollout-2026-12-01T10-00-00-{id}.jsonl");
        fs::write(home.join(&relative), format!("{{\"type\":\"session_meta\",\"payload\":{{\"id\":\"{id}\",\"thread_source\":\"user\"}}}}\nKEEP HISTORY\n")).unwrap();
        fs::write(home.join("session_index.jsonl"), format!("{{\"id\":\"{id}\",\"thread_name\":\"Chosen\"}}\n{{\"id\":\"other\",\"thread_name\":\"Keep\"}}\n")).unwrap();
        let connection = Connection::open(home.join("state_5.sqlite")).unwrap();
        connection.execute_batch("CREATE TABLE threads(id TEXT PRIMARY KEY,title TEXT,archived INTEGER DEFAULT 0,extra BLOB);
            CREATE TABLE local_thread_catalog_hosts(host_id TEXT, host_kind TEXT);
            INSERT INTO local_thread_catalog_hosts VALUES ('this-device','local'),('other-device','remote');
            CREATE TABLE local_thread_catalog(host_id TEXT,thread_id TEXT,display_title TEXT,PRIMARY KEY(host_id,thread_id));
            CREATE TABLE local_thread_catalog_metadata(catalog_revision INTEGER);
            INSERT INTO local_thread_catalog_metadata VALUES (10);
            INSERT INTO threads(id,title) VALUES ('other','Keep');").unwrap();
        connection.execute("INSERT INTO threads VALUES (?1,'Chosen',1,x'0001FEFF')", [&id]).unwrap();
        for host in ["this-device", "other-device"] {
            connection.execute("INSERT INTO local_thread_catalog VALUES (?1,?2,'Chosen')", [host, &id]).unwrap();
        }
        Self { _temp: temp, home, data, id, relative }
    }
    fn connection(&self) -> Connection { Connection::open(self.home.join("state_5.sqlite")).unwrap() }
    fn delete(&self) -> Deleted { delete_at(&self.home, &self.data, &self.relative).unwrap() }
    fn restore(&self, token: &str) -> Result<(), String> { restore_at(&self.home, &self.data, token) }
    fn exists(&self) -> bool {
        self.connection().query_row("SELECT EXISTS(SELECT 1 FROM threads WHERE id=?1)", [&self.id], |row| row.get(0)).unwrap()
    }
}

#[test]
fn undo_restores_only_the_deleted_session_and_preserves_new_rows_and_remote_hosts() {
    let fixture = Fixture::new();
    let original_history = fs::read(fixture.home.join(&fixture.relative)).unwrap();
    let result = fixture.delete();
    assert!(!fixture.exists());
    assert!(!fixture.home.join(&fixture.relative).exists());
    let connection = fixture.connection();
    assert_eq!(connection.query_row("SELECT host_id FROM local_thread_catalog", [], |row| row.get::<_, String>(0)).unwrap(), "other-device");
    connection.execute_batch("INSERT INTO threads(id,title) VALUES ('new','New conversation'); UPDATE threads SET title='Changed later' WHERE id='other';").unwrap();
    let mut index = fs::read_to_string(fixture.home.join("session_index.jsonl")).unwrap();
    index.push_str("{\"id\":\"new\",\"thread_name\":\"New\"}\n");
    fs::write(fixture.home.join("session_index.jsonl"), index).unwrap();
    let mut deleted: Vec<String> = serde_json::from_slice(&fs::read(fixture.home.join("tmp/provider-sync-tombstones.json")).unwrap()).unwrap();
    deleted.push("unrelated".into());
    fs::write(fixture.home.join("tmp/provider-sync-tombstones.json"), serde_json::to_vec(&deleted).unwrap()).unwrap();
    fixture.restore(&result.undo_token).unwrap();
    fixture.restore(&result.undo_token).unwrap();
    assert_eq!(fs::read(fixture.home.join(&fixture.relative)).unwrap(), original_history);
    assert_eq!(connection.query_row("SELECT title FROM threads WHERE id='other'", [], |row| row.get::<_, String>(0)).unwrap(), "Changed later");
    assert_eq!(connection.query_row("SELECT COUNT(*) FROM threads", [], |row| row.get::<_, i64>(0)).unwrap(), 3);
    assert_eq!(connection.query_row("SELECT extra FROM threads WHERE id=?1", [&fixture.id], |row| row.get::<_, Vec<u8>>(0)).unwrap(), [0,1,254,255]);
    assert_eq!(connection.query_row("SELECT COUNT(*) FROM local_thread_catalog", [], |row| row.get::<_, i64>(0)).unwrap(), 2);
    assert_eq!(connection.query_row("SELECT catalog_revision FROM local_thread_catalog_metadata", [], |row| row.get::<_, i64>(0)).unwrap(), 12);
    assert!(fs::read_to_string(fixture.home.join("session_index.jsonl")).unwrap().contains("New"));
    assert_eq!(super::super::records::tombstones(&fixture.home), std::collections::HashSet::from(["unrelated".into()]));
}

#[test]
fn failed_catalog_revision_rolls_back_database_and_leaves_history_and_indexes() {
    let fixture = Fixture::new();
    fixture.connection().execute_batch("CREATE TRIGGER reject_revision BEFORE UPDATE ON local_thread_catalog_metadata BEGIN SELECT RAISE(ABORT,'blocked revision'); END;").unwrap();
    let before = fs::read(fixture.home.join("session_index.jsonl")).unwrap();
    assert!(delete_at(&fixture.home, &fixture.data, &fixture.relative).unwrap_err().contains("blocked revision"));
    assert!(fixture.exists());
    assert!(fixture.home.join(&fixture.relative).exists());
    assert_eq!(fs::read(fixture.home.join("session_index.jsonl")).unwrap(), before);
}

#[test]
fn undo_rejects_a_new_record_with_the_same_id_before_restoring_any_files() {
    let fixture = Fixture::new();
    let result = fixture.delete();
    fixture.connection().execute("INSERT INTO threads(id,title) VALUES (?1,'Newer data')", [&fixture.id]).unwrap();
    assert!(fixture.restore(&result.undo_token).is_err());
    assert!(!fixture.home.join(&fixture.relative).exists());
    assert_eq!(fixture.connection().query_row("SELECT title FROM threads WHERE id=?1", [&fixture.id], |row| row.get::<_, String>(0)).unwrap(), "Newer data");
}

#[test]
fn undo_rejects_changed_history_corrupt_backups_wrong_home_and_path_tokens() {
    let fixture = Fixture::new();
    let result = fixture.delete();
    assert!(fixture.restore("../../config.toml").is_err());
    let other = Fixture::new();
    assert!(restore_at(&other.home, &fixture.data, &result.undo_token).is_err());
    fs::write(fixture.home.join(&fixture.relative), "newer history").unwrap();
    assert!(fixture.restore(&result.undo_token).is_err());
    assert_eq!(fs::read_to_string(fixture.home.join(&fixture.relative)).unwrap(), "newer history");
    fs::remove_file(fixture.home.join(&fixture.relative)).unwrap();
    fs::write(Path::new(&result.backup_dir).join("rollout.jsonl"), "corrupted history").unwrap();
    assert!(fixture.restore(&result.undo_token).unwrap_err().contains("checksum"));
    assert!(!fixture.exists());
}

#[test]
fn failed_second_database_transaction_rolls_back_the_first_database() {
    let fixture = Fixture::new();
    let second = Connection::open(fixture.home.join("state_4.sqlite")).unwrap();
    second.execute_batch("CREATE TABLE threads(id TEXT PRIMARY KEY,title TEXT); CREATE TRIGGER blocked BEFORE DELETE ON threads BEGIN SELECT RAISE(ABORT,'blocked second database'); END;").unwrap();
    second.execute("INSERT INTO threads VALUES (?1,'second')", [&fixture.id]).unwrap();
    assert!(delete_at(&fixture.home, &fixture.data, &fixture.relative).is_err());
    assert!(fixture.exists());
    assert!(fixture.home.join(&fixture.relative).exists());
    assert_eq!(second.query_row("SELECT COUNT(*) FROM threads", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
}

#[test]
fn invalid_index_and_backup_failure_prevent_deletion() {
    let fixture = Fixture::new();
    fs::write(fixture.home.join("tmp/provider-sync-tombstones.json"), "invalid json").unwrap();
    assert!(delete_at(&fixture.home, &fixture.data, &fixture.relative).is_err());
    assert!(fixture.exists());
    assert!(fixture.home.join(&fixture.relative).exists());
    assert!(delete_at(&fixture.home, &fixture.data, "../config.toml").is_err());
    assert!(delete_at(&fixture.home, &fixture.data, &format!("database:{}", fixture.id)).is_err());
}

#[test]
fn undo_refuses_a_changed_title_index_without_clobbering_it() {
    let fixture = Fixture::new();
    let result = fixture.delete();
    let changed = format!("{{\"id\":\"{}\",\"thread_name\":\"Changed elsewhere\"}}\n", fixture.id);
    fs::write(fixture.home.join("session_index.jsonl"), &changed).unwrap();
    assert!(fixture.restore(&result.undo_token).is_err());
    assert_eq!(fs::read_to_string(fixture.home.join("session_index.jsonl")).unwrap(), changed);
    assert!(!fixture.exists());
}

#[test]
fn native_paginated_history_can_be_removed_and_restored_without_a_rollout() {
    let fixture = Fixture::new();
    fs::remove_file(fixture.home.join(&fixture.relative)).unwrap();
    let connection = fixture.connection();
    connection.execute_batch("ALTER TABLE threads ADD COLUMN history_mode TEXT DEFAULT 'paginated';
        CREATE TABLE history_pages(thread_id TEXT, page_data BLOB);").unwrap();
    connection.execute("INSERT INTO history_pages VALUES (?1,x'0102FF')", [&fixture.id]).unwrap();
    let result = delete_at(&fixture.home, &fixture.data, &format!("database:{}", fixture.id)).unwrap();
    assert!(!fixture.exists());
    assert!(!Path::new(&result.backup_dir).join("rollout.jsonl").exists());
    fixture.restore(&result.undo_token).unwrap();
    assert!(fixture.exists());
    assert_eq!(connection.query_row("SELECT page_data FROM history_pages WHERE thread_id=?1", [&fixture.id], |row| row.get::<_, Vec<u8>>(0)).unwrap(), [1,2,255]);
    assert!(!fixture.home.join(&fixture.relative).exists());
}

#[test]
fn related_rows_are_recovered_but_reassigned_jobs_are_never_overwritten() {
    let fixture = Fixture::new();
    let connection = fixture.connection();
    connection.execute_batch("CREATE TABLE thread_dynamic_tools(thread_id TEXT, name TEXT);
        CREATE TABLE agent_job_items(id TEXT PRIMARY KEY,assigned_thread_id TEXT,status TEXT);
        CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT);
        CREATE TABLE thread_timeline_ledger(host_id TEXT,thread_id TEXT,sequence INTEGER,payload_json TEXT);").unwrap();
    connection.execute("INSERT INTO thread_dynamic_tools VALUES (?1,'my tool')", [&fixture.id]).unwrap();
    connection.execute("INSERT INTO agent_job_items VALUES ('job',?1,'done')", [&fixture.id]).unwrap();
    connection.execute("INSERT INTO thread_spawn_edges VALUES (?1,'child')", [&fixture.id]).unwrap();
    for host in ["this-device", "other-device"] {
        connection.execute("INSERT INTO thread_timeline_ledger VALUES (?1,?2,1,'history')", [host, &fixture.id]).unwrap();
    }
    let databases = database::capture(&paths(&fixture.home).unwrap(), &fixture.id).unwrap();
    database::Batch::prepare(&databases, &fixture.id, false).unwrap().commit().unwrap();
    assert_eq!(connection.query_row("SELECT COUNT(*) FROM thread_dynamic_tools", [], |row| row.get::<_, i64>(0)).unwrap(), 0);
    assert_eq!(connection.query_row("SELECT host_id FROM thread_timeline_ledger", [], |row| row.get::<_, String>(0)).unwrap(), "other-device");
    assert_eq!(connection.query_row("SELECT assigned_thread_id FROM agent_job_items", [], |row| row.get::<_, Option<String>>(0)).unwrap(), None);
    connection.execute("UPDATE agent_job_items SET assigned_thread_id='new-session'", []).unwrap();
    assert!(database::Batch::prepare(&databases, &fixture.id, true).is_err());
    assert!(!fixture.exists());
    connection.execute("UPDATE agent_job_items SET assigned_thread_id=NULL", []).unwrap();
    database::Batch::prepare(&databases, &fixture.id, true).unwrap().commit().unwrap();
    assert_eq!(connection.query_row("SELECT assigned_thread_id FROM agent_job_items", [], |row| row.get::<_, String>(0)).unwrap(), fixture.id);
    assert_eq!(connection.query_row("SELECT COUNT(*) FROM thread_dynamic_tools", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
    assert_eq!(connection.query_row("SELECT COUNT(*) FROM thread_timeline_ledger", [], |row| row.get::<_, i64>(0)).unwrap(), 2);
}

#[test]
fn blocked_backup_directory_leaves_all_sources_untouched() {
    let fixture = Fixture::new();
    fs::write(fixture.data.join("backups"), "not a directory").unwrap();
    let index = fs::read(fixture.home.join("session_index.jsonl")).unwrap();
    assert!(delete_at(&fixture.home, &fixture.data, &fixture.relative).is_err());
    assert!(fixture.exists());
    assert!(fixture.home.join(&fixture.relative).exists());
    assert_eq!(fs::read(fixture.home.join("session_index.jsonl")).unwrap(), index);
}

#[test]
fn undo_rejects_changed_local_host_and_empty_uninitialized_catalogs_do_not_block_deletion() {
    let fixture = Fixture::new();
    let extra = Connection::open(fixture.home.join("state_4.sqlite")).unwrap();
    extra.execute_batch("CREATE TABLE local_thread_catalog(host_id TEXT,thread_id TEXT);").unwrap();
    let result = fixture.delete();
    fixture.connection().execute("UPDATE local_thread_catalog_hosts SET host_kind='remote' WHERE host_id='this-device'", []).unwrap();
    assert!(fixture.restore(&result.undo_token).unwrap_err().contains("Local host identity changed"));
    assert!(!fixture.exists());
    assert!(!fixture.home.join(&fixture.relative).exists());
    assert_eq!(fixture.connection().query_row("SELECT host_id FROM local_thread_catalog", [], |row| row.get::<_, String>(0)).unwrap(), "other-device");
}

#[test]
fn sidebar_restore_merges_only_the_selected_thread_into_current_settings() {
    let fixture = Fixture::new();
    let path = fixture.home.join(".codex-global-state.json");
    let original = serde_json::json!({"theme":"light", "projectless-thread-ids":[fixture.id,"other"],
        "thread-writable-roots":{fixture.id.clone():["D:/work"],"other":["D:/other"]},
        "electron-persisted-atom-state":{format!("thread-client-id-v1:{}", fixture.id):"client","keep":"value"}});
    fs::write(&path, serde_json::to_vec(&original).unwrap()).unwrap();
    let result = fixture.delete();
    let mut changed: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    assert_eq!(changed["projectless-thread-ids"], serde_json::json!(["other"]));
    assert!(changed["thread-writable-roots"].get(&fixture.id).is_none());
    changed["theme"] = "dark".into();
    changed["thread-writable-roots"]["new"] = serde_json::json!(["D:/new"]);
    fs::write(&path, serde_json::to_vec(&changed).unwrap()).unwrap();
    fixture.restore(&result.undo_token).unwrap();
    let restored: serde_json::Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    assert_eq!(restored["theme"], "dark");
    assert_eq!(restored["thread-writable-roots"]["new"], serde_json::json!(["D:/new"]));
    assert_eq!(restored["thread-writable-roots"][&fixture.id], original["thread-writable-roots"][&fixture.id]);
}
