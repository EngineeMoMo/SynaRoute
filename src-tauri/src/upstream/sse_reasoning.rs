//! SSE 翻译器里的 reasoning / thinking 状态机。
//!
//! 六方向各有不同的 reasoning 载体：Responses 用 `reasoning` output item 与
//! `reasoning_summary_text.*` 事件；Anthropic 用 `thinking` / `redacted_thinking`
//! content block 与 `thinking_delta` / `signature_delta`；Chat 用 `reasoning_content`。
//! 这些状态共享输出游标与 Anthropic content block 游标，故集中放在这里，避免六条
//! 手写路径各自维护一份会漂移的计数器。

use serde_json::{json, Value};

use super::super::reasoning_bridge::{
    anthropic_block_from_openai_reasoning_item, openai_reasoning_item_from_anthropic_output,
    reasoning_summary_text,
};
use super::{sse, sse_data, SseDirection, SseTranslator};

#[derive(Clone)]
pub(super) struct ThinkingBlockState {
    pub(super) output_index: Option<u64>,
    pub(super) item_id: String,
    pub(super) accum: String,
    pub(super) source: Value,
    pub(super) part_added: bool,
    pub(super) closed: bool,
}

impl ThinkingBlockState {
    pub(super) fn new(source: &Value) -> Self {
        Self {
            output_index: None,
            item_id: String::new(),
            accum: String::new(),
            source: source.clone(),
            part_added: false,
            closed: false,
        }
    }
}

impl SseTranslator {
    pub(super) fn alloc_output_index(&mut self) -> u64 {
        let idx = self.next_output_index;
        self.next_output_index += 1;
        idx
    }

    fn next_reasoning_item_id(&mut self) -> String {
        self.reasoning_counter += 1;
        format!("rs_stream_{}", self.reasoning_counter)
    }

    fn reasoning_summary_item(item_id: &str, text: &str) -> Value {
        let summary = if text.is_empty() {
            Vec::new()
        } else {
            vec![json!({ "type": "summary_text", "text": text })]
        };
        json!({ "id": item_id, "type": "reasoning", "summary": summary })
    }

    pub(super) fn ensure_responses_message_started(&mut self, out: &mut String) -> u64 {
        if let Some(idx) = self.message_output_index {
            return idx;
        }
        let idx = self.alloc_output_index();
        self.message_output_index = Some(idx);
        out.push_str(&sse(
            "response.output_item.added",
            &json!({
                "type": "response.output_item.added",
                "output_index": idx,
                "item": {
                    "id": self.msg_id,
                    "type": "message",
                    "role": "assistant",
                    "status": "in_progress",
                    "content": []
                }
            }),
        ));
        idx
    }

    pub(super) fn emit_responses_message_done(&mut self, out: &mut String) {
        if self.message_done || !self.saw_text {
            return;
        }
        let idx = self.ensure_responses_message_started(out);
        self.message_done = true;
        out.push_str(&sse(
            "response.output_text.done",
            &json!({
                "type": "response.output_text.done",
                "item_id": self.msg_id,
                "output_index": idx,
                "content_index": 0,
                "text": self.text_accum
            }),
        ));
        let item = json!({
            "type": "message",
            "id": self.msg_id,
            "role": "assistant",
            "status": "completed",
            "content": [ { "type": "output_text", "text": self.text_accum, "annotations": [] } ]
        });
        out.push_str(&sse(
            "response.output_item.done",
            &json!({
                "type": "response.output_item.done",
                "output_index": idx,
                "item": item
            }),
        ));
        self.output_items.push((idx, item));
    }

    // ---- Chat → Responses：Chat delta.reasoning_content → reasoning item ----

    pub(super) fn push_chat_reasoning(&mut self, delta: &str, out: &mut String) {
        if delta.is_empty() {
            return;
        }
        let idx = match self.reasoning_output_index {
            Some(idx) => idx,
            None => {
                let idx = self.alloc_output_index();
                self.reasoning_output_index = Some(idx);
                self.reasoning_item_id = self.next_reasoning_item_id();
                self.reasoning_part_added = false;
                self.reasoning_visible = false;
                self.reasoning_accum.clear();
                out.push_str(&sse(
                    "response.output_item.added",
                    &json!({
                        "type": "response.output_item.added",
                        "output_index": idx,
                        "item": {
                            "id": self.reasoning_item_id,
                            "type": "reasoning",
                            "status": "in_progress",
                            "summary": []
                        }
                    }),
                ));
                idx
            }
        };
        if !self.reasoning_part_added {
            self.reasoning_part_added = true;
            out.push_str(&sse(
                "response.reasoning_summary_part.added",
                &json!({
                    "type": "response.reasoning_summary_part.added",
                    "item_id": self.reasoning_item_id,
                    "output_index": idx,
                    "summary_index": 0,
                    "part": { "type": "summary_text", "text": "" }
                }),
            ));
        }
        self.reasoning_visible = true;
        self.push_reasoning_accum(delta);
        out.push_str(&sse(
            "response.reasoning_summary_text.delta",
            &json!({
                "type": "response.reasoning_summary_text.delta",
                "item_id": self.reasoning_item_id,
                "output_index": idx,
                "summary_index": 0,
                "delta": delta
            }),
        ));
    }

