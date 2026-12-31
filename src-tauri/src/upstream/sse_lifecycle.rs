use super::{
    join_namespaced_tool_name, rewrite_to_tool_search_call, sse, sse_data,
    split_namespaced_tool_name, unpack_custom_tool_input, uuid_like, SseDirection, SseTranslator,
};
use crate::model::Protocol;
use serde_json::{json, Value};

impl SseTranslator {
    pub(crate) fn failed(&self) -> bool {
        self.status.failed || self.decoder.failed || self.limit_hit.is_some()
    }

    pub(super) fn upstream_protocol(&self) -> Protocol {
        match self.dir {
            SseDirection::ChatToResponses | SseDirection::ChatToAnthropic => Protocol::OpenaiChat,
            SseDirection::AnthropicToChat | SseDirection::AnthropicToResponses => Protocol::Anthropic,
            SseDirection::ResponsesToChat | SseDirection::ResponsesToAnthropic => Protocol::OpenaiResponses,
        }
    }

    pub(super) fn collect_chat_tools(&mut self, delta: Option<&Value>) {
        let Some(calls) = delta.and_then(|value| value["tool_calls"].as_array()) else { return };
        for call in calls {
            let Some(slot) = super::super::tool_slot(call.get("index")) else { continue };
            if slot >= self.tool_calls.len() {
                self.tool_calls.resize_with(slot + 1, Default::default);
            }
            if let Some(id) = call["id"].as_str().filter(|value| !value.is_empty()) {
                self.tool_calls[slot].0 = id.to_owned();
            }
            let function = &call["function"];
            if let Some(fragment) = function["name"].as_str().filter(|value| !value.is_empty()) {
                self.push_tool_name(slot, fragment);
            }
            if let Some(args) = function["arguments"].as_str() {
                self.push_tool_args(slot, args);
            }
        }
    }

    pub(super) fn extend_pending_chat_args(&mut self, event: &Value) {
        if self.pending_chat_args.is_empty() { return; }
        if event["choices"][0]["finish_reason"] == "length" {
            self.record_chat_finish(event);
            return;
        }
        let Some(calls) = event["choices"][0]["delta"]["tool_calls"].as_array() else { return };
        for call in calls {
            let Some(slot) = super::super::tool_slot(call.get("index")) else { continue };
            if self.pending_chat_args.contains(&slot) {
                self.extend_chat_slot(slot, call);
            }
        }
    }

    pub(super) fn record_chat_finish(&mut self, event: &Value) {
        if event["choices"][0]["finish_reason"] == "length" {
            self.upstream_truncated = true;
            self.tool_calls.clear();
            self.pending_chat_args.clear();
            return;
        }
        for (slot, (id, name, args)) in self.tool_calls.iter().enumerate() {
            if id.is_empty() && name.is_empty() && args.is_empty() { continue; }
            let raw_custom = self.dir == SseDirection::ChatToResponses
                && if let Some(meta) = &self.meta {
                    meta.is_custom_response_name(name)
                } else {
                    !self.custom_tools.is_empty()
                        && self.custom_tools.contains(&split_namespaced_tool_name(name, &self.tool_namespaces).1)
                }
                && !args.trim_start().starts_with(['{', '[']);
            if name.is_empty() || (!raw_custom && !args.trim().is_empty() && !valid_arguments(args)) {
                self.pending_chat_args.insert(slot);
            }
        }
    }

    pub(super) fn extend_chat_slot(&mut self, slot: usize, call: &Value) {
        let id = self.tool_calls[slot].0.clone();
        if call["id"].as_str().is_some_and(|value| !value.is_empty() && value != id) {
            return;
        }
        let function = &call["function"];
        if let Some(fragment) = function["name"].as_str().filter(|value| !value.is_empty()) {
            self.push_tool_name(slot, fragment);
        }
        if self.tool_calls[slot].1.is_empty() {
            return;
        }
        let Some(args) = function["arguments"].as_str().filter(|value| !value.is_empty()) else { return };
        self.push_tool_args(slot, args);
        let combined = self.tool_calls[slot].2.trim_start();
        let closed = match combined.as_bytes().first() {
            Some(b'{') => args.trim_end().ends_with('}'),
            Some(b'[') => args.trim_end().ends_with(']'),
            _ => true,
        };
        if closed && valid_arguments(combined) {
            self.pending_chat_args.remove(&slot);
        }
    }

