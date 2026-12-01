use super::*;
use crate::tools::codex::codex_sessions::{self as sessions, catalog, ops, page, sqlite};
use std::fs;

fn threads(path: &Path) -> Connection {
    let connection = Connection::open(path).unwrap();
    connection.execute_batch("CREATE TABLE threads (
        id TEXT PRIMARY KEY, title TEXT DEFAULT 'conversation', cwd TEXT DEFAULT '',
        model_provider TEXT DEFAULT 'openai', updated_at_ms INTEGER DEFAULT 1000,
        archived INTEGER DEFAULT 0, preview TEXT DEFAULT 'user message',
        source TEXT DEFAULT 'vscode', thread_source TEXT DEFAULT 'user',
        rollout_path TEXT DEFAULT '', history_mode TEXT DEFAULT 'legacy', agent_role TEXT DEFAULT '');").unwrap();
    connection
}

fn catalog_db(home: &Path) -> Connection {
    fs::create_dir_all(home.join("sqlite")).unwrap();
    let connection = Connection::open(home.join("sqlite/codex.db")).unwrap();
    connection.execute_batch("CREATE TABLE local_thread_catalog_hosts(host_id TEXT, host_kind TEXT);
        INSERT INTO local_thread_catalog_hosts VALUES ('local','local'),('chatgpt:remote','remote');
        CREATE TABLE local_thread_catalog(host_id TEXT, thread_id TEXT, display_title TEXT,
        source_created_at REAL, source_updated_at REAL, cwd TEXT, source_kind TEXT, model_provider TEXT,
        observation_sequence INTEGER, thread_source TEXT, missing_candidate INTEGER DEFAULT 0,
        PRIMARY KEY(host_id,thread_id));
        CREATE TABLE local_thread_catalog_metadata(catalog_revision INTEGER);
        INSERT INTO local_thread_catalog_metadata VALUES(0);").unwrap();
    connection
}

#[test]
fn latest_archived_or_non_user_copy_cannot_be_rebuilt_by_a_successful_rollout_sync() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let catalog = catalog_db(home);
    let old = threads(&home.join("sqlite/old.sqlite"));
    let latest = threads(&home.join("state_5.sqlite"));
    for (index, column, value) in [(1, "archived", "1"), (2, "preview", "''"),
        (3, "thread_source", "'guardian_review'"), (4, "source", "'exec'"), (5, "agent_role", "'reviewer'")] {
        let id = format!("00000000-0000-4000-8000-{index:012}");
        old.execute("INSERT INTO threads(id) VALUES (?1)", [&id]).unwrap();
        latest.execute(&format!("INSERT INTO threads(id, updated_at_ms, {column}) VALUES (?1, 2000, {value})"), [&id]).unwrap();
        catalog.execute("INSERT INTO local_thread_catalog VALUES ('local',?1,'polluted',1,2,'','vscode','openai',1,'user',0)", [&id]).unwrap();
        write_rollout(home, &id, "user");
    }
    let report = sessions::sync_to_at(home, &home.join("data"), "synaroute").unwrap();
    assert!(report.sqlite.as_ref().unwrap().error.is_none(), "{report:?}");
    assert_eq!(catalog.query_row("SELECT COUNT(*) FROM local_thread_catalog", [], |row| row.get::<_, i64>(0)).unwrap(), 0);
    assert_eq!(report.sqlite.as_ref().unwrap().catalog.removed, 5);
    assert_eq!(load(home, "synaroute").rows.len(), 5);
    assert!(catalog::plan_from_all(home, "synaroute").is_empty());
}

