//! Rectify an upstream rejection of replayed plaintext reasoning.
//!
//! Some OpenAI Responses backends reject reasoning items whose `content` array
//! is non-empty. Anthropic clients keep those items inside thinking
//! signatures, so the same check must inspect both protocol shapes. When the
//! request carries such plaintext, drop the replayed reasoning items once and
//! retry on the same key; encrypted-only histories are left untouched.

use crate::model::{CategoryType, ProviderKey};
use crate::store::Store;
use serde_json::Value;

use super::reasoning_bridge::openai_reasoning_item_from_anthropic_block;

fn has_plaintext(item: &Value) -> bool {
    item.get("type").and_then(Value::as_str) == Some("reasoning")
        && item
            .get("content")
            .and_then(Value::as_array)
            .is_some_and(|content| !content.is_empty())
}

pub(crate) fn carries_plaintext_reasoning(request: &Value) -> bool {
    let in_input = request
        .get("input")
        .and_then(Value::as_array)
        .is_some_and(|items| items.iter().any(has_plaintext));
    in_input
        || request
            .get("messages")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|message| message.get("content").and_then(Value::as_array))
            .flatten()
            .filter_map(openai_reasoning_item_from_anthropic_block)
            .any(|item| has_plaintext(&item))
}

fn is_content_array_rejection(message: &str) -> bool {
    message.contains("Invalid 'input[")
        && message.contains(".content': array too long")
        && message.contains("maximum length 0")
}

fn error_has_code(body: &Value) -> bool {
    [
        body.pointer("/error/code"),
        body.get("code"),
        body.pointer("/error/error/code"),
    ]
    .into_iter()
    .flatten()
    .any(|code| code.as_str() == Some("array_above_max_length"))
}

