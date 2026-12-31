use super::{sse_bounds, SseDirection, SseTranslator};
use serde_json::json;

fn frame(event: &str, data: serde_json::Value) -> String {
    format!("event: {event}\ndata: {data}\n\n")
}

fn push(tr: &mut SseTranslator, event: &str, data: serde_json::Value) -> String {
    tr.push(frame(event, data).as_bytes())
}

#[test]
fn anthropic_thinking_blocks_are_bounded_and_removed_on_stop() {
    let mut tr = SseTranslator::new(SseDirection::AnthropicToResponses);
    let mut out = String::new();
    for index in 0..sse_bounds::MAX_THINKING_BLOCKS {
        out.push_str(&push(
            &mut tr,
            "content_block_start",
            json!({
                "type": "content_block_start",
                "index": index,
                "content_block": {"type": "thinking", "thinking": ""}
            }),
        ));
    }
    assert_eq!(tr.thinking_blocks.len(), sse_bounds::MAX_THINKING_BLOCKS);

    let overflow = push(
        &mut tr,
        "content_block_start",
        json!({
            "type": "content_block_start",
            "index": sse_bounds::MAX_THINKING_BLOCKS,
            "content_block": {"type": "thinking", "thinking": ""}
        }),
    );
    assert!(overflow.contains("thinking 块状态超过"), "{overflow}");
    assert!(tr.failed());
    assert!(!tr
        .thinking_blocks
        .contains_key(&sse_bounds::MAX_THINKING_BLOCKS));
    assert!(out.is_empty() || out.contains("content_block_start"));

    let mut stopped = SseTranslator::new(SseDirection::AnthropicToChat);
    let _ = push(
        &mut stopped,
        "content_block_start",
        json!({
            "type": "content_block_start",
            "index": 0,
            "content_block": {"type": "thinking", "thinking": ""}
        }),
    );
    assert!(stopped.thinking_blocks.contains_key(&0));
    let _ = push(
        &mut stopped,
        "content_block_stop",
        json!({"type": "content_block_stop", "index": 0}),
    );
    assert!(!stopped.thinking_blocks.contains_key(&0));
}

#[test]
fn reasoning_id_sets_are_bounded_in_both_directions() {
    let mut streamed = SseTranslator::new(SseDirection::ResponsesToChat);
    let mut out = String::new();
    for index in 0..=sse_bounds::MAX_REASONING_IDS {
        out.push_str(&push(
            &mut streamed,
            "response.reasoning_summary_text.delta",
            json!({
                "type": "response.reasoning_summary_text.delta",
                "item_id": format!("rs_{index}"),
                "delta": "x"
            }),
        ));
    }
    assert!(out.contains("reasoning item 记录超过"), "{out}");
    assert_eq!(streamed.reasoning_streamed_ids.len(), sse_bounds::MAX_REASONING_IDS);
    assert!(streamed.failed());

    let mut handled = SseTranslator::new(SseDirection::ResponsesToChat);
    let mut out = String::new();
    for index in 0..=sse_bounds::MAX_REASONING_IDS {
        out.push_str(&push(
            &mut handled,
            "response.output_item.done",
            json!({
                "type": "response.output_item.done",
                "item": {"id": format!("rs_{index}"), "type": "reasoning", "summary": []}
            }),
        ));
    }
    assert!(out.contains("reasoning item 记录超过"), "{out}");
    assert_eq!(handled.responses_reasoning_handled.len(), sse_bounds::MAX_REASONING_IDS);
    assert!(handled.failed());
}

#[test]
fn completed_output_rescans_use_buffered_reasoning_text() {
    let block = json!({
        "type": "thinking",
        "thinking": "from completed output",
        "signature": "native-signature"
    });
    let encrypted =
        crate::upstream::reasoning_bridge::encode_anthropic_thinking_block(&block).unwrap();
    let item = json!({
        "id": "rs_completed",
        "type": "reasoning",
        "summary": [],
        "encrypted_content": encrypted
    });
    let mut tr = SseTranslator::new(SseDirection::ResponsesToAnthropic);
    let mut out = String::new();
    out.push_str(&push(
        &mut tr,
        "response.reasoning_summary_text.delta",
        json!({
            "type": "response.reasoning_summary_text.delta",
            "item_id": "rs_completed",
            "delta": "from completed output"
        }),
    ));
    out.push_str(&push(
        &mut tr,
        "response.completed",
        json!({
            "type": "response.completed",
            "response": {
                "status": "completed",
                "output": [item],
                "usage": {"input_tokens": 1, "output_tokens": 1}
            }
        }),
    ));
    out.push_str(&tr.finish());
    assert!(out.contains("from completed output"), "{out}");
    assert!(out.contains("native-signature"), "{out}");
    assert!(out.contains("message_stop"), "{out}");
}
