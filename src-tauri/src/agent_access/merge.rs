use super::profiles::{Agent, Format};
use crate::error::{AppError, AppResult};
use jsonc_parser::{
    cst::{CstInputValue, CstRootNode},
    ParseOptions,
};
use serde::Serialize;
use serde_json::{json, Value};

fn unsupported() -> AppError {
    AppError::ToolConfig("不能无损合并此配置，请复制片段手动合并 / Cannot safely merge this file; copy the fragment and merge manually".into())
}

fn collision() -> AppError {
    AppError::ToolConfig(
        "已有同名提供商或模型，未覆盖 / A provider or model with this ID already exists".into(),
    )
}

pub(super) fn render(agent: Agent, value: &Value) -> AppResult<String> {
    match agent.format() {
        Format::Json => Ok(serde_json::to_string_pretty(value)? + "\n"),
        Format::Toml => toml::to_string_pretty(value).map_err(|_| unsupported()),
        Format::Yaml => serde_yaml_ng::to_string(value).map_err(|_| unsupported()),
    }
}

fn json_options(agent: Agent) -> ParseOptions {
    let json5 = matches!(agent, Agent::Openclaw | Agent::Pi);
    ParseOptions {
        allow_missing_commas: false,
        allow_loose_object_property_names: json5,
        allow_single_quoted_strings: json5,
        allow_hexadecimal_numbers: json5,
        allow_unary_plus_numbers: json5,
        allow_bare_decimal_point_numbers: json5,
        allow_non_finite_numbers: false,
        allow_extended_string_escapes: json5,
        ..Default::default()
    }
}

pub(super) fn parse(agent: Agent, text: &str) -> AppResult<Value> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    match agent.format() {
        Format::Json => jsonc_parser::parse_to_serde_value(text, &json_options(agent))
            .map_err(|_| unsupported()),
        Format::Toml => toml::from_str(text).map_err(|_| unsupported()),
        Format::Yaml => serde_yaml_ng::from_str(text).map_err(|_| unsupported()),
    }
}

type Entry<'a> = (Vec<&'a str>, &'a Value);

pub(super) fn for_target<'a>(
    agent: Agent,
    original: Option<&str>,
    profile: &'a Value,
) -> std::borrow::Cow<'a, Value> {
    let mut result = std::borrow::Cow::Borrowed(profile);
    if agent == Agent::Kimi
        && original
            .and_then(|text| parse(agent, text).ok())
            .is_some_and(|doc| doc.get("default_model").is_some())
    {
        if let Some(map) = result.to_mut().as_object_mut() {
            map.remove("default_model");
        }
    }
    result
}

fn entries(agent: Agent, profile: &Value) -> Vec<Entry<'_>> {
    match agent {
        Agent::Grok | Agent::Kimi => profile
            .as_object()
            .into_iter()
            .flatten()
            .flat_map(|(table, items)| {
                items
                    .as_object()
                    .into_iter()
                    .flatten()
                    .map(|(key, item)| (vec![table.as_str(), key.as_str()], item))
            })
            .chain(
                profile
                    .get("default_model")
                    .map(|value| (vec!["default_model"], value)),
            )
            .collect(),
        Agent::Openclaw => vec![(
            vec!["models", "providers", "synaroute"],
            &profile["models"]["providers"]["synaroute"],
        )],
        Agent::Hermes => vec![(vec!["custom_providers"], &profile["custom_providers"][0])],
        _ => {
            let table = match agent {
                Agent::Mcode => "custom_provider",
                Agent::OpencodeV1 => "provider",
                _ => "providers",
            };
            vec![(vec![table, "synaroute"], &profile[table]["synaroute"])]
        }
    }
}

