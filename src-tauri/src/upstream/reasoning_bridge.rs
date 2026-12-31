//! OpenAI Responses `reasoning` item ↔ Anthropic `thinking` block transport.
//!
//! Stateless tool loops replay prior reasoning on the next turn. Anthropic has
//! no field for a Responses reasoning item, so the item is carried in a
//! versioned thinking signature; Anthropic signed thinking blocks are likewise
//! carried in `encrypted_content` when crossing to Responses.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde_json::{json, Value};

pub(crate) const OPENAI_REASONING_ITEM_PREFIX: &str = "ccswitch-openai-reasoning-v1:";
pub(crate) const ANTHROPIC_THINKING_ENCRYPTED_PREFIX: &str = "ccswitch-anthropic-thinking-v1:";

/// Fields accepted when replaying an OpenAI reasoning item. `content` is
/// retained only when it carries real plaintext; gateways that emit an opaque
/// `encrypted_content` placeholder alongside `content` need the plaintext to
/// survive replay.
const REPLAYABLE_REASONING_FIELDS: &[&str] =
    &["type", "id", "summary", "encrypted_content", "content"];

fn non_empty_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key).and_then(Value::as_str).filter(|text| !text.is_empty())
}

fn sanitize_reasoning_item(item: &Value) -> Value {
    let has_encrypted = non_empty_str(item, "encrypted_content").is_some();
    let has_plaintext = item
        .get("content")
        .and_then(Value::as_array)
        .is_some_and(|parts| !parts.is_empty());
    let mut sanitized = serde_json::Map::new();
    for field in REPLAYABLE_REASONING_FIELDS {
        if *field == "content" && has_encrypted && !has_plaintext {
            continue;
        }
        if let Some(value) = item.get(*field) {
            sanitized.insert((*field).to_string(), value.clone());
        }
    }
    Value::Object(sanitized)
}

pub(crate) fn replayable_reasoning_item(item: &Value) -> Option<Value> {
    (item.get("type").and_then(Value::as_str) == Some("reasoning"))
        .then(|| sanitize_reasoning_item(item))
}

fn text_parts_text(parts: Option<&Value>) -> String {
    parts
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|part| {
            matches!(
                part.get("type").and_then(Value::as_str),
                Some("summary_text" | "reasoning_text" | "text")
            )
            .then(|| part.get("text").and_then(Value::as_str))
            .flatten()
        })
        .collect::<Vec<_>>()
        .join("")
}

pub(crate) fn reasoning_summary_text(item: &Value) -> String {
    let mut text = text_parts_text(item.get("summary"));
    if text.is_empty() {
        text = text_parts_text(item.get("content"));
    }
    text
}

pub(crate) fn encode_openai_reasoning_item(item: &Value) -> Option<String> {
    if item.get("type").and_then(Value::as_str) != Some("reasoning") {
        return None;
    }
    let bytes = serde_json::to_vec(&sanitize_reasoning_item(item)).ok()?;
    Some(format!(
        "{OPENAI_REASONING_ITEM_PREFIX}{}",
        URL_SAFE_NO_PAD.encode(bytes)
    ))
}

pub(crate) fn decode_openai_reasoning_item(encoded: &str) -> Option<Value> {
    let payload = encoded.strip_prefix(OPENAI_REASONING_ITEM_PREFIX)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload).ok()?;
    let item: Value = serde_json::from_slice(&bytes).ok()?;
    (item.get("type").and_then(Value::as_str) == Some("reasoning"))
        .then(|| sanitize_reasoning_item(&item))
}

pub(crate) fn encode_anthropic_thinking_block(block: &Value) -> Option<String> {
    match block.get("type").and_then(Value::as_str) {
        Some("thinking") if non_empty_str(block, "signature").is_some() => {}
        Some("redacted_thinking") if non_empty_str(block, "data").is_some() => {}
        _ => return None,
    }
    let bytes = serde_json::to_vec(block).ok()?;
    Some(format!(
        "{ANTHROPIC_THINKING_ENCRYPTED_PREFIX}{}",
        URL_SAFE_NO_PAD.encode(bytes)
    ))
}

pub(crate) fn decode_anthropic_thinking_block(encoded: &str) -> Option<Value> {
    let payload = encoded.strip_prefix(ANTHROPIC_THINKING_ENCRYPTED_PREFIX)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload).ok()?;
    let block: Value = serde_json::from_slice(&bytes).ok()?;
    encode_anthropic_thinking_block(&block).map(|_| block)
}

/// Convert a Responses reasoning item to an Anthropic thinking block.
pub(crate) fn anthropic_block_from_openai_reasoning_item(item: &Value) -> Option<Value> {
    if item.get("type").and_then(Value::as_str) != Some("reasoning") {
        return None;
    }
    if let Some(block) = non_empty_str(item, "encrypted_content")
        .and_then(decode_anthropic_thinking_block)
    {
        return Some(block);
    }
    let text = reasoning_summary_text(item);
    if non_empty_str(item, "encrypted_content").is_some() {
        let envelope = encode_openai_reasoning_item(item)?;
        return Some(json!({
            "type": "thinking",
            "thinking": text,
            "signature": envelope
        }));
    }
    None
}

/// Restore a Responses reasoning item previously carried in an Anthropic
/// thinking signature/redacted-thinking payload.
pub(crate) fn openai_reasoning_item_from_anthropic_block(block: &Value) -> Option<Value> {
    match block.get("type").and_then(Value::as_str) {
        Some("thinking") => non_empty_str(block, "signature")
            .and_then(decode_openai_reasoning_item),
        Some("redacted_thinking") => non_empty_str(block, "data")
            .and_then(decode_openai_reasoning_item),
        _ => None,
    }
}