    pub(super) fn incomplete_chat_error(&mut self) -> String {
        self.ending.clear();
        self.translate_upstream_error(&json!({"type":"error","message":"Incomplete or invalid upstream tool arguments"})).unwrap_or_default()
    }

    fn tool_identity(&self, name: &str) -> (Option<String>, String, bool, bool) {
        if let Some(meta) = &self.meta {
            if let Some(identity) = meta.response_identity(name) {
                return identity;
            }
            let (namespace, real_name) = split_namespaced_tool_name(name, meta.namespaces());
            // 未解析或裸名有歧义时保持普通 function_call，不猜 custom / search。
            return (namespace, real_name, false, false);
        }
        let (namespace, real_name) = split_namespaced_tool_name(name, &self.tool_namespaces);
        (
            namespace,
            real_name.clone(),
            self.custom_tools.contains(&real_name),
            self.search_tools.contains(&real_name),
        )
    }

    pub(super) fn emit_responses_completed(&mut self, usage: Option<&Value>) -> String {
        let mut out = String::new();
        if !self.started {
            return out;
        }
        self.started = false;
        match self.dir {
            SseDirection::ChatToResponses => self.close_chat_reasoning(&mut out),
            SseDirection::AnthropicToResponses => {
                let pending: Vec<usize> = self.thinking_blocks.keys().copied().collect();
                for idx in pending {
                    self.anthropic_thinking_stop(idx, &mut out);
                }
            }
            _ => {}
        }
        if self.saw_text && !self.message_done {
            self.emit_responses_message_done(&mut out);
        }
        let tool_count = self.tool_calls.len();
        for i in 0..tool_count {
            if self.tool_calls[i].1.is_empty() {
                continue;
            }
            let id = self.tool_calls[i].0.clone();
            let name = self.tool_calls[i].1.clone();
            let args = std::mem::take(&mut self.tool_calls[i].2);
            let output_index = self.alloc_output_index();
            let call_id = if id.is_empty() { format!("call_{}", uuid_like()) } else { id };
            let arguments = if args.trim().is_empty() { "{}" } else { args.as_str() };
            let (ns, real_name, is_custom, is_search) = self.tool_identity(&name);
            let item_type = if is_custom { "custom_tool_call" } else { "function_call" };
            let fc_id = format!(
                "{}_{}",
                if is_custom { "ctc" } else { "fc" },
                uuid_like()
            );
            let mut item_map = serde_json::Map::new();
            item_map.insert("type".into(), json!(item_type));
            item_map.insert("id".into(), json!(fc_id));
            item_map.insert("call_id".into(), json!(call_id));
            item_map.insert("name".into(), json!(real_name));
            if let Some(ns) = ns {
                item_map.insert("namespace".into(), json!(ns));
            }
            if is_custom {
                item_map.insert("input".into(), json!(unpack_custom_tool_input(arguments)));
            } else {
                item_map.insert("arguments".into(), json!(arguments));
            }
            item_map.insert("status".into(), json!("completed"));
            if is_search {
                rewrite_to_tool_search_call(&mut item_map);
            }
            let item = Value::Object(item_map);
            out.push_str(&sse("response.output_item.added", &json!({
                "type": "response.output_item.added",
                "output_index": output_index,
                "item": item.clone()
            })));
            out.push_str(&sse("response.output_item.done", &json!({
                "type": "response.output_item.done",
                "output_index": output_index,
                "item": item.clone()
            })));
            self.output_items.push((output_index, item));
        }
        self.output_items.sort_by_key(|(index, _)| *index);
        let output: Vec<Value> = self.output_items.iter().map(|(_, item)| item.clone()).collect();
        let (it, ot) = match usage {
            Some(u) => (
                u.get("prompt_tokens").and_then(|t| t.as_u64()).unwrap_or(self.input_tokens),
                u.get("completion_tokens").and_then(|t| t.as_u64()).unwrap_or(self.output_tokens),
            ),
            None => (self.input_tokens, self.output_tokens),
        };
        let completed = json!({
            "type": "response.completed",
            "response": {
                "id": self.resp_id, "object": "response",
                "status": if self.upstream_truncated { "incomplete" } else { "completed" },
                "model": self.model,
                "output": output,
                "usage": { "input_tokens": it, "output_tokens": ot, "total_tokens": it + ot }
            }
        });
        out.push_str(&sse("response.completed", &completed));
        out
    }