fn plan<'a>(
    agent: Agent,
    expected: &mut Value,
    profile: &'a Value,
    allow_managed_update: bool,
) -> AppResult<Vec<Entry<'a>>> {
    if (agent == Agent::Opencode && expected.pointer("/provider/synaroute").is_some())
        || (agent == Agent::OpencodeV1 && expected.pointer("/providers/synaroute").is_some())
    {
        return Err(collision());
    }
    let mut edits = Vec::new();
    for (path, value) in entries(agent, profile) {
        let mut parent = &mut *expected;
        for name in &path[..path.len() - 1] {
            let map = parent.as_object_mut().ok_or_else(unsupported)?;
            if map.contains_key("$include") || map.contains_key("<<") {
                return Err(unsupported());
            }
            parent = map.entry(*name).or_insert_with(|| json!({}));
        }
        let name = path[path.len() - 1];
        let parent = parent.as_object_mut().ok_or_else(unsupported)?;
        if parent.contains_key("$include") || parent.contains_key("<<") {
            return Err(unsupported());
        }
        if agent == Agent::Hermes {
            let named = |entry: &Value| {
                entry["name"]
                    .as_str()
                    .is_some_and(|name| name.trim().eq_ignore_ascii_case("synaroute"))
            };
            if parent
                .get("providers")
                .and_then(Value::as_object)
                .is_some_and(|dict| {
                    dict.iter()
                        .any(|(key, entry)| key.eq_ignore_ascii_case("synaroute") || named(entry))
                })
            {
                return Err(collision());
            }
            let list = parent
                .entry(name)
                .or_insert_with(|| json!([]))
                .as_array_mut()
                .ok_or_else(unsupported)?;
            if let Some(index) = list.iter().position(named) {
                if list.iter().filter(|entry| named(entry)).count() != 1 {
                    return Err(collision());
                }
                if allow_managed_update {
                    list[index] = value.clone();
                    edits.push((path, value));
                    continue;
                }
                if list[index] == *value {
                    continue;
                }
                return Err(collision());
            }
            list.push(value.clone());
        } else {
            if let Some(existing) = parent.get(name) {
                if existing == value {
                    continue;
                }
            if !(agent == Agent::Grok && path == ["models", "default"] && existing.is_string())
                && !(allow_managed_update
                    && path.iter().any(|part| *part == "synaroute" || part.starts_with("synaroute/")))
                {
                    return Err(collision());
                }
            }
            parent.insert(name.into(), value.clone());
        }
        edits.push((path, value));
    }
    Ok(edits)
}

fn json_input(value: &Value) -> CstInputValue {
    match value {
        Value::Object(map) => CstInputValue::Object(
            map.iter()
                .map(|(key, item)| (key.clone(), json_input(item)))
                .collect(),
        ),
        Value::Array(items) => CstInputValue::Array(items.iter().map(json_input).collect()),
        Value::String(text) => text.clone().into(),
        Value::Number(number) => CstInputValue::Number(number.to_string()),
        Value::Bool(flag) => (*flag).into(),
        Value::Null => CstInputValue::Null,
    }
}

fn edit_json(agent: Agent, text: &str, edits: Vec<Entry<'_>>) -> AppResult<String> {
    let doc = CstRootNode::parse(text, &json_options(agent)).map_err(|_| unsupported())?;
    for (path, value) in edits {
        let mut parent = doc.object_value().ok_or_else(unsupported)?;
        for name in &path[..path.len() - 1] {
            if parent
                .properties()
                .iter()
                .filter(|prop| {
                    prop.name()
                        .and_then(|key| key.decoded_value().ok())
                        .as_deref()
                        == Some(*name)
                })
                .count()
                > 1
            {
                return Err(unsupported());
            }
            parent = parent
                .object_value_or_create(name)
                .ok_or_else(unsupported)?;
        }
        parent.append(path[path.len() - 1], json_input(value));
    }
    Ok(doc.to_string())
}

fn edit_toml(text: &str, fragment: &str, edits: Vec<Entry<'_>>) -> AppResult<String> {
    let mut doc: toml_edit::Document = text.parse().map_err(|_| unsupported())?;
    let patch: toml_edit::Document = fragment.parse().map_err(|_| unsupported())?;
    for (path, _) in edits {
        if let [name] = path.as_slice() {
            doc.insert(name, patch[*name].clone());
            continue;
        }
        let table = doc
            .entry(path[0])
            .or_insert_with(|| toml_edit::Item::Table(toml_edit::Table::new()));
        table
            .as_table_mut()
            .ok_or_else(unsupported)?
            .insert(path[1], patch[path[0]][path[1]].clone());
    }
    Ok(doc.to_string())
}

