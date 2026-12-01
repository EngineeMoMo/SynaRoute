use rusqlite::{types::Value, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
enum Cell { Null, Integer(i64), Real(f64), Text(String), Blob(Vec<u8>) }

impl Cell {
    fn from_value(value: Value) -> Self {
        match value { Value::Null => Self::Null, Value::Integer(value) => Self::Integer(value), Value::Real(value) => Self::Real(value),
            Value::Text(value) => Self::Text(value), Value::Blob(value) => Self::Blob(value) }
    }
    fn value(&self) -> Value {
        match self { Self::Null => Value::Null, Self::Integer(value) => Value::Integer(*value), Self::Real(value) => Value::Real(*value),
            Self::Text(value) => Value::Text(value.clone()), Self::Blob(value) => Value::Blob(value.clone()) }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Table { name: String, host: Option<String>, columns: Vec<String>, rows: Vec<Vec<Cell>> }

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(super) struct Database { pub path: PathBuf, tables: Vec<Table> }

fn quote(name: &str) -> String { format!("\"{}\"", name.replace('"', "\"\"")) }
fn connect(path: &Path, write: bool) -> Result<Connection, String> {
    let connection = Connection::open_with_flags(path, if write { OpenFlags::SQLITE_OPEN_READ_WRITE } else { OpenFlags::SQLITE_OPEN_READ_ONLY }).map_err(|error| error.to_string())?;
    connection.busy_timeout(std::time::Duration::from_secs(3)).map_err(|error| error.to_string())?;
    Ok(connection)
}

fn columns(connection: &Connection, table: &str) -> Result<Vec<String>, String> {
    connection.prepare(&format!("PRAGMA table_info({})", quote(table))).and_then(|mut query| query.query_map([], |row| row.get(1))?.collect())
        .map_err(|error| error.to_string())
}

fn predicate(table: &Table) -> Result<String, String> {
    match (table.name.as_str(), table.host.is_some()) {
        ("threads", false) => Ok("id = ?1".into()),
        ("local_thread_catalog" | "local_thread_catalog_scan_entries" | "thread_timeline_ledger", true) => Ok("thread_id = ?1 AND host_id = ?2".into()),
        ("thread_dynamic_tools" | "thread_goals" | "stage1_outputs" | "automation_runs" | "inbox_items" | "thread_attachments" | "thread_read_receipts", false) => Ok("thread_id = ?1".into()),
        ("thread_spawn_edges", false) => Ok("parent_thread_id = ?1 OR child_thread_id = ?1".into()),
        ("agent_job_items", false) => {
            let extra = if table.rows.is_empty() { String::new() } else { format!(" OR id IN ({})", std::iter::repeat_n("?", table.rows.len()).collect::<Vec<_>>().join(",")) };
            Ok(format!("assigned_thread_id = ?1{extra}"))
        }
        _ => Err("Unrecognized session backup table".into()),
    }
}

fn parameters(table: &Table, id: &str) -> Result<Vec<Value>, String> {
    let mut values = vec![Value::Text(id.into())];
    if let Some(host) = &table.host { values.push(Value::Text(host.clone())); }
    if table.name == "agent_job_items" {
        let column = table.columns.iter().position(|name| name == "id").ok_or("Agent job schema missing id")?;
        for row in &table.rows { values.push(row.get(column).ok_or("Agent job backup missing id")?.value()); }
    }
    Ok(values)
}

fn read(connection: &Connection, table: &Table, id: &str) -> Result<Table, String> {
    if columns(connection, &table.name)? != table.columns { return Err("Session database schema changed; refresh before continuing".into()); }
    let names = table.columns.iter().map(|name| quote(name)).collect::<Vec<_>>().join(",");
    let mut query = connection.prepare(&format!("SELECT {names} FROM {} WHERE {}", quote(&table.name), predicate(table)?)).map_err(|error| error.to_string())?;
    let rows = query.query_map(rusqlite::params_from_iter(parameters(table, id)?), |row| {
        (0..table.columns.len()).map(|index| row.get::<_, Value>(index).map(Cell::from_value)).collect::<rusqlite::Result<Vec<_>>>()
    }).map_err(|error| error.to_string())?.collect::<rusqlite::Result<Vec<_>>>().map_err(|error| error.to_string())?;
    Ok(Table { rows, ..table.clone() })
}

pub(super) fn capture(paths: &[PathBuf], id: &str) -> Result<Vec<Database>, String> {
    paths.iter().map(|path| {
        let connection = connect(path, false)?;
        let mut tables = Vec::new();
        for name in ["thread_dynamic_tools", "thread_goals", "stage1_outputs", "thread_spawn_edges", "agent_job_items", "thread_attachments", "thread_read_receipts",
            "automation_runs", "inbox_items", "thread_timeline_ledger", "local_thread_catalog_scan_entries", "local_thread_catalog", "threads"] {
            let columns = columns(&connection, name)?;
            if columns.is_empty() { continue; }
            let host = if matches!(name, "local_thread_catalog" | "local_thread_catalog_scan_entries" | "thread_timeline_ledger") {
                match super::super::catalog::host_id(&connection) {
                    Some(host) => Some(host),
                    None => {
                        let present: bool = connection.query_row(&format!("SELECT EXISTS(SELECT 1 FROM {} WHERE thread_id=?1)", quote(name)), [id], |row| row.get(0)).map_err(|error| error.to_string())?;
                        if present { return Err("Cannot identify the local catalog host; nothing deleted".into()); }
                        continue;
                    }
                }
            } else { None };
            tables.push(read(&connection, &Table { name: name.into(), host, columns, rows: Vec::new() }, id)?);
        }
        Ok(Database { path: path.clone(), tables })
    }).collect()
}

fn replace(connection: &Connection, table: &Table, id: &str) -> Result<(), String> {
    if table.name == "agent_job_items" {
        let key = table.columns.iter().position(|name| name == "id").ok_or("Agent job schema missing id")?;
        let assigned = table.columns.iter().position(|name| name == "assigned_thread_id").ok_or("Agent job schema missing assignment")?;
        for row in &table.rows {
            connection.execute("UPDATE agent_job_items SET assigned_thread_id=?1 WHERE id=?2", rusqlite::params![row[assigned].value(), row[key].value()]).map_err(|error| error.to_string())?;
        }
        return Ok(());
    }
    let removed = connection.execute(&format!("DELETE FROM {} WHERE {}", quote(&table.name), predicate(table)?), rusqlite::params_from_iter(parameters(table, id)?)).map_err(|error| error.to_string())?;
    let names = table.columns.iter().map(|name| quote(name)).collect::<Vec<_>>().join(",");
    let holes = std::iter::repeat_n("?", table.columns.len()).collect::<Vec<_>>().join(",");
    for row in &table.rows {
        if row.len() != table.columns.len() { return Err("Invalid session backup row".into()); }
        connection.execute(&format!("INSERT INTO {} ({names}) VALUES ({holes})", quote(&table.name)), rusqlite::params_from_iter(row.iter().map(Cell::value))).map_err(|error| error.to_string())?;
    }
    if table.name == "local_thread_catalog" && (removed > 0 || !table.rows.is_empty()) {
        let metadata = columns(connection, "local_thread_catalog_metadata")?;
        if !metadata.is_empty() {
            connection.execute("UPDATE local_thread_catalog_metadata SET catalog_revision = catalog_revision + 1", []).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

struct Pending { connection: Connection, before: Vec<Table>, after: Vec<Table>, committed: bool }
pub(super) struct Batch { pending: Vec<Pending>, id: String }

fn deleted(table: &Table) -> Result<Table, String> {
    let mut target = table.clone();
    if table.name == "agent_job_items" {
        let assigned = table.columns.iter().position(|name| name == "assigned_thread_id").ok_or("Agent job schema missing assignment")?;
        for row in &mut target.rows { *row.get_mut(assigned).ok_or("Invalid job backup")? = Cell::Null; }
    } else { target.rows.clear(); }
    Ok(target)
}

fn belongs(table: &Table, row: &[Cell], id: &str) -> bool {
    let matches = |key: &str, value: &str| table.columns.iter().position(|name| name == key).and_then(|index| row.get(index)) == Some(&Cell::Text(value.into()));
    let key = match table.name.as_str() { "threads" => "id", "agent_job_items" => "assigned_thread_id", _ => "thread_id" };
    let identity = if table.name == "thread_spawn_edges" { matches("parent_thread_id", id) || matches("child_thread_id", id) } else { matches(key, id) };
    identity && table.host.as_ref().is_none_or(|host| matches("host_id", host))
}

impl Batch {
    pub(super) fn prepare(databases: &[Database], id: &str, restore: bool) -> Result<Self, String> {
        let mut batch = Self { pending: Vec::new(), id: id.into() };
        for database in databases {
            let connection = connect(&database.path, true)?;
            connection.execute_batch("BEGIN IMMEDIATE").map_err(|error| error.to_string())?;
            let mut before = Vec::new();
            let mut after = Vec::new();
            let mut tables: Vec<_> = database.tables.iter().collect();
            if restore { tables.reverse(); }
            for table in tables {
                if table.host.as_ref().is_some_and(|host| super::super::catalog::host_id(&connection).as_ref() != Some(host)) {
                    return Err("本地主机标识已变化，未操作远程记录 / Local host identity changed".into());
                }
                let current = read(&connection, table, id)?;
                if if restore { current != deleted(table)? && current != *table } else { current != *table } {
                    return Err("会话记录已变化，未覆盖 / Session records changed; nothing overwritten".into());
                }
                if table.rows.iter().any(|row| !belongs(table, row, id)) { return Err("Backup contains an unrelated session".into()); }
                let target = if restore { table.clone() } else { deleted(table)? };
                if current != target { replace(&connection, &target, id)?; }
                before.push(current); after.push(target);
            }
            batch.pending.push(Pending { connection, before, after, committed: false });
        }
        Ok(batch)
    }

    pub(super) fn commit(mut self) -> Result<(), String> {
        for index in 0..self.pending.len() {
            if let Err(error) = self.pending[index].connection.execute_batch("COMMIT") {
                let mut failures = Vec::new();
                for prior in self.pending.iter_mut().take(index) {
                    let rollback = (|| {
                        prior.connection.execute_batch("BEGIN IMMEDIATE").map_err(|error| error.to_string())?;
                        for (before, after) in prior.before.iter().zip(&prior.after).rev() {
                            if read(&prior.connection, after, &self.id)? != *after { return Err("Records changed during rollback".to_string()); }
                            if before != after { replace(&prior.connection, before, &self.id)?; }
                        }
                        prior.connection.execute_batch("COMMIT").map_err(|error| error.to_string())
                    })();
                    if let Err(error) = rollback { let _ = prior.connection.execute_batch("ROLLBACK"); failures.push(error); }
                }
                return Err(format!("{error}; Database rollback failures: {}", failures.join("; ")));
            }
            self.pending[index].committed = true;
        }
        Ok(())
    }
}

impl Drop for Batch {
    fn drop(&mut self) {
        for pending in &self.pending { if !pending.committed { let _ = pending.connection.execute_batch("ROLLBACK"); } }
    }
}
