use super::{config::{invalid, PrivacyConfig, PrivacyMode}, detectors::{self, Scan}};
use crate::{error::AppResult, model::{CategoryType, Protocol}, store::Store};
use serde::Serialize;
use serde_json::Value;
use std::{borrow::Cow, collections::BTreeMap};
use zeroize::Zeroizing;

const MAX_TEXT_BYTES: usize = 4 * 1024 * 1024;
const MAX_PREVIEW_BYTES: usize = 64 * 1024;

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub counts: BTreeMap<String, usize>,
    pub unscanned: bool,
}

pub fn terms(store: &Store, config: &PrivacyConfig) -> AppResult<Zeroizing<Vec<String>>> {
    let Some(id) = &config.terms_secret else { return Ok(Zeroizing::new(Vec::new())); };
    let raw = store.secret_for(id)?.ok_or_else(|| invalid("敏感词库不可读取，未发送请求"))?;
    let terms: Vec<String> = serde_json::from_str(&raw).map_err(|_| invalid("敏感词库格式无效，未发送请求"))?;
    if terms.len() != config.term_count || terms.len() > 100 || terms.iter().any(|s| s.chars().count() < 3 || s.len() > 256) {
        return Err(invalid("敏感词库不完整，未发送请求"));
    }
    Ok(Zeroizing::new(terms))
}

fn argument_text<'a>(value: &'a Value, out: &mut Vec<Cow<'a, str>>) {
    match value {
        Value::String(text) => out.push(Cow::Borrowed(text)),
        Value::Array(values) => { for value in values { out.push(Cow::Borrowed("\n")); argument_text(value, out); } }
        Value::Object(values) => { for (key, value) in values {
            out.extend([Cow::Borrowed("\n"), Cow::Borrowed(key.as_str()), Cow::Borrowed("=")]);
            argument_text(value, out);
        } }
        Value::Number(number) => out.push(Cow::Owned(number.to_string())),
        Value::Bool(value) => out.push(Cow::Borrowed(if *value { "true" } else { "false" })),
        Value::Null => {}
    }
}

fn is_text_block(value: &Value) -> bool {
    matches!(value["type"].as_str(), Some("text" | "input_text" | "output_text")) && value["text"].is_string()
}

fn text_values<'a>(value: &'a Value, out: &mut Vec<Cow<'a, str>>, unscanned: &mut bool, merge_blocks: bool) {
    match value {
        Value::String(s) => out.push(Cow::Borrowed(s)),
        Value::Array(values) => {
            let mut previous_text = false;
            for value in values {
                let text = is_text_block(value);
                if !merge_blocks || !previous_text || !text { out.push(Cow::Borrowed("\n")); }
                text_values(value, out, unscanned, merge_blocks);
                previous_text = text;
            }
        }
        Value::Object(object) => {
            let kind = object.get("type").and_then(Value::as_str).unwrap_or("");
            if matches!(kind, "image" | "image_url" | "input_image" | "input_file" | "file" | "document" | "redacted_thinking" | "item_reference") {
                *unscanned = true;
                return;
            }
            for (key, value) in object {
                // Tool arguments are user data, not protocol envelopes: even name/type/source are text.
                if kind == "tool_use" && key == "input" || key == "arguments" {
                    out.push(Cow::Borrowed("\n"));
                    argument_text(value, out);
                    continue;
                }
                if matches!(key.as_str(), "signature" | "encrypted_content") {
                    if !value.is_null() { *unscanned = true; }
                    continue;
                }
                if matches!(key.as_str(), "id" | "call_id" | "tool_use_id" | "tool_call_id" | "name" | "role" | "type" | "model" | "cache_control" | "source") {
                    continue;
                }
                if key != "text" || !matches!(kind, "text" | "input_text" | "output_text") {
                    out.push(Cow::Borrowed("\n"));
                }
                text_values(value, out, unscanned, merge_blocks);
            }
        }
        _ => {}
    }
}

