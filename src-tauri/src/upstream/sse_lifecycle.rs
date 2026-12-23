use super::{SseDirection, SseTranslator};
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
                && !self.custom_tools.is_empty()
                && self.custom_tools.contains(&super::split_namespaced_tool_name(name, &self.tool_namespaces).1)
                && !args.trim_start().starts_with(['{', '[']);
            if name.is_empty() || (!raw_custom && !args.trim().is_empty() && !valid_arguments(args)) {
                self.pending_chat_args.insert(slot);
            }
        }
    }

    pub(super) fn extend_chat_slot(&mut self, slot: usize, call: &Value) {
        let (id, name, _) = &self.tool_calls[slot];
        let function = &call["function"];
        if name.is_empty()
            || call["id"].as_str().is_some_and(|value| !value.is_empty() && value != id)
            || function["name"].as_str().is_some_and(|value| !value.is_empty() && value != name)
        {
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

    pub fn finish(&mut self) -> String {
        if self.finished { return String::new(); }
        self.finished = true;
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