    pub(super) fn close_chat_reasoning(&mut self, out: &mut String) {
        let Some(idx) = self.reasoning_output_index.take() else {
            return;
        };
        let item_id = self.reasoning_item_id.clone();
        if self.reasoning_part_added {
            out.push_str(&sse(
                "response.reasoning_summary_text.done",
                &json!({
                    "type": "response.reasoning_summary_text.done",
                    "item_id": item_id,
                    "output_index": idx,
                    "summary_index": 0,
                    "text": self.reasoning_accum
                }),
            ));
            out.push_str(&sse(
                "response.reasoning_summary_part.done",
                &json!({
                    "type": "response.reasoning_summary_part.done",
                    "item_id": item_id,
                    "output_index": idx,
                    "summary_index": 0,
                    "part": { "type": "summary_text", "text": self.reasoning_accum }
                }),
            ));
        }
        let item = Self::reasoning_summary_item(&item_id, &self.reasoning_accum);
        out.push_str(&sse(
            "response.output_item.done",
            &json!({
                "type": "response.output_item.done",
                "output_index": idx,
                "item": item
            }),
        ));
        self.output_items.push((idx, item));
        self.reasoning_part_added = false;
        self.reasoning_visible = false;
        self.reasoning_accum.clear();
    }

    // ---- Chat → Anthropic：Chat delta.reasoning_content → thinking block ----

    pub(super) fn push_chat_reasoning_to_anthropic(&mut self, delta: &str, out: &mut String) {
        if delta.is_empty() {
            return;
        }
        let idx = self.ensure_anthropic_thinking_block(out);
        out.push_str(&sse(
            "content_block_delta",
            &json!({
                "type": "content_block_delta",
                "index": idx,
                "delta": { "type": "thinking_delta", "thinking": delta }
            }),
        ));
    }

    // ---- Anthropic thinking blocks → Responses reasoning items ----

    pub(super) fn anthropic_thinking_start(&mut self, idx: usize, block: &Value, out: &mut String) {
        let ty = block.get("type").and_then(Value::as_str).unwrap_or("");
        let initial = block
            .get("thinking")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if !self.insert_thinking_block(idx, ThinkingBlockState::new(block)) {
            return;
        }
        if ty == "redacted_thinking" || !initial.is_empty() {
            self.ensure_anthropic_reasoning_item(idx, out);
        }
        if !initial.is_empty() {
            self.anthropic_thinking_delta(idx, &initial, out);
        }
    }

    pub(super) fn insert_thinking_source(&mut self, idx: usize, source: &Value) -> bool {
        self.insert_thinking_block(idx, ThinkingBlockState::new(source))
    }

    fn ensure_anthropic_reasoning_item(
        &mut self,
        idx: usize,
        out: &mut String,
    ) -> Option<(u64, String)> {
        if let Some(state) = self.thinking_blocks.get(&idx) {
            if let Some(output_index) = state.output_index {
                return Some((output_index, state.item_id.clone()));
            }
        }
        let output_index = self.alloc_output_index();
        let item_id = self.next_reasoning_item_id();
        let state = self.thinking_blocks.get_mut(&idx)?;
        state.output_index = Some(output_index);
        state.item_id = item_id.clone();
        out.push_str(&sse(
            "response.output_item.added",
            &json!({
                "type": "response.output_item.added",
                "output_index": output_index,
                "item": {
                    "id": item_id,
                    "type": "reasoning",
                    "status": "in_progress",
                    "summary": []
                }
            }),
        ));
        Some((output_index, item_id))
    }

    pub(super) fn anthropic_thinking_delta(&mut self, idx: usize, text: &str, out: &mut String) {
        if text.is_empty() {
            return;
        }
        let Some((output_index, item_id)) = self.ensure_anthropic_reasoning_item(idx, out) else {
            return;
        };
        let (was_part_added, bounded) = match self.thinking_blocks.get_mut(&idx) {
            Some(state) => {
                let was = state.part_added;
                state.part_added = true;
                let bounded = Self::push_thinking_accum(&mut state.accum, text);
                (was, bounded)
            }
            None => return,
        };
        if !bounded {
            self.note_limit(super::sse_bounds::LimitKind::Accum);
            return;
        }
        if !was_part_added {
            out.push_str(&sse(
                "response.reasoning_summary_part.added",
                &json!({
                    "type": "response.reasoning_summary_part.added",
                    "item_id": item_id,
                    "output_index": output_index,
                    "summary_index": 0,
                    "part": { "type": "summary_text", "text": "" }
                }),
            ));
        }
        out.push_str(&sse(
            "response.reasoning_summary_text.delta",
            &json!({
                "type": "response.reasoning_summary_text.delta",
                "item_id": item_id,
                "output_index": output_index,
                "summary_index": 0,
                "delta": text
            }),
        ));
    }