pub(crate) fn is_reasoning_replay_rejection(status: u16, body: &str) -> bool {
    if status != 400 {
        return false;
    }
    if let Ok(payload) = serde_json::from_str::<Value>(body) {
        if error_has_code(&payload) {
            return true;
        }
    }
    body.contains("array_above_max_length") || is_content_array_rejection(body)
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct RemovedReasoning {
    pub reasoning_items: usize,
    pub messages: usize,
}

impl RemovedReasoning {
    fn any(&self) -> bool {
        self.reasoning_items > 0 || self.messages > 0
    }
}

fn strip_anthropic_blocks(payload: &mut Value, removed: &mut RemovedReasoning) {
    let Some(messages) = payload.get_mut("messages").and_then(Value::as_array_mut) else {
        return;
    };
    let before_messages = messages.len();
    messages.retain_mut(|message| {
        let Some(content) = message.get_mut("content").and_then(Value::as_array_mut) else {
            return true;
        };
        let before = content.len();
        content.retain(|block| {
            if openai_reasoning_item_from_anthropic_block(block).is_some() {
                removed.reasoning_items += 1;
                return false;
            }
            true
        });
        !(before > 0 && content.is_empty())
    });
    removed.messages = before_messages.saturating_sub(messages.len());
}

fn strip_responses_reasoning(payload: &mut Value, removed: &mut RemovedReasoning) {
    let Some(items) = payload.get_mut("input").and_then(Value::as_array_mut) else {
        return;
    };
    let before = items.len();
    items.retain(|item| item.get("type").and_then(Value::as_str) != Some("reasoning"));
    removed.reasoning_items += before.saturating_sub(items.len());
}

pub(crate) fn strip_replayed_reasoning(payload: &mut Value) -> RemovedReasoning {
    let mut removed = RemovedReasoning::default();
    strip_responses_reasoning(payload, &mut removed);
    strip_anthropic_blocks(payload, &mut removed);
    removed
}

pub(crate) fn rectify_on_reasoning_replay_rejection(
    status: u16,
    err: &str,
    payload: &mut Value,
    store: &Store,
    category: CategoryType,
    key: &ProviderKey,
) -> bool {
    if !is_reasoning_replay_rejection(status, err) || !carries_plaintext_reasoning(payload) {
        return false;
    }
    let removed = strip_replayed_reasoning(payload);
    if !removed.any() {
        return false;
    }
    store.append_event(
        category,
        "failover",
        Some(&key.id),
        &format!(
            "已自动摘除重放推理内容后重试 · {} · 移除推理条目 {} 个{}",
            key.name,
            removed.reasoning_items,
            if removed.messages > 0 {
                format!("、空消息 {} 条", removed.messages)
            } else {
                String::new()
            }
        ),
    );
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::upstream::reasoning_bridge::encode_openai_reasoning_item;
    use serde_json::json;

    fn item(content: Option<Value>, encrypted: Option<&str>) -> Value {
        let mut value = json!({
            "type": "reasoning",
            "id": "rs_1",
            "summary": []
        });
        if let Some(content) = content {
            value["content"] = content;
        }
        if let Some(encrypted) = encrypted {
            value["encrypted_content"] = json!(encrypted);
        }
        value
    }

    #[test]
    fn detects_plaintext_reasoning_in_both_protocol_shapes() {
        let content = json!([{ "type": "reasoning_text", "text": "thinking" }]);
        assert!(carries_plaintext_reasoning(&json!({
            "input": [item(Some(content.clone()), None)]
        })));
        let envelope = encode_openai_reasoning_item(&item(
            Some(content),
            Some("uuid-placeholder"),
        ))
        .unwrap();
        assert!(carries_plaintext_reasoning(&json!({
            "messages": [{
                "role": "assistant",
                "content": [
                    { "type": "thinking", "thinking": "thinking", "signature": envelope }
                ]
            }]
        })));
        let encrypted_only = encode_openai_reasoning_item(&item(None, Some("gAAAA"))).unwrap();
        assert!(!carries_plaintext_reasoning(&json!({
            "messages": [{
                "role": "assistant",
                "content": [
                    { "type": "thinking", "thinking": "", "signature": encrypted_only }
                ]
            }]
        })));
    }

    #[test]
    fn recognizes_both_rejection_shapes_but_not_other_errors() {
        assert!(is_reasoning_replay_rejection(
            400,
            r#"{"error":{"code":"array_above_max_length"}}"#
        ));
        assert!(is_reasoning_replay_rejection(
            400,
            "Invalid 'input[1].content': array too long. Expected an array with maximum length 0, but got an array with length 1 instead."
        ));
        assert!(!is_reasoning_replay_rejection(
            401,
            r#"{"error":{"code":"array_above_max_length"}}"#
        ));
        assert!(!is_reasoning_replay_rejection(400, "invalid api key"));
    }

    #[test]
    fn strips_responses_reasoning_and_empty_anthropic_messages() {
        let content = json!([{ "type": "reasoning_text", "text": "thinking" }]);
        let envelope = encode_openai_reasoning_item(&item(
            Some(content.clone()),
            Some("uuid-placeholder"),
        ))
        .unwrap();
        let mut body = json!({
            "input": [
                item(Some(content), Some("uuid-placeholder")),
                { "type": "message", "role": "user", "content": "hi" }
            ],
            "messages": [
                { "role": "assistant", "content": [
                    { "type": "thinking", "thinking": "thinking", "signature": envelope },
                    { "type": "text", "text": "answer" }
                ]},
                { "role": "assistant", "content": [
                    { "type": "redacted_thinking", "data": envelope }
                ]}
            ]
        });
        let removed = strip_replayed_reasoning(&mut body);
        assert_eq!(removed.reasoning_items, 3);
        assert_eq!(removed.messages, 1);
        assert_eq!(body["input"].as_array().unwrap().len(), 1);
        assert_eq!(body["messages"].as_array().unwrap().len(), 1);
        assert_eq!(body["messages"][0]["content"][0]["type"], "text");
    }
}