    pub(super) fn chat_tool_call_chunk_from_item(&mut self, item: &Value) -> String {
        let ity = item.get("type").and_then(|t| t.as_str()).unwrap_or("");
        if !matches!(ity, "function_call" | "custom_tool_call" | "tool_search_call") {
            return String::new();
        }
        let name = join_namespaced_tool_name(item);
        if name.is_empty() {
            return String::new();
        }
        let raw_arguments = if ity == "custom_tool_call" {
            let input = item.get("input").and_then(|i| i.as_str()).unwrap_or("");
            json!({ "input": input }).to_string()
        } else {
            match item.get("arguments") {
                Some(Value::String(s)) => s.clone(),
                Some(v) => v.to_string(),
                None => String::new(),
            }
        };
        let arguments = if raw_arguments.trim().is_empty() { "{}".to_string() } else { raw_arguments };
        let arguments = match self.accept_complete_tool_args(&arguments) {
            Ok(value) => value,
            Err(event) => return event,
        };
        let call_id = item
            .get("call_id")
            .or_else(|| item.get("id"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let dedup_key = super::sse_bounds::tool_dedup_key(&call_id, &name, &arguments);
        if !self.register_tool_seen(dedup_key) {
            return String::new();
        }
        let Some(slot) = self.reserve_tool_slot() else { return String::new() };
        let id = if call_id.is_empty() {
            format!("call_{}", uuid_like())
        } else {
            call_id
        };
        self.tool_calls.push((id.clone(), name.clone(), arguments.clone()));
        sse_data(&json!({
            "object": "chat.completion.chunk",
            "choices": [ { "index": 0, "finish_reason": Value::Null, "delta": {
                "tool_calls": [ {
                    "index": slot,
                    "id": id,
                    "type": "function",
                    "function": { "name": name, "arguments": arguments }
                } ]
            } } ]
        }))
    }

    pub(super) fn ensure_anthropic_started(&mut self) -> String {
        if self.started {
            return String::new();
        }
        self.started = true;
        sse("message_start", &json!({
            "type": "message_start",
            "message": { "id": self.resp_id, "type": "message", "role": "assistant", "content": [],
                "model": self.model, "usage": { "input_tokens": 0, "output_tokens": 0 } }
        }))
    }

    pub(super) fn ensure_anthropic_text_block(&mut self, out: &mut String) -> usize {
        if let Some(idx) = self.anthropic_text_open {
            return idx;
        }
        let idx = self.anthropic_next_block;
        self.anthropic_next_block += 1;
        self.anthropic_text_open = Some(idx);
        out.push_str(&sse("content_block_start", &json!({
            "type": "content_block_start", "index": idx,
            "content_block": { "type": "text", "text": "" }
        })));
        idx
    }

    pub(super) fn close_anthropic_text_block(&mut self) -> String {
        match self.anthropic_text_open.take() {
            Some(idx) => sse(
                "content_block_stop",
                &json!({ "type": "content_block_stop", "index": idx }),
            ),
            None => String::new(),
        }
    }

    pub(super) fn emit_anthropic_stop(&mut self) -> String {
        if !self.started {
            return String::new();
        }
        let mut out = self.close_anthropic_thinking_block(None);
        out.push_str(&self.flush_anthropic_tool_calls());
        out.push_str(&self.close_anthropic_text_block());
        self.started = false;
        let stop_reason = if self.upstream_truncated {
            "max_tokens"
        } else if self.anthropic_tool_seen.is_empty() {
            "end_turn"
        } else {
            "tool_use"
        };
        out.push_str(&sse("message_delta", &json!({
            "type": "message_delta",
            "delta": { "stop_reason": stop_reason },
            "usage": { "output_tokens": self.output_tokens }
        })));
        out.push_str(&sse("message_stop", &json!({ "type": "message_stop" })));
        out
    }

    pub(super) fn emit_anthropic_tool_block(&mut self, item: &Value) -> String {
        let ity = item.get("type").and_then(|t| t.as_str()).unwrap_or("");
        if !matches!(ity, "function_call" | "custom_tool_call" | "tool_search_call") {
            return String::new();
        }
        let name = join_namespaced_tool_name(item);
        let raw_args = if ity == "custom_tool_call" {
            let input = item.get("input").and_then(|i| i.as_str()).unwrap_or("");
            json!({ "input": input }).to_string()
        } else {
            match item.get("arguments") {
                Some(Value::String(s)) => s.clone(),
                Some(v) => v.to_string(),
                None => String::new(),
            }
        };
        let raw_args = if raw_args.trim().is_empty() { "{}".to_string() } else { raw_args };
        let raw_args = match self.accept_complete_tool_args(&raw_args) {
            Ok(value) => value,
            Err(event) => return event,
        };
        let call_id = item
            .get("call_id")
            .or_else(|| item.get("id"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let dedup_key = super::sse_bounds::tool_dedup_key(&call_id, &name, &raw_args);
        if !self.register_tool_seen(dedup_key) {
            return String::new();
        }
        let tool_id = if call_id.is_empty() {
            format!("toolu_{}", uuid_like())
        } else {
            call_id
        };
        let mut out = self.ensure_anthropic_started();
        out.push_str(&self.close_anthropic_thinking_block(None));
        out.push_str(&self.close_anthropic_text_block());
        let idx = self.anthropic_next_block;
        self.anthropic_next_block += 1;
        out.push_str(&sse("content_block_start", &json!({
            "type": "content_block_start", "index": idx,
            "content_block": { "type": "tool_use", "id": tool_id, "name": name, "input": {} }
        })));
        let args = raw_args.as_str();
        out.push_str(&sse("content_block_delta", &json!({
            "type": "content_block_delta", "index": idx,
            "delta": { "type": "input_json_delta", "partial_json": args }
        })));
        out.push_str(&sse(
            "content_block_stop",
            &json!({ "type": "content_block_stop", "index": idx }),
        ));
        out
    }

    pub fn finish(&mut self) -> String {
        if self.finished { return String::new(); }
        self.finished = true;
        self.pending_responses_reasoning.clear();
        if self.failed() { self.ending.clear(); return String::new(); }
        if !self.pending_chat_args.is_empty() { return self.incomplete_chat_error(); }
        if !self.status.terminal || self.decoder.pending() {
            self.status.failed = true;
            self.ending.clear();
            return self.translate_upstream_error(&json!({"type":"error","message":"Upstream stream ended without a valid completion event"})).unwrap_or_default();
        }
        if self.upstream_protocol() == Protocol::OpenaiChat {
            self.tool_calls.retain(|(_, name, _)| !name.is_empty());
        }
        let mut out = std::mem::take(&mut self.ending);
        out.push_str(&match self.dir {
            SseDirection::ChatToResponses | SseDirection::AnthropicToResponses => self.emit_responses_completed(None),
            SseDirection::ChatToAnthropic | SseDirection::ResponsesToAnthropic => self.emit_anthropic_stop(),
            SseDirection::ResponsesToChat | SseDirection::AnthropicToChat => "data: [DONE]\n\n".to_string(),
        });
        out
    }
}

fn valid_arguments(args: &str) -> bool {
    serde_json::from_str::<serde::de::IgnoredAny>(args).is_ok()
}