fn edit_yaml(agent: Agent, text: &str, fragment: &str, allow_managed_update: bool) -> AppResult<String> {
    let doc: yaml_edit::Document = text.parse().map_err(|_| unsupported())?;
    let patch: yaml_edit::Document = fragment.parse().map_err(|_| unsupported())?;
    let key = match agent {
        Agent::Hermes => "custom_providers",
        Agent::Mcode => "custom_provider",
        _ => "providers",
    };
    let root = doc.as_mapping().ok_or_else(unsupported)?;
    if !root.contains_key(key) {
        root.set(key, patch.get(key).ok_or_else(unsupported)?);
    } else if agent == Agent::Hermes {
        let list = root.get_sequence(key).ok_or_else(unsupported)?;
        let entry = patch
            .get_sequence(key)
            .and_then(|list| list.get(0))
            .ok_or_else(unsupported)?;
        if allow_managed_update {
            if let Some(index) = (&list).into_iter().enumerate().find_map(|(index, item)| {
                item.get("name")
                    .filter(|name| *name == "synaroute")
                    .map(|_| index)
            }) {
                if !list.set(index, entry) { return Err(unsupported()); }
            } else {
                list.push(entry);
            }
        } else {
            list.push(entry);
        }
    } else {
        let providers = root.get_mapping(key).ok_or_else(unsupported)?;
        providers.set(
            "synaroute",
            patch
                .get_mapping(key)
                .and_then(|map| map.get("synaroute"))
                .ok_or_else(unsupported)?,
        );
    }
    Ok(doc.to_string())
}

fn merged_with_mode(
    agent: Agent,
    original: Option<&str>,
    profile: &Value,
    allow_managed_update: bool,
) -> AppResult<String> {
    let fragment = render(agent, profile)?;
    let Some(original) = original else {
        return Ok(fragment);
    };
    let text = original.strip_prefix('\u{feff}').unwrap_or(original);
    let preserve_style = |mut output: String| {
        if text.contains("\r\n") && !text.replace("\r\n", "").contains('\n') {
            output = output.replace("\r\n", "\n").replace('\n', "\r\n");
        }
        if original.starts_with('\u{feff}') {
            output.insert(0, '\u{feff}');
        }
        output
    };
    if text.trim().is_empty()
        || (matches!(agent.format(), Format::Yaml)
            && text
                .lines()
                .all(|line| line.trim().is_empty() || line.trim_start().starts_with('#')))
    {
        let separator = if text.is_empty() || text.ends_with('\n') {
            ""
        } else {
            "\n"
        };
        return Ok(preserve_style(format!("{text}{separator}{fragment}")));
    }
    let mut expected = parse(agent, text)?;
    let edits = plan(agent, &mut expected, profile, allow_managed_update)?;
    if edits.is_empty() {
        return Ok(original.into());
    }
    let result = match agent.format() {
        Format::Json => edit_json(agent, text, edits)?,
        Format::Toml => edit_toml(text, &fragment, edits)?,
        Format::Yaml => edit_yaml(agent, text, &fragment, allow_managed_update)?,
    };
    let result = preserve_style(result);
    if parse(agent, &result)? != expected {
        return Err(unsupported());
    }
    Ok(result)
}

/// Merge a freshly generated SynaRoute profile into a file already managed by
/// SynaRoute. Only the provider entries owned by this application may be
/// replaced. Other providers and settings remain in the current document.
pub(super) fn merged_update(agent: Agent, current: Option<&str>, profile: &Value) -> AppResult<String> {
    merged_with_mode(agent, current, profile, true)
}

pub(super) fn merged(agent: Agent, original: Option<&str>, profile: &Value) -> AppResult<String> {
    merged_with_mode(agent, original, profile, false)
}

/// Return a copy of `current` with only values introduced by the generated
/// profile reverted. Values changed by the user after the apply are left in
/// place. This lets a restore preserve a provider or setting added later by
/// the client itself.
pub(super) fn restore(
    agent: Agent,
    current: &str,
    original: Option<&str>,
    applied: &Value,
) -> AppResult<Option<String>> {
    let current_value = parse(agent, current)?;
    // When the client has not touched the managed document, return the exact
    // original bytes. This keeps comments, ordering, BOMs and line endings
    // byte-for-byte intact on the common restore path.
    if &current_value == applied {
        return Ok(original.map(str::to_owned));
    }
    let original_value = original.map(|text| parse(agent, text)).transpose()?;
    let Some(restored) = revert_value(&current_value, original_value.as_ref(), applied) else {
        return Ok(None);
    };
    if original.is_none() && is_empty_document(&restored) {
        return Ok(None);
    }
    let rendered = render(agent, &restored)?;
    Ok(Some(preserve_style(current, rendered)))
}