    pub(super) fn record_thinking_signature(&mut self, idx: usize, signature: &str) {
        if signature.is_empty() {
            return;
        }
        let mut bounded = true;
        if let Some(state) = self.thinking_blocks.get_mut(&idx) {
            let existing = state
                .source
                .get("signature")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let mut next = existing;
            bounded = Self::push_thinking_accum(&mut next, signature);
            if bounded {
                state.source["signature"] = json!(next);
            }
        }
        if !bounded {
            self.note_limit(super::sse_bounds::LimitKind::Accum);
        }
    }

    pub(super) fn anthropic_thinking_signature(
        &mut self,
        idx: usize,
        signature: &str,
        out: &mut String,
    ) {
        if signature.is_empty() || !self.thinking_blocks.contains_key(&idx) {
            return;
        }
        self.record_thinking_signature(idx, signature);
        self.ensure_anthropic_reasoning_item(idx, out);
    }

    pub(super) fn anthropic_thinking_stop(&mut self, idx: usize, out: &mut String) {
        let Some(mut state) = self.thinking_blocks.remove(&idx) else {
            return;
        };
        if state.closed {
            return;
        }
        state.closed = true;
        let Some(output_index) = state.output_index else {
            return;
        };
        if state.source.get("type").and_then(Value::as_str) == Some("thinking") {
            state.source["thinking"] = json!(state.accum);
        }
        let item_id = state.item_id.clone();
        if state.part_added {
            out.push_str(&sse(
                "response.reasoning_summary_text.done",
                &json!({
                    "type": "response.reasoning_summary_text.done",
                    "item_id": item_id,
                    "output_index": output_index,
                    "summary_index": 0,
                    "text": state.accum
                }),
            ));
            out.push_str(&sse(
                "response.reasoning_summary_part.done",
                &json!({
                    "type": "response.reasoning_summary_part.done",
                    "item_id": item_id,
                    "output_index": output_index,
                    "summary_index": 0,
                    "part": { "type": "summary_text", "text": state.accum }
                }),
            ));
        }
        let item = openai_reasoning_item_from_anthropic_output(&item_id, &state.source).or_else(
            || {
                (!state.accum.is_empty())
                    .then(|| Self::reasoning_summary_item(&item_id, &state.accum))
            },
        );
        if let Some(item) = item {
            out.push_str(&sse(
                "response.output_item.done",
                &json!({
                    "type": "response.output_item.done",
                    "output_index": output_index,
                    "item": item
                }),
            ));
            self.output_items.push((output_index, item));
        }
    }

    // ---- Anthropic thinking → Chat reasoning_content ----

    pub(super) fn anthropic_thinking_to_chat(&mut self, idx: usize, text: &str, out: &mut String) {
        if text.is_empty() {
            return;
        }
        let Some(state) = self.thinking_blocks.get_mut(&idx) else {
            return;
        };
        let bounded = Self::push_thinking_accum(&mut state.accum, text);
        if !bounded {
            self.note_limit(super::sse_bounds::LimitKind::Accum);
            return;
        }
        out.push_str(&sse_data(&json!({
            "object": "chat.completion.chunk",
            "choices": [ { "index": 0, "finish_reason": Value::Null, "delta": { "reasoning_content": text } } ]
        })));
    }

    // ---- Responses → Anthropic thinking blocks ----

    pub(super) fn ensure_anthropic_thinking_block(&mut self, out: &mut String) -> usize {
        if let Some(idx) = self.anthropic_thinking_open {
            return idx;
        }
        out.push_str(&self.ensure_anthropic_started());
        out.push_str(&self.close_anthropic_text_block());
        let idx = self.anthropic_next_block;
        self.anthropic_next_block += 1;
        self.anthropic_thinking_open = Some(idx);
        self.anthropic_thinking_visible = false;
        out.push_str(&sse(
            "content_block_start",
            &json!({
                "type": "content_block_start",
                "index": idx,
                "content_block": { "type": "thinking", "thinking": "" }
            }),
        ));
        idx
    }