/// Convert an Anthropic output thinking block into a Responses reasoning item,
/// preserving its native signature/data in an Anthropic envelope.
pub(crate) fn openai_reasoning_item_from_anthropic_output(
    item_id: &str,
    block: &Value,
) -> Option<Value> {
    let encrypted_content = encode_anthropic_thinking_block(block)?;
    let summary = non_empty_str(block, "thinking")
        .map(|text| vec![json!({ "type": "summary_text", "text": text })])
        .unwrap_or_default();
    let mut item = json!({
        "id": item_id,
        "type": "reasoning",
        "summary": summary,
        "encrypted_content": encrypted_content
    });
    if let Some(text) = non_empty_str(block, "thinking") {
        item["content"] = json!([{ "type": "reasoning_text", "text": text }]);
    }
    Some(item)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openai_reasoning_item_round_trips_through_thinking_signature() {
        let item = json!({
            "id": "rs_1",
            "type": "reasoning",
            "summary": [{"type": "summary_text", "text": "Need a tool."}],
            "encrypted_content": "opaque"
        });
        let block = anthropic_block_from_openai_reasoning_item(&item).unwrap();
        assert_eq!(block["type"], "thinking");
        assert_eq!(block["thinking"], "Need a tool.");
        assert_eq!(openai_reasoning_item_from_anthropic_block(&block), Some(item));
    }

    #[test]
    fn encrypted_item_without_summary_uses_empty_thinking() {
        let item = json!({
            "id": "rs_2",
            "type": "reasoning",
            "summary": [],
            "encrypted_content": "opaque"
        });
        let block = anthropic_block_from_openai_reasoning_item(&item).unwrap();
        assert_eq!(block["thinking"], "");
        assert_eq!(openai_reasoning_item_from_anthropic_block(&block), Some(item.clone()));
        assert_eq!(
            openai_reasoning_item_from_anthropic_block(&json!({
                "type": "redacted_thinking",
                "data": block["signature"]
            })),
            Some(item)
        );
    }

    #[test]
    fn replay_drops_backend_only_fields_and_empty_content() {
        let item = json!({
            "id": "rs_3",
            "type": "reasoning",
            "summary": [{"type": "summary_text", "text": "Need a tool."}],
            "encrypted_content": "opaque",
            "status": "completed",
            "content": []
        });
        let block = anthropic_block_from_openai_reasoning_item(&item).unwrap();
        let restored = openai_reasoning_item_from_anthropic_block(&block).unwrap();
        assert_eq!(restored, json!({
            "id": "rs_3",
            "type": "reasoning",
            "summary": [{"type": "summary_text", "text": "Need a tool."}],
            "encrypted_content": "opaque"
        }));
        assert!(restored.get("status").is_none());
        assert!(restored.get("content").is_none());
    }

    #[test]
    fn both_fields_item_preserves_plaintext_content() {
        let item = json!({
            "id": "rs_volc",
            "type": "reasoning",
            "summary": [],
            "encrypted_content": "uuid-placeholder",
            "content": [{"type": "reasoning_text", "text": "volcano plaintext"}]
        });
        let block = anthropic_block_from_openai_reasoning_item(&item).unwrap();
        assert_eq!(block["thinking"], "volcano plaintext");
        assert_eq!(openai_reasoning_item_from_anthropic_block(&block), Some(item));
    }

    #[test]
    fn decode_strips_fields_from_legacy_envelopes() {
        let legacy = json!({
            "id": "rs_4",
            "type": "reasoning",
            "summary": [],
            "encrypted_content": "opaque",
            "status": "completed",
            "content": [{"type": "reasoning_text", "text": "legacy"}]
        });
        let encoded = format!(
            "{OPENAI_REASONING_ITEM_PREFIX}{}",
            URL_SAFE_NO_PAD.encode(serde_json::to_vec(&legacy).unwrap())
        );
        let expected = json!({
            "id": "rs_4",
            "type": "reasoning",
            "summary": [],
            "encrypted_content": "opaque",
            "content": [{"type": "reasoning_text", "text": "legacy"}]
        });
        assert_eq!(decode_openai_reasoning_item(&encoded), Some(expected.clone()));
        assert_eq!(
            openai_reasoning_item_from_anthropic_block(&json!({
                "type": "redacted_thinking", "data": encoded
            })),
            Some(expected)
        );
    }

    #[test]
    fn anthropic_thinking_block_round_trips_through_encrypted_content() {
        let block = json!({
            "type": "thinking",
            "thinking": "step by step",
            "signature": "anthropic-signature"
        });
        let item = openai_reasoning_item_from_anthropic_output("rs_9", &block).unwrap();
        assert_eq!(item["summary"][0]["text"], "step by step");
        assert_eq!(anthropic_block_from_openai_reasoning_item(&item), Some(block));
        let redacted = json!({"type": "redacted_thinking", "data": "opaque"});
        let item = openai_reasoning_item_from_anthropic_output("rs_10", &redacted).unwrap();
        assert_eq!(anthropic_block_from_openai_reasoning_item(&item), Some(redacted));
    }

    #[test]
    fn unsigned_reasoning_item_has_no_anthropic_block() {
        let item = json!({
            "id": "rs_unsigned",
            "type": "reasoning",
            "summary": [{"type": "summary_text", "text": "cannot be replayed"}]
        });
        assert_eq!(anthropic_block_from_openai_reasoning_item(&item), None);
    }
}
