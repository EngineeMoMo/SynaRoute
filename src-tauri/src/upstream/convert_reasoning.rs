//! 非流式跨协议转换中的 reasoning 载体。
//!
//! Chat Completions 没有 Responses reasoning item / Anthropic thinking block 的统一字段，
//! 故在内部 Chat 中枢消息上放 `_synaroute_reasoning_items`，仅在最终目标是 Chat 时剥掉。
//! 这样 Anthropic→Chat→Responses 与 Responses→Chat→Anthropic 都能保住 signature /
//! encrypted_content，而不会退化成只剩一段纯文本。

use serde_json::{json, Map, Value};

use super::super::reasoning_bridge::{
    anthropic_block_from_openai_reasoning_item, openai_reasoning_item_from_anthropic_block,
    openai_reasoning_item_from_anthropic_output, replayable_reasoning_item,
};
use super::super::util::uuid_like;

pub(super) const REASONING_ITEMS_KEY: &str = "_synaroute_reasoning_items";

pub(super) fn append_reasoning_text(dst: &mut String, text: &str) {
    if text.is_empty() {
        return;
    }
    if !dst.is_empty() {
        dst.push('\n');
    }
    dst.push_str(text);
}

pub(super) fn reasoning_item_from_text(text: &str) -> Option<Value> {
    (!text.is_empty()).then(|| {
        json!({
            "id": format!("rs_{}", uuid_like()),
            "type": "reasoning",
            "summary": [{ "type": "summary_text", "text": text }]
        })
    })
}

pub(super) fn push_reasoning_item(items: &mut Vec<Value>, item: &Value) {
    if let Some(item) = replayable_reasoning_item(item) {
        items.push(item);
    }
}

pub(super) fn attach_reasoning(
    message: &mut Map<String, Value>,
    text: &str,
    items: Vec<Value>,
) {
    if !text.is_empty() {
        let existing = message
            .get("reasoning_content")
            .and_then(Value::as_str)
            .map(str::to_string);
        match existing {
            Some(existing) if !existing.is_empty() => {
                let mut joined = existing;
                append_reasoning_text(&mut joined, text);
                message.insert("reasoning_content".into(), json!(joined));
            }
            _ => {
                message.insert("reasoning_content".into(), json!(text));
            }
        }
    }
    if !items.is_empty() {
        let mut all = message
            .get(REASONING_ITEMS_KEY)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        all.extend(items);
        message.insert(REASONING_ITEMS_KEY.into(), Value::Array(all));
    }
}

pub(super) fn message_reasoning_text(message: &Value) -> String {
    message
        .get("reasoning_content")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

pub(super) fn message_reasoning_items(message: &Value) -> Vec<Value> {
    message
        .get(REASONING_ITEMS_KEY)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(replayable_reasoning_item)
        .collect()
}

pub(super) fn reasoning_from_anthropic_blocks(blocks: &[Value]) -> (String, Vec<Value>) {
    let mut text = String::new();
    let mut items = Vec::new();
    for block in blocks {
        match block.get("type").and_then(Value::as_str) {
            Some("thinking") => {
                let thinking = block.get("thinking").and_then(Value::as_str).unwrap_or("");
                append_reasoning_text(&mut text, thinking);
                if let Some(item) = openai_reasoning_item_from_anthropic_block(block) {
                    push_reasoning_item(&mut items, &item);
                } else if let Some(item) = openai_reasoning_item_from_anthropic_output(
                    &format!("rs_{}", uuid_like()),
                    block,
                ) {
                    push_reasoning_item(&mut items, &item);
                } else if let Some(item) = reasoning_item_from_text(thinking) {
                    push_reasoning_item(&mut items, &item);
                }
            }
            Some("redacted_thinking") => {
                if let Some(item) = openai_reasoning_item_from_anthropic_block(block) {
                    push_reasoning_item(&mut items, &item);
                } else if let Some(item) = openai_reasoning_item_from_anthropic_output(
                    &format!("rs_{}", uuid_like()),
                    block,
                ) {
                    push_reasoning_item(&mut items, &item);
                }
            }
            _ => {}
        }
    }
    (text, items)
}

pub(super) fn anthropic_blocks_from_chat_message(message: &Value) -> Vec<Value> {
    let items = message_reasoning_items(message);
    items
        .iter()
        .filter_map(anthropic_block_from_openai_reasoning_item)
        .collect()
}

pub(super) fn reasoning_items_for_responses(message: &Value) -> Vec<Value> {
    let items = message_reasoning_items(message);
    if !items.is_empty() {
        return items;
    }
    let text = message_reasoning_text(message);
    reasoning_item_from_text(&text).into_iter().collect()
}

pub(super) fn strip_internal_reasoning_fields(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.remove(REASONING_ITEMS_KEY);
            for child in map.values_mut() {
                strip_internal_reasoning_fields(child);
            }
        }
        Value::Array(items) => {
            for item in items {
                strip_internal_reasoning_fields(item);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chat_reasoning_content_never_becomes_unsigned_anthropic_thinking() {
        let message = json!({
            "role": "assistant",
            "content": "answer",
            "reasoning_content": "plain chat thought"
        });
        assert!(anthropic_blocks_from_chat_message(&message).is_empty());
    }

    #[test]
    fn signed_chat_reasoning_item_still_becomes_anthropic_thinking() {
        let item = json!({
            "id": "rs_1",
            "type": "reasoning",
            "summary": [{"type": "summary_text", "text": "signed thought"}],
            "encrypted_content": "opaque"
        });
        let message = json!({
            "role": "assistant",
            "content": "answer",
            REASONING_ITEMS_KEY: [item]
        });
        let blocks = anthropic_blocks_from_chat_message(&message);
        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0]["type"], "thinking");
        assert_eq!(blocks[0]["thinking"], "signed thought");
        assert!(blocks[0]["signature"].as_str().is_some_and(|s| !s.is_empty()));
    }
}