fn collect_text(body: &Value, protocol: Protocol, merge_blocks: bool) -> AppResult<(String, bool)> {
    if !body.is_object() { return Err(invalid("请求不是有效的 JSON 对象，无法执行敏感内容检查")); }
    let mut parts = Vec::new();
    let mut unscanned = false;
    let fields: &[&str] = match protocol {
        Protocol::Anthropic => &["system", "messages", "tools"],
        Protocol::OpenaiChat | Protocol::Gemini => &["messages", "tools", "functions"],
        Protocol::OpenaiResponses => &["instructions", "input", "tools"],
    };
    for field in fields {
        if let Some(value) = body.get(*field) {
            parts.push(Cow::Borrowed("\n"));
            text_values(value, &mut parts, &mut unscanned, merge_blocks);
        }
    }
    let total = parts.iter().try_fold(0usize, |size, s| size.checked_add(s.len()))
        .filter(|size| *size <= MAX_TEXT_BYTES).ok_or_else(|| invalid("文本超过敏感内容检查上限，未发送请求"))?;
    let mut text = String::with_capacity(total);
    for part in parts { text.push_str(&part); }
    Ok((text, unscanned))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum RedactScope { Content, Arguments }

fn protected_key(key: &str) -> bool {
    matches!(key, "id" | "call_id" | "tool_use_id" | "tool_call_id" | "name" | "role" | "type" | "model" | "cache_control" | "source" | "signature" | "encrypted_content")
}

fn argument_field(kind: &str, key: &str) -> bool {
    key == "arguments" || kind == "tool_use" && key == "input"
}

fn redact_value(value: &mut Value, scope: RedactScope, config: &PrivacyConfig, terms: &[String]) -> AppResult<()> {
    match value {
        Value::String(text) => {
            let result = detectors::scan(text, config, terms);
            if result.limited { return Err(invalid("敏感内容命中数量超过遮罩上限，未发送请求")); }
            if !result.findings.is_empty() { *text = result.redacted; }
        }
        Value::Array(values) => {
            for value in values { redact_value(value, scope, config, terms)?; }
        }
        Value::Object(object) => {
            let kind = object.get("type").and_then(Value::as_str).unwrap_or("").to_owned();
            let keys: Vec<String> = object.keys().cloned().collect();
            for key in keys {
                // Protocol metadata stays intact at every nesting level. Tool arguments are
                // user data, but fields such as `signature`, `id`, and `type` can still be
                // interpreted by an upstream parser when they appear inside that data.
                if protected_key(&key) { continue; }
                if scope == RedactScope::Arguments {
                    let key_scan = detectors::scan(&key, config, terms);
                    if key_scan.limited || !key_scan.findings.is_empty() {
                        return Err(invalid("工具参数名称无法安全遮罩，未发送请求"));
                    }
                }
                let child_scope = if scope == RedactScope::Arguments || argument_field(&kind, &key) {
                    RedactScope::Arguments
                } else {
                    RedactScope::Content
                };
                if let Some(child) = object.get_mut(&key) { redact_value(child, child_scope, config, terms)?; }
            }
        }
        _ => {}
    }
    Ok(())
}

fn record_outcome(store: &Store, category: CategoryType, config: &PrivacyConfig, result: &Outcome, blocked: bool) {
    store.routing_runtime.update(category, |activity| {
        activity.checked = activity.checked.saturating_add(1);
        activity.blocked = activity.blocked.saturating_add(u64::from(blocked));
        activity.privacy = if blocked { "blocked" }
            else if config.mode == PrivacyMode::Redact && !result.counts.is_empty() { "redacted" }
            else if !result.counts.is_empty() { "warned" }
            else if result.unscanned { "partial" }
            else { "checked" }.into();
        activity.findings = result.counts.clone();
    });
}

pub fn prepare_request(store: &Store, category: CategoryType, body: &Value, protocol: Protocol, config: &PrivacyConfig) -> AppResult<(Value, Outcome)> {
    if config.mode == PrivacyMode::Off { return Ok((body.clone(), Outcome::default())); }
    let checked = terms(store, config).and_then(|terms| scan_request(body, protocol, config, &terms));
    match checked {
        Ok(result) => {
            let blocked = config.mode == PrivacyMode::Block && !result.counts.is_empty();
            if blocked { record_outcome(store, category, config, &result, true); return Err(invalid("敏感内容防护已拦截本次请求，未发送给判断模型或业务上游；请在路由策略中检查命中类型")); }
            if config.mode == PrivacyMode::Redact && result.unscanned {
                record_outcome(store, category, config, &result, true);
                return Err(invalid("遮罩模式无法确认图片、附件或加密推理内容，未发送请求"));
            }
            let next = if config.mode == PrivacyMode::Redact && !result.counts.is_empty() {
                let terms = terms(store, config)?;
                let mut next = body.clone();
                let fields: &[&str] = match protocol {
                    Protocol::Anthropic => &["system", "messages", "tools"],
                    Protocol::OpenaiChat | Protocol::Gemini => &["messages", "tools", "functions"],
                    Protocol::OpenaiResponses => &["instructions", "input", "tools"],
                };
                let object = next.as_object_mut().ok_or_else(|| invalid("请求不是有效的 JSON 对象，无法执行敏感内容遮罩"))?;
                for field in fields {
                    if let Some(value) = object.get_mut(*field) { redact_value(value, RedactScope::Content, config, &terms)?; }
                }
                next
            } else { body.clone() };
            record_outcome(store, category, config, &result, false);
            Ok((next, result))
        }
        Err(error) => {
            let result = Outcome { unscanned: true, ..Default::default() };
            let blocked = matches!(config.mode, PrivacyMode::Block | PrivacyMode::Redact);
            store.routing_runtime.update(category, |activity| {
                activity.privacy = "scan_failed".into();
                activity.findings.clear();
                activity.blocked = activity.blocked.saturating_add(u64::from(blocked));
            });
            if blocked { Err(error) } else { Ok((body.clone(), result)) }
        }
    }
}

pub fn scan_request(body: &Value, protocol: Protocol, config: &PrivacyConfig, terms: &[String]) -> AppResult<Outcome> {
    let mut outcome = Outcome::default();
    for merge_blocks in [false, true] {
        let (text, unscanned) = collect_text(body, protocol, merge_blocks)?;
        let text = Zeroizing::new(text);
        let result = detectors::scan(&text, config, terms);
        if result.limited { return Err(invalid("敏感内容命中数量超过检查上限，未发送请求")); }
        outcome.unscanned |= unscanned;
        for (kind, count) in result.counts {
            let existing = outcome.counts.entry(kind).or_default();
            *existing = (*existing).max(count);
        }
    }
    Ok(outcome)
}

pub fn enforce(store: &Store, category: CategoryType, body: &Value, protocol: Protocol, config: &PrivacyConfig) -> AppResult<Outcome> {
    prepare_request(store, category, body, protocol, config).map(|(_, outcome)| outcome)
}

#[tauri::command]
pub async fn preview_sensitive_content(state: tauri::State<'_, crate::AppState>, category_id: CategoryType, text: String, credentials: bool, emails: bool, phones: bool) -> Result<Scan, String> {
    if text.len() > MAX_PREVIEW_BYTES { return Err("试扫文本最多 64 KiB".into()); }
    let store = state.store.clone();
    let text = Zeroizing::new(text);
    tauri::async_runtime::spawn_blocking(move || {
        let policy = super::settings(&store)?.categories.get(&category_id).cloned().unwrap_or_default();
        let config = PrivacyConfig { credentials, emails, phones, ..policy.privacy };
        let terms = terms(&store, &config)?;
        Ok::<_, crate::error::AppError>(detectors::scan(&text, &config, &terms))
    }).await.map_err(|_| "本地试扫失败".to_owned())?.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn structured_credentials_keep_keys_and_scalar_values() {
        for input in [json!({"password":"private-fixture"}), json!({"nested":[{"access_token":"private-fixture"}]}), json!({"password":12345678})] {
            for (protocol, body) in [
                (Protocol::Anthropic, json!({"messages":[{"role":"assistant","content":[{"type":"tool_use","input":input}]}]})),
                (Protocol::OpenaiChat, json!({"messages":[{"role":"assistant","tool_calls":[{"function":{"arguments":input}}]}]})),
                (Protocol::OpenaiResponses, json!({"input":[{"type":"function_call","arguments":input}]})),
            ] {
                let result = scan_request(&body, protocol, &PrivacyConfig::default(), &[]).unwrap();
                assert_eq!(result.counts.get("credential"), Some(&1), "{body}");
            }
        }
    }

    #[test]
    fn independent_messages_and_fields_preserve_detector_boundaries() {
        let token = format!("sk-proj-{}", "F".repeat(30));
        for (protocol, body) in [
            (Protocol::Anthropic, json!({"system":"You are helpful","messages":[{"role":"user","content":token}]})),
            (Protocol::OpenaiChat, json!({"messages":[{"role":"system","content":"You are helpful"},{"role":"user","content":token}]})),
            (Protocol::OpenaiResponses, json!({"instructions":"You are helpful","input":token})),
            (Protocol::Anthropic, json!({"messages":[{"role":"user","content":[{"type":"text","text":"prefix"},{"type":"text","text":token}]}]})),
            (Protocol::OpenaiResponses, json!({"input":[{"type":"function_call","arguments":{"first":"ordinary","second":token}}]})),
        ] {
            let result = scan_request(&body, protocol, &PrivacyConfig::default(), &[]).unwrap();
            assert_eq!(result.counts.get("api_key"), Some(&1));
        }
    }

    #[test]
    fn tool_argument_keys_are_not_protocol_metadata() {
        for field in ["name", "type", "source", "id", "model", "signature", "encrypted_content"] {
            let body = json!({"messages":[{"role":"assistant","content":[{"type":"tool_use","input":{field:"private-needle"}}]}]});
            let result = scan_request(&body, Protocol::Anthropic, &PrivacyConfig::default(), &["private-needle".into()]).unwrap();
            assert_eq!(result.counts.get("custom"), Some(&1), "argument field {field}");
        }
    }

    #[test]
    fn routing_matrix_privacy_fail_closed_and_warn_preserves_body() {
        let dir = std::env::temp_dir().join(format!("sr-private-matrix-{}", uuid::Uuid::new_v4()));
        let store = Store::new_at(dir.join("config.json"), dir.join("secrets.enc")).unwrap();
        let missing = PrivacyConfig { mode: PrivacyMode::Block, terms_secret: Some("__routing_terms_missing".into()), term_count: 1, ..Default::default() };
        let body = json!({"messages":[{"role":"user","content":"ordinary text"}]});
        assert!(enforce(&store, CategoryType::ClaudeCli, &body, Protocol::Anthropic, &missing).is_err());
        let huge = json!({"input":"x".repeat(MAX_TEXT_BYTES + 1)});
        let block = PrivacyConfig { mode: PrivacyMode::Block, ..Default::default() };
        assert!(enforce(&store, CategoryType::Codex, &huge, Protocol::OpenaiResponses, &block).is_err());
        let secret = format!("sk-proj-{}", "a".repeat(32));
        for (protocol, body) in [
            (Protocol::Anthropic, json!({"system":secret,"messages":[]})),
            (Protocol::OpenaiChat, json!({"messages":[{"role":"assistant","tool_calls":[{"function":{"arguments":secret}}]}]})),
            (Protocol::OpenaiResponses, json!({"input":[{"type":"function_call","arguments":secret}]})),
        ] {
            let before = body.clone();
            assert!(enforce(&store, CategoryType::Codex, &body, protocol, &block).is_err());
            let warn = PrivacyConfig { mode: PrivacyMode::Warn, ..Default::default() };
            assert!(!enforce(&store, CategoryType::Codex, &body, protocol, &warn).unwrap().counts.is_empty());
            assert_eq!(body, before);
        }
        drop(store); std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn routing_matrix_locked_terms_and_match_limit() {
        let dir = std::env::temp_dir().join(format!("sr-locked-terms-{}", uuid::Uuid::new_v4()));
        let store = Store::credential_fixture(dir.join("config.json"), dir.join("secrets.enc")).unwrap();
        let policy = super::super::config::CategoryPolicy { privacy: PrivacyConfig { mode: PrivacyMode::Block, ..Default::default() }, ..Default::default() };
        super::super::save_policy(&store, CategoryType::Codex, policy, Some(vec!["private-term".into()]), 0).unwrap();
        let config = super::super::settings(&store).unwrap().categories[&CategoryType::Codex].privacy.clone();
        assert!(!std::fs::read_to_string(dir.join("config.json")).unwrap().contains("private-term"));
        store.secrets.write().set_fixture_password("Violet!River7-Cobalt9").unwrap();
        store.secrets.write().lock();
        assert!(enforce(&store, CategoryType::Codex, &json!({"input":"ordinary"}), Protocol::OpenaiResponses, &config).is_err());
        let text = (0..300).map(|n| format!("user{n}@example.com ")).collect::<String>();
        let config = PrivacyConfig { mode: PrivacyMode::Block, emails: true, ..Default::default() };
        assert!(scan_request(&json!({"input":text}), Protocol::OpenaiResponses, &config, &[]).is_err());
        drop(store); std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn scans_three_protocols_and_tool_results_without_altering_the_body() {
        let token = format!("sk-proj-{}", "A".repeat(32));
        for (protocol, body) in [
            (Protocol::Anthropic, json!({"messages":[{"role":"user","content":[{"type":"tool_result","content":token}]}]})),
            (Protocol::OpenaiChat, json!({"messages":[{"role":"tool","content":token}]})),
            (Protocol::OpenaiResponses, json!({"input":[{"type":"function_call_output","output":token}]})),
        ] {
            let before = body.clone();
            let result = scan_request(&body, protocol, &PrivacyConfig::default(), &[]).unwrap();
            assert_eq!(result.counts.get("api_key"), Some(&1));
            assert_eq!(body, before);
        }
    }
    #[test]
    fn split_text_is_scanned_but_binary_and_encrypted_fields_are_not_claimed_safe() {
        let body = json!({"messages":[{"role":"user","content":[{"type":"text","text":"sk-proj-"},{"type":"text","text":"abcdefghijklmnop0123456789012345"},{"type":"image","source":{"data":"private image"}}]}]});
        let result = scan_request(&body, Protocol::Anthropic, &PrivacyConfig::default(), &[]).unwrap();
        assert!(result.unscanned);
        assert_eq!(result.counts.get("api_key"), Some(&1));
        assert!(scan_request(&Value::Null, Protocol::Anthropic, &PrivacyConfig::default(), &[]).is_err());
    }

    #[test]
    fn redact_request_preserves_protocol_fields_and_masks_user_content() {
        let dir = std::env::temp_dir().join(format!("sr-redact-{}", uuid::Uuid::new_v4()));
        let store = Store::new_at(dir.join("config.json"), dir.join("secrets.enc")).unwrap();
        let token = format!("sk-proj-{}", "A".repeat(32));
        let body = json!({
            "model": "fixture-model",
            "messages": [{"role":"user", "content":[{"type":"text", "text":token}]}],
            "tools": [{"name":"keep_this_tool", "input_schema":{"type":"object"}}]
        });
        let config = PrivacyConfig { mode: PrivacyMode::Redact, ..Default::default() };
        let (masked, outcome) = prepare_request(&store, CategoryType::ClaudeCli, &body, Protocol::Anthropic, &config).unwrap();
        assert_eq!(masked["model"], "fixture-model");
        assert_eq!(masked["messages"][0]["role"], "user");
        assert_eq!(masked["messages"][0]["content"][0]["text"], "[REDACTED]");
        assert_eq!(masked["tools"][0]["name"], "keep_this_tool");
        assert_eq!(outcome.counts.get("api_key"), Some(&1));
        assert!(!masked.to_string().contains(&token));
        drop(store); std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn redact_request_masks_tool_arguments_without_changing_argument_names() {
        let dir = std::env::temp_dir().join(format!("sr-redact-tool-{}", uuid::Uuid::new_v4()));
        let store = Store::new_at(dir.join("config.json"), dir.join("secrets.enc")).unwrap();
        let token = format!("sk-proj-{}", "B".repeat(32));
        let body = json!({"messages":[{"role":"assistant","tool_calls":[{"id":"call_1","type":"function","function":{"name":"lookup","arguments":{"api_key_value":token}}}]}]});
        let config = PrivacyConfig { mode: PrivacyMode::Redact, ..Default::default() };
        let (masked, _) = prepare_request(&store, CategoryType::ClaudeCli, &body, Protocol::OpenaiChat, &config).unwrap();
        assert_eq!(masked["messages"][0]["tool_calls"][0]["function"]["name"], "lookup");
        assert_eq!(masked["messages"][0]["tool_calls"][0]["function"]["arguments"]["api_key_value"], "[REDACTED]");
        drop(store); std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn redact_request_preserves_protocol_fields_inside_nested_tool_arguments() {
        let dir = std::env::temp_dir().join(format!("sr-redact-protocol-fields-{}", uuid::Uuid::new_v4()));
        let store = Store::new_at(dir.join("config.json"), dir.join("secrets.enc")).unwrap();
        let token = format!("sk-proj-{}", "C".repeat(32));
        let body = json!({
            "messages": [{
                "role": "assistant",
                "tool_calls": [{
                    "id": "call_2",
                    "type": "function",
                    "function": {
                        "name": "lookup",
                        "arguments": {
                            "payload": {
                                "signature": token,
                                "encrypted_content": token,
                                "cache_control": {"type": "ephemeral"},
                                "tool_use_id": "toolu_2",
                                "tool_call_id": "call_2",
                                "id": "nested-id",
                                "type": "user-data-type",
                                "role": "user",
                                "name": "nested-name",
                                "model": "nested-model",
                                "safe_value": token
                            }
                        }
                    }
                }]
            }]
        });
        let config = PrivacyConfig { mode: PrivacyMode::Redact, ..Default::default() };
        let (masked, _) = prepare_request(&store, CategoryType::ClaudeCli, &body, Protocol::OpenaiChat, &config).unwrap();
        let payload = &masked["messages"][0]["tool_calls"][0]["function"]["arguments"]["payload"];
        assert_eq!(payload["signature"], token);
        assert_eq!(payload["encrypted_content"], token);
        assert_eq!(payload["cache_control"]["type"], "ephemeral");
        assert_eq!(payload["tool_use_id"], "toolu_2");
        assert_eq!(payload["tool_call_id"], "call_2");
        assert_eq!(payload["id"], "nested-id");
        assert_eq!(payload["type"], "user-data-type");
        assert_eq!(payload["role"], "user");
        assert_eq!(payload["name"], "nested-name");
        assert_eq!(payload["model"], "nested-model");
        assert_eq!(payload["safe_value"], "[REDACTED]");
        drop(store); std::fs::remove_dir_all(dir).ok();
    }
}