#[test]
fn catalog_repair_keeps_local_history_and_never_imports_remote_catalog() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let catalog = catalog_db(home);
    catalog.execute("INSERT INTO local_thread_catalog VALUES ('chatgpt:remote','remote','remote',1,2,'/other/computer','vscode','remote-provider',1,'user',0)", []).unwrap();
    let database = threads(&home.join("state_5.sqlite"));
    fs::create_dir_all(home.join("sessions")).unwrap();
    let rollout = home.join("sessions/real.jsonl");
    fs::write(&rollout, "history").unwrap();
    database.execute("INSERT INTO threads(id, rollout_path) VALUES ('absolute',?1)", [rollout.to_str().unwrap()]).unwrap();
    database.execute_batch("INSERT INTO threads(id,history_mode,rollout_path) VALUES ('native','paginated','missing.jsonl'),('foreign','legacy','Z:/other-computer/missing.jsonl');
        INSERT INTO threads(id) VALUES ('edge'),('job');
        CREATE TABLE thread_spawn_edges(child_thread_id TEXT); INSERT INTO thread_spawn_edges VALUES ('edge');
        CREATE TABLE agent_job_items(assigned_thread_id TEXT); INSERT INTO agent_job_items VALUES ('job');").unwrap();
    let rows = catalog::plan_from_all(home, "synaroute");
    assert_eq!(rows.iter().map(|row| row.thread_id.as_str()).collect::<Vec<_>>(), ["absolute", "native"]);
    let report = sessions::sync_to_at(home, &home.join("data"), "synaroute").unwrap();
    assert!(report.sqlite.as_ref().unwrap().error.is_none(), "{report:?}");
    let local: Vec<String> = catalog.prepare("SELECT thread_id FROM local_thread_catalog WHERE host_id='local' ORDER BY thread_id").unwrap()
        .query_map([], |row| row.get(0)).unwrap().collect::<rusqlite::Result<_>>().unwrap();
    assert_eq!(local, ["absolute", "native"]);
    assert_eq!(catalog.query_row("SELECT model_provider FROM local_thread_catalog WHERE host_id='chatgpt:remote'", [], |row| row.get::<_, String>(0)).unwrap(), "remote-provider");
}

#[test]
fn equal_timestamp_prefers_archived_metadata_but_retains_available_history() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    fs::create_dir_all(home.join("sqlite")).unwrap();
    let old = threads(&home.join("sqlite/old.sqlite"));
    let new = threads(&home.join("state_5.sqlite"));
    old.execute_batch("INSERT INTO threads(id) VALUES ('archived'); INSERT INTO threads(id,rollout_path) VALUES ('native','missing.jsonl');").unwrap();
    new.execute_batch("INSERT INTO threads(id,archived) VALUES ('archived',1); INSERT INTO threads(id,history_mode) VALUES ('native','paginated');").unwrap();
    assert_eq!(catalog::plan_from_all(home, "synaroute").iter().map(|row| row.thread_id.as_str()).collect::<Vec<_>>(), ["native"]);
}