    pub(super) fn close_anthropic_thinking_block(&mut self, signature: Option<&str>) -> String {
        let Some(idx) = self.anthropic_thinking_open.take() else {
            return String::new();
        };
        let mut out = String::new();
        if let Some(signature) = signature.filter(|value| !value.is_empty()) {
            out.push_str(&sse(
                "content_block_delta",
                &json!({
                    "type": "content_block_delta",
                    "index": idx,
                    "delta": { "type": "signature_delta", "signature": signature }
                }),
            ));
        }
        out.push_str(&sse(
            "content_block_stop",
            &json!({ "type": "content_block_stop", "index": idx }),
        ));
        self.anthropic_thinking_visible = false;
        self.anthropic_thinking_item_id.clear();
        out
    }

    pub(super) fn responses_reasoning_delta(&mut self, ev: &Value, out: &mut String) {
        let delta = ev.get("delta").and_then(Value::as_str).unwrap_or("");
        if delta.is_empty() {
            return;
        }
        let item_id = ev
            .get("item_id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        match self.dir {
            SseDirection::ResponsesToChat => {
                self.register_reasoning_id(&item_id);
                out.push_str(&sse_data(&json!({
                    "object": "chat.completion.chunk",
                    "choices": [ { "index": 0, "finish_reason": Value::Null, "delta": { "reasoning_content": delta } } ]
                })));
            }
            SseDirection::ResponsesToAnthropic => {
                if let Some(kind) = self.pending_responses_reasoning.push(&item_id, delta) {
                    self.note_limit(kind);
                }
            }
            _ => {}
        }
    }

    pub(super) fn responses_reasoning_item_done(
        &mut self,
        item: &Value,
        item_id: &str,
        out: &mut String,
    ) {
        let item_id = item_id.trim();
        match self.dir {
            SseDirection::ResponsesToChat => {
                if !item_id.is_empty()
                    && self.responses_reasoning_handled.contains(item_id)
                {
                    return;
                }
                let text = reasoning_summary_text(item);
                let already_streamed =
                    !item_id.is_empty() && self.reasoning_streamed_ids.contains(item_id);
                if !text.is_empty() && !already_streamed {
                    out.push_str(&sse_data(&json!({
                        "object": "chat.completion.chunk",
                        "choices": [ { "index": 0, "finish_reason": Value::Null, "delta": { "reasoning_content": text } } ]
                    })));
                }
                self.register_handled_reasoning_id(item_id);
            }
            SseDirection::ResponsesToAnthropic => {
                if !item_id.is_empty()
                    && self.responses_reasoning_handled.contains(item_id)
                {
                    return;
                }
                let pending = self.pending_responses_reasoning.take(item_id);
                let block = anthropic_block_from_openai_reasoning_item(item);
                if block
                    .as_ref()
                    .and_then(|b| b.get("type"))
                    .and_then(Value::as_str)
                    == Some("redacted_thinking")
                {
                    out.push_str(&self.close_anthropic_thinking_block(None));
                    out.push_str(&self.ensure_anthropic_started());
                    out.push_str(&self.close_anthropic_text_block());
                    let idx = self.anthropic_next_block;
                    self.anthropic_next_block += 1;
                    out.push_str(&sse(
                        "content_block_start",
                        &json!({
                            "type": "content_block_start",
                            "index": idx,
                            "content_block": block
                        }),
                    ));
                    out.push_str(&sse(
                        "content_block_stop",
                        &json!({ "type": "content_block_stop", "index": idx }),
                    ));
                    self.register_handled_reasoning_id(item_id);
                    return;
                }
                let signature = block
                    .as_ref()
                    .and_then(|b| b.get("signature"))
                    .and_then(Value::as_str)
                    .filter(|value| !value.is_empty())
                    .map(str::to_string);
                let mut text = reasoning_summary_text(item);
                if text.is_empty() {
                    text = block
                        .as_ref()
                        .and_then(|b| b.get("thinking"))
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                }
                if text.is_empty() {
                    text = pending;
                }
                if self.anthropic_thinking_open.is_some() {
                    out.push_str(&self.close_anthropic_thinking_block(None));
                }
                // 无 encrypted_content 的 Responses reasoning 不可重放，不能伪装成 Anthropic thinking。
                if signature.is_none() {
                    self.register_handled_reasoning_id(item_id);
                    return;
                }
                let idx = self.ensure_anthropic_thinking_block(out);
                if !text.is_empty() {
                    self.push_reasoning_accum(&text);
                    out.push_str(&sse(
                        "content_block_delta",
                        &json!({
                            "type": "content_block_delta",
                            "index": idx,
                            "delta": { "type": "thinking_delta", "thinking": text }
                        }),
                    ));
                }
                out.push_str(&self.close_anthropic_thinking_block(signature.as_deref()));
                self.register_handled_reasoning_id(item_id);
            }
            _ => {}
        }
    }

}