fn is_empty_document(value: &Value) -> bool {
    value.as_object().is_some_and(|object| object.is_empty())
        || value.as_array().is_some_and(|array| array.is_empty())
}

fn preserve_style(original: &str, mut output: String) -> String {
    let text = original.strip_prefix('\u{feff}').unwrap_or(original);
    if text.contains("\r\n") && !text.replace("\r\n", "").contains('\n') {
        output = output.replace("\r\n", "\n").replace('\n', "\r\n");
    }
    if original.starts_with('\u{feff}') {
        output.insert(0, '\u{feff}');
    }
    output
}

fn revert_value(current: &Value, original: Option<&Value>, applied: &Value) -> Option<Value> {
    if current == applied {
        return original.cloned();
    }
    match (current, original, applied) {
        (Value::Object(current), Some(Value::Object(before)), Value::Object(after)) => {
            let mut result = current.clone();
            for (key, applied_child) in after {
                let before_child = before.get(key);
                if before_child == Some(applied_child) {
                    continue;
                }
                let Some(current_child) = result.get(key).cloned() else { continue };
                match revert_value(&current_child, before_child, applied_child) {
                    Some(value) => { result.insert(key.clone(), value); }
                    None => { result.remove(key); }
                }
            }
            Some(Value::Object(result))
        }
        (Value::Object(current), None, Value::Object(after)) => {
            let mut result = current.clone();
            for (key, applied_child) in after {
                let Some(current_child) = result.get(key).cloned() else { continue };
                match revert_value(&current_child, None, applied_child) {
                    Some(value) => { result.insert(key.clone(), value); }
                    None => { result.remove(key); }
                }
            }
            Some(Value::Object(result))
        }
        (Value::Array(current), before, Value::Array(after)) => {
            let mut result = current.clone();
            let before_items = before.and_then(Value::as_array).cloned().unwrap_or_default();
            // Hermes stores providers in a list. Remove only an unchanged
            // entry that was added by SynaRoute, leaving later user entries.
            for item in after {
                if !before_items.iter().any(|old| old == item) {
                    if let Some(index) = result.iter().position(|candidate| candidate == item) {
                        result.remove(index);
                    }
                }
            }
            // For arrays that existed before the apply, recurse by stable
            // position. User-appended entries remain untouched.
            let limit = before_items.len().min(after.len()).min(result.len());
            for index in 0..limit {
                if before_items[index] == after[index] { continue; }
                let Some(value) = result.get(index).cloned() else { continue };
                if let Some(reverted) = revert_value(&value, Some(&before_items[index]), &after[index]) {
                    result[index] = reverted;
                }
            }
            Some(Value::Array(result))
        }
        _ => Some(current.clone()),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Change {
    pub(super) path: String,
    pub(super) kind: String,
}

pub(super) fn changes(agent: Agent, before: Option<&str>, after: &str) -> AppResult<Vec<Change>> {
    let before = before.map(|text| parse(agent, text)).transpose()?;
    let after = parse(agent, after)?;
    let mut output = Vec::new();
    diff_values(before.as_ref(), Some(&after), String::new(), &mut output);
    Ok(output)
}

fn diff_values(before: Option<&Value>, after: Option<&Value>, path: String, output: &mut Vec<Change>) {
    match (before, after) {
        (None, Some(value)) => {
            if let Some(object) = value.as_object() {
                for (key, child) in object { diff_values(None, Some(child), join_path(&path, key), output); }
            } else if let Some(array) = value.as_array() {
                if !array.is_empty() { output.push(Change { path, kind: "added".into() }); }
            } else {
                output.push(Change { path, kind: "added".into() });
            }
        }
        (Some(_), None) => output.push(Change { path, kind: "removed".into() }),
        (Some(before), Some(after)) if before == after => {}
        (Some(Value::Object(before)), Some(Value::Object(after))) => {
            let mut keys = std::collections::BTreeSet::new();
            keys.extend(before.keys().cloned());
            keys.extend(after.keys().cloned());
            for key in keys { diff_values(before.get(&key), after.get(&key), join_path(&path, &key), output); }
        }
        (Some(Value::Array(_)), Some(Value::Array(_))) => output.push(Change { path, kind: "changed".into() }),
        (Some(_), Some(_)) => output.push(Change { path, kind: "changed".into() }),
        _ => {}
    }
}

fn join_path(prefix: &str, key: &str) -> String {
    if prefix.is_empty() { key.to_owned() } else { format!("{prefix}.{key}") }
}
