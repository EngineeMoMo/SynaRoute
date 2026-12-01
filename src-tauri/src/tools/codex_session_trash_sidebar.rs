use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Default, Serialize, Deserialize)]
pub(super) struct Sidebar { entries: Vec<Entry>, projectless: Vec<Value> }
#[derive(Clone, Serialize, Deserialize)]
struct Entry { section: String, key: String, value: Value }

fn belongs(section: &str, key: &str, id: &str) -> bool {
    match section {
        "thread-projectless-output-directories" | "thread-workspace-root-hints" | "thread-writable-roots" => key == id || key == format!("local:{id}"),
        "electron-persisted-atom-state" => ["thread-client-id-v1", "thread-reference-capability"].iter()
            .any(|prefix| key == format!("{prefix}:{id}") || key == format!("{prefix}:local%3A{id}")),
        _ => false,
    }
}

fn matches(value: &Value, id: &str) -> bool { value.as_str().is_some_and(|value| value == id || value == format!("local:{id}")) }

pub(super) fn capture(bytes: Option<&[u8]>, id: &str) -> Result<Sidebar, String> {
    let Some(bytes) = bytes else { return Ok(Sidebar::default()); };
    let value: Value = serde_json::from_slice(bytes).map_err(|error| error.to_string())?;
    let root = value.as_object().ok_or("Invalid sidebar state")?;
    let mut snapshot = Sidebar::default();
    for (section, value) in root {
        if section == "projectless-thread-ids" {
            snapshot.projectless = value.as_array().ok_or("Invalid projectless session list")?.iter().filter(|value| matches(value, id)).cloned().collect();
        }
        if let Some(entries) = value.as_object() {
            for (key, value) in entries.iter().filter(|(key, _)| belongs(section, key, id)) {
                snapshot.entries.push(Entry { section: section.clone(), key: key.clone(), value: value.clone() });
            }
        }
    }
    Ok(snapshot)
}

pub(super) fn update(bytes: Option<&[u8]>, id: &str, snapshot: &Sidebar, restore: bool) -> Result<Option<Vec<u8>>, String> {
    if snapshot.entries.iter().any(|entry| !belongs(&entry.section, &entry.key, id)) || snapshot.projectless.iter().any(|value| !matches(value, id)) {
        return Err("Sidebar backup contains an unrelated session".into());
    }
    if bytes.is_none() && snapshot.entries.is_empty() && snapshot.projectless.is_empty() { return Ok(None); }
    let mut value: Value = bytes.map(serde_json::from_slice).transpose().map_err(|error| error.to_string())?.unwrap_or_else(|| serde_json::json!({}));
    let root = value.as_object_mut().ok_or("Invalid sidebar state")?;
    if restore {
        for entry in &snapshot.entries {
            let section = root.entry(entry.section.clone()).or_insert_with(|| serde_json::json!({})).as_object_mut().ok_or("Sidebar section changed")?;
            if section.get(&entry.key).is_some_and(|value| *value != entry.value) { return Err("Sidebar entry changed; nothing overwritten".into()); }
            section.insert(entry.key.clone(), entry.value.clone());
        }
        if !snapshot.projectless.is_empty() {
            let list = root.entry("projectless-thread-ids").or_insert_with(|| serde_json::json!([])).as_array_mut().ok_or("Sidebar list changed")?;
            for value in &snapshot.projectless { if !list.contains(value) { list.push(value.clone()); } }
        }
    } else {
        for (section, value) in root.iter_mut() {
            if section == "projectless-thread-ids" { value.as_array_mut().ok_or("Invalid projectless session list")?.retain(|value| !matches(value, id)); }
            if let Some(entries) = value.as_object_mut() { entries.retain(|key, _| !belongs(section, key, id)); }
        }
    }
    serde_json::to_vec_pretty(&value).map(Some).map_err(|error| error.to_string())
}
