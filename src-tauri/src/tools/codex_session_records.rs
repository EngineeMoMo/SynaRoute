use super::{catalog::{self, CatalogRow}, files, sqlite, view::ThreadInfo};
use rusqlite::{Connection, OpenFlags};
use std::{collections::{BTreeMap, HashSet}, path::Path};

#[cfg(test)]
#[path = "codex_session_records_tests.rs"]
mod tests;

pub(super) struct Record {
    pub catalog: CatalogRow,
    pub info: ThreadInfo,
    pub internal: bool,
    pub excluded: bool,
    pub history_available: bool,
    pub provider: String,
    pub native_history: bool,
}

impl Record {
    pub fn eligible(&self) -> bool { self.catalog.listing_allowed }
}

#[derive(Default)]
pub(super) struct Snapshot {
    pub rows: BTreeMap<String, Record>,
    pub failures: usize,
}

fn history_exists(home: &Path, rollout: &str) -> bool {
    if rollout.trim().is_empty() { return true; }
    let displayed = files::display_path(rollout.trim());
    let path = Path::new(&displayed);
    let path = if path.is_absolute() { path.to_path_buf() } else { home.join(path) };
    match (home.canonicalize(), path.canonicalize()) {
        (Ok(root), Ok(path)) => path.starts_with(root) && path.is_file(),
        _ => false,
    }
}

pub(super) fn load(home: &Path, target: &str) -> Snapshot {
    let mut snapshot = Snapshot::default();
    let child_ids = sqlite::collect_child_thread_ids(home);
    let deleted = tombstones(home);
    for path in super::session_db_paths(home) {
        let result = (|| -> rusqlite::Result<()> {
            let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            conn.busy_timeout(std::time::Duration::from_millis(800))?;
            let transaction = conn.unchecked_transaction()?;
            let columns: HashSet<String> = transaction.prepare("PRAGMA table_info(threads)")?
                .query_map([], |row| row.get(1))?.collect::<rusqlite::Result<_>>()?;
            if !columns.contains("id") { return Ok(()); }
            let text = |column: &str, fallback: &str| {
                if columns.contains(column) { format!("COALESCE({column}, {fallback})") }
                else { fallback.to_string() }
            };
            let timestamp = |millis: &str, seconds: &str| {
                let expression = match (columns.contains(millis), columns.contains(seconds)) {
                    (true, true) => format!("COALESCE(NULLIF({millis}, 0), {seconds} * 1000, 0)"),
                    (true, false) => format!("COALESCE({millis}, 0)"),
                    (false, true) => format!("COALESCE({seconds} * 1000, 0)"),
                    _ => "0".into(),
                };
                format!("CAST({expression} AS INTEGER)")
            };
            let title = catalog::title_expr_for(&columns);
            let source = if columns.contains("source") { "COALESCE(NULLIF(source, ''), 'cli')" }
                else if columns.contains("source_kind") { "COALESCE(NULLIF(source_kind, ''), 'cli')" }
                else { "'cli'" };
            let content = if columns.contains("preview") {
                "CASE WHEN COALESCE(preview, '') <> '' THEN 1 ELSE 0 END".into()
            } else { text("has_user_event", "1") };
            let sql = format!(
                "SELECT id, {title}, {}, {}, {}, {source}, {}, {}, {}, {}, {}, {content}, {}, {}, {}, {}, {} FROM threads WHERE COALESCE(id, '') <> ''",
                text("cwd", "''"), timestamp("created_at_ms", "created_at"), timestamp("updated_at_ms", "updated_at"),
                text("thread_source", "''"), text("rollout_path", "''"), text("history_mode", "'legacy'"),
                text("agent_role", "''"), text("archived", "0"), text("model", "''"),
                text("reasoning_effort", "''"), text("tokens_used", "0"),
                text("attached_thread_parent_id", "''"),
                text("model_provider", "''"),
            );
            let mut statement = transaction.prepare(&sql)?;
            let rows = statement.query_map([], |row| {
                let thread_id: String = row.get(0)?;
                let title: String = row.get(1)?;
                let created_at: i64 = row.get(3)?;
                let updated_at: i64 = row.get(4)?;
                let source: String = row.get(5)?;
                let thread_source: String = row.get(6)?;
                let rollout_path: String = row.get(7)?;
                let history_mode: String = row.get(8)?;
                let agent_role: String = row.get(9)?;
                let archived: bool = row.get(10)?;
                let has_content: i64 = row.get(11)?;
                let parent: String = row.get(15)?;
                let attached_parent_id = (!parent.trim().is_empty() && parent.trim() != thread_id)
                    .then(|| parent.trim().to_owned());
                let internal = child_ids.contains(&thread_id) || !agent_role.trim().is_empty()
                    || catalog::source_kind_marks_child(&source)
                    || (!thread_source.trim().is_empty() && !thread_source.trim().eq_ignore_ascii_case("user"));
                let excluded = archived || has_content != 1 || internal || source.trim().eq_ignore_ascii_case("exec");
                let history_available = history_mode.eq_ignore_ascii_case("paginated") || history_exists(home, &rollout_path);
                Ok(Record {
                    excluded,
                    history_available,
                    internal,
                    provider: row.get(16)?,
                    native_history: history_mode.eq_ignore_ascii_case("paginated") || rollout_path.trim().is_empty(),
                    info: ThreadInfo {
                        title: if title == thread_id { String::new() } else { title.clone() }, model: row.get(12)?, effort: row.get(13)?,
                        tokens: row.get::<_, i64>(14)?.max(0) as u64,
                        archived: columns.contains("archived").then_some(archived),
                        updated_at_ms: (updated_at > 0).then_some(updated_at),
                        thread_source: thread_source.clone(), source: source.clone(),
                        internal,
                    },
                    catalog: CatalogRow {
                        listing_allowed: !excluded && history_available && !deleted.contains(&thread_id),
                        thread_id, title, cwd: files::display_path(&row.get::<_, String>(2)?),
                        created_at: created_at as f64 / 1000.0, updated_at: updated_at as f64 / 1000.0,
                        source_kind: source, thread_source, provider: target.to_string(),
                        forked: false, attached_parent_id,
                        remove_from_catalog: excluded,
                    },
                })
            })?;
            for row in rows {
                let record = row?;
                let replace = snapshot.rows.get(&record.catalog.thread_id).is_none_or(|current| {
                    record.catalog.updated_at > current.catalog.updated_at
                        || (record.catalog.updated_at == current.catalog.updated_at
                            && (record.excluded, record.eligible()) > (current.excluded, current.eligible()))
                });
                if replace { snapshot.rows.insert(record.catalog.thread_id.clone(), record); }
            }
            Ok(())
        })();
        if result.is_err() { snapshot.failures += 1; }
    }
    snapshot
}