#[test]
fn more_than_one_exclusion_batch_stays_excluded_and_manifest_restores_only_changed_rows() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let data = home.join("data");
    let catalog = catalog_db(home);
    let database = threads(&home.join("state_5.sqlite"));
    for index in 0..(sqlite::SQL_CHUNK + 9) {
        let id = format!("child-{index}");
        database.execute("INSERT INTO threads(id,thread_source) VALUES (?1,'guardian_review')", [&id]).unwrap();
        catalog.execute("INSERT INTO local_thread_catalog VALUES ('local',?1,'child',1,2,'','vscode','openai',1,'guardian_review',0)", [&id]).unwrap();
    }
    database.execute("INSERT INTO threads(id) VALUES ('user')", []).unwrap();
    catalog.execute_batch("INSERT INTO local_thread_catalog VALUES ('local','user','user',1,2,'','vscode','openai',1,'user',0),
        ('chatgpt:remote','user','remote user',1,2,'','vscode','remote-provider',1,'user',0);").unwrap();
    let report = sessions::sync_to_at(home, &data, "synaroute").unwrap();
    assert!(report.sqlite.as_ref().unwrap().error.is_none(), "{report:?}");
    assert_eq!(database.query_row("SELECT COUNT(*) FROM threads WHERE model_provider='synaroute'", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
    assert_eq!(catalog.query_row("SELECT COUNT(*) FROM local_thread_catalog WHERE model_provider='synaroute'", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
    let manifest: serde_json::Value = serde_json::from_slice(&fs::read(data.join("codex-session-providers.json")).unwrap()).unwrap();
    let entries = manifest.get("sqlite_entries").or_else(|| manifest.get("sqliteEntries")).unwrap().as_array().unwrap();
    assert_eq!(entries.len(), 2);
    sessions::restore_at(home, &data).unwrap();
    assert_eq!(database.query_row("SELECT COUNT(*) FROM threads WHERE model_provider='synaroute'", [], |row| row.get::<_, i64>(0)).unwrap(), 0);
    assert_eq!(catalog.query_row("SELECT model_provider FROM local_thread_catalog WHERE host_id='chatgpt:remote'", [], |row| row.get::<_, String>(0)).unwrap(), "remote-provider");
}

fn write_rollout(home: &Path, id: &str, source: &str) {
    fs::create_dir_all(home.join("sessions")).unwrap();
    fs::write(home.join("sessions").join(format!("rollout-2026-12-01-{id}.jsonl")), format!("{}\n{}\n",
        serde_json::json!({"type":"session_meta","payload":{"id":id,"source":"vscode","thread_source":source,"model_provider":"openai"}}),
        serde_json::json!({"type":"event_msg","payload":{"type":"user_message","message":"hello"}}))).unwrap();
}

#[test]
fn browser_uses_latest_metadata_and_hides_spawned_jobs_even_if_marked_user() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    fs::create_dir_all(home.join("sqlite")).unwrap();
    let stale = threads(&home.join("sqlite/old.sqlite"));
    let current = threads(&home.join("state_5.sqlite"));
    for index in 0..3 {
        let id = format!("00000000-0000-4000-8000-{index:012}");
        write_rollout(home, &id, "user");
        stale.execute("INSERT INTO threads(id,title) VALUES (?1,'stale title')", [&id]).unwrap();
        current.execute("INSERT INTO threads(id,title,updated_at_ms,archived) VALUES (?1,'latest title',2000,1)", [&id]).unwrap();
    }
    current.execute_batch("CREATE TABLE agent_job_items(assigned_thread_id TEXT); INSERT INTO agent_job_items VALUES ('00000000-0000-4000-8000-000000000001');
        CREATE TABLE thread_spawn_edges(child_thread_id TEXT); INSERT INTO thread_spawn_edges VALUES ('00000000-0000-4000-8000-000000000002');").unwrap();
    let list = ops::list_at(home, &[]);
    assert!(list.rows.iter().all(|row| row.title == "latest title" && row.archived));
    let page = page::list(home, &[], &page::PageQuery::default()).unwrap();
    assert_eq!(page.rows.len(), 1);
    assert_eq!(page.rows[0].thread_id, "00000000-0000-4000-8000-000000000000");
}

#[test]
fn codexplusplus_deletion_tombstones_prevent_reinsertion_without_removing_history() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let catalog = catalog_db(home);
    let database = threads(&home.join("state_5.sqlite"));
    let id = "00000000-0000-4000-8000-000000000001";
    write_rollout(home, id, "user");
    database.execute("INSERT INTO threads(id) VALUES (?1)", [id]).unwrap();
    fs::create_dir_all(home.join("tmp")).unwrap();
    fs::write(home.join("tmp/provider-sync-tombstones.json"), serde_json::to_vec(&[id]).unwrap()).unwrap();
    sessions::sync_to_at(home, &home.join("data"), "synaroute").unwrap();
    assert_eq!(catalog.query_row("SELECT COUNT(*) FROM local_thread_catalog", [], |row| row.get::<_, i64>(0)).unwrap(), 0);
    assert_eq!(database.query_row("SELECT COUNT(*) FROM threads", [], |row| row.get::<_, i64>(0)).unwrap(), 1);
    assert_eq!(sessions::scan_at(home).sessions.len(), 1);
}

#[test]
fn sidebar_names_override_database_titles_and_bad_lines_do_not_erase_names() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let id = "00000000-0000-4000-8000-000000000001";
    write_rollout(home, id, "user");
    let database = threads(&home.join("state_5.sqlite"));
    database.execute("INSERT INTO threads(id,title) VALUES (?1,'old URL title')", [id]).unwrap();
    let text = [serde_json::json!({"id":id,"thread_name":"renamed conversation"}).to_string(),
        "broken".into(), serde_json::json!({"id":id,"thread_name":""}).to_string()].join("\n");
    fs::write(home.join("session_index.jsonl"), text).unwrap();
    assert_eq!(ops::list_at(home, &[]).rows[0].title, "renamed conversation");
}

#[test]
fn database_only_history_is_listed_once_and_cannot_enter_file_selection() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let database = threads(&home.join("state_5.sqlite"));
    let file_id = "00000000-0000-4000-8000-000000000001";
    write_rollout(home, file_id, "user");
    database.execute("INSERT INTO threads(id) VALUES (?1)", [file_id]).unwrap();
    database.execute_batch("INSERT INTO threads(id,history_mode,rollout_path) VALUES
        ('native','paginated','missing.jsonl'),('missing','legacy','Z:/elsewhere/missing.jsonl');").unwrap();
    let query = page::PageQuery { selected: vec!["database:native".into()], ..Default::default() };
    let result = page::list(home, &[], &query).unwrap();
    assert_eq!(result.rows.len(), 2);
    assert!(result.rows.iter().find(|row| row.thread_id == "native").unwrap().database_only);
    assert!(!result.rows.iter().find(|row| row.thread_id == file_id).unwrap().database_only);
    assert!(result.page.unwrap().retained_selection.is_empty());
}

#[test]
fn catalog_only_children_survive_large_exclusion_sets_without_provider_changes() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let catalog = catalog_db(home);
    let ids: HashSet<_> = (0..sqlite::SQL_CHUNK + 9).map(|index| format!("child-{index}")).collect();
    for id in &ids {
        catalog.execute("INSERT INTO local_thread_catalog VALUES ('local',?1,'child',1,2,'','vscode','openai',1,'guardian_review',0)", [id]).unwrap();
    }
    let path = home.join("sqlite/codex.db");
    assert!(!catalog::provider_would_mutate(&path, "synaroute", &ids).unwrap());
    let mut report = catalog::CatalogReport::default();
    catalog::sync_all_provider_rows(&path, "synaroute", &ids, &mut report);
    assert!(report.skipped.is_empty());
    assert_eq!(report.provider_updated, 0);
    assert_eq!(catalog.query_row("SELECT COUNT(*) FROM local_thread_catalog WHERE model_provider='openai'", [], |row| row.get::<_, i64>(0)).unwrap(), ids.len() as i64);
}

#[test]
fn unreadable_database_does_not_allow_partial_cross_database_repair() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    fs::create_dir_all(home.join("sqlite")).unwrap();
    let database = threads(&home.join("state_5.sqlite"));
    database.execute("INSERT INTO threads(id) VALUES ('user')", []).unwrap();
    fs::write(home.join("sqlite/broken.db"), "invalid database").unwrap();
    assert!(catalog::plan_from_all(home, "synaroute").is_empty());
    assert_eq!(load(home, "").failures, 1);
    assert!(sessions::sync_to_at(home, &home.join("data"), "synaroute").is_err());
    assert_eq!(database.query_row("SELECT model_provider FROM threads", [], |row| row.get::<_, String>(0)).unwrap(), "openai");
}

#[test]
fn remote_catalog_reference_does_not_keep_a_missing_local_index_entry_alive() {
    let directory = tempfile::tempdir().unwrap();
    let home = directory.path();
    let catalog = catalog_db(home);
    let id = "00000000-0000-4000-8000-000000000001";
    catalog.execute("INSERT INTO local_thread_catalog VALUES ('chatgpt:remote',?1,'remote',1,2,'','vscode','openai',1,'user',0)", [id]).unwrap();
    fs::write(home.join("session_index.jsonl"), serde_json::json!({"id":id,"thread_name":"remote"}).to_string()).unwrap();
    assert_eq!(sessions::sync::audit_index(home).unwrap().orphans, 1);
    catalog.execute("INSERT INTO local_thread_catalog SELECT 'local',thread_id,display_title,source_created_at,source_updated_at,cwd,source_kind,model_provider,observation_sequence,thread_source,missing_candidate FROM local_thread_catalog", []).unwrap();
    assert_eq!(sessions::sync::audit_index(home).unwrap().orphans, 0);
}