pub(super) fn tombstones(home: &Path) -> HashSet<String> {
    std::fs::read(home.join("tmp/provider-sync-tombstones.json")).ok()
        .and_then(|bytes| serde_json::from_slice::<Vec<String>>(&bytes).ok())
        .map(|ids| ids.into_iter().collect()).unwrap_or_default()
}

pub(super) fn add_database_sessions(snapshot: &Snapshot, rows: &mut Vec<super::SessionRef>) {
    let existing: HashSet<_> = rows.iter().map(|row| row.thread_id.clone()).collect();
    for (id, record) in &snapshot.rows {
        if existing.contains(id) || !record.native_history || !record.history_available { continue; }
        let timestamp = |seconds: f64| crate::clock::from_millis((seconds * 1000.0) as i64)
            .map(crate::clock::rfc3339).unwrap_or_default();
        rows.push(super::SessionRef {
            rel_path: format!("database:{id}"), thread_id: id.clone(), database_only: true,
            provider: record.provider.clone(), archived: record.info.archived.unwrap_or_default(),
            cwd: record.catalog.cwd.clone(), timestamp: timestamp(record.catalog.created_at),
            updated_at: timestamp(record.catalog.updated_at), internal: record.internal, bytes: 0,
            source: record.info.source.clone(), attached_parent_id: record.catalog.attached_parent_id.clone(),
            thread_source: record.info.thread_source.clone(), forked: false,
            title: record.info.title.clone(), model: record.info.model.clone(), effort: record.info.effort.clone(),
            tokens: record.info.tokens, model_unserviceable: false, project: String::new(),
        });
    }
}

pub(super) fn thread_names(home: &Path) -> BTreeMap<String, String> {
    let mut names = BTreeMap::new();
    let Ok(bytes) = std::fs::read(home.join("session_index.jsonl")) else { return names; };
    for line in bytes.split(|byte| *byte == b'\n') {
        let Ok(record) = serde_json::from_slice::<serde_json::Value>(line) else { continue };
        if let (Some(id), Some(name)) = (record["id"].as_str(), record["thread_name"].as_str()) {
            if !id.trim().is_empty() && !name.trim().is_empty() {
                names.insert(id.trim().to_string(), name.trim().to_string());
            }
        }
    }
    names
}

pub(super) fn provider_candidates(conn: &Connection, table: &str, id: &str, host: Option<&str>, target: &str, excluded: &HashSet<String>) -> rusqlite::Result<Vec<String>> {
    let scope = if host.is_some() { " AND host_id = ?2" } else { "" };
    let sql = format!("SELECT {id} FROM {table} WHERE COALESCE({id}, '') <> '' AND model_provider IS NOT ?1{scope}");
    let mut params: Vec<&dyn rusqlite::ToSql> = vec![&target];
    if let Some(ref host) = host { params.push(host); }
    let mut statement = conn.prepare(&sql)?;
    let rows = statement.query_map(params.as_slice(), |row| row.get::<_, String>(0))?;
    rows.filter_map(|row| match row {
        Ok(id) if excluded.contains(&id) => None,
        other => Some(other),
    }).collect()
}
