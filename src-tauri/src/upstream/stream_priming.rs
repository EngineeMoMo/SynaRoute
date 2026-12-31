//! 流式「首字节」阶段（priming）的语义输出检测。
//!
//! 首字节超时是一个**绝对 deadline**：上游网关可以持续发送 lifecycle 事件
//! （Responses 的 `response.created`、Anthropic 的 `message_start`/`ping`、
//! Chat 的纯 role 分片、SSE 注释保活行），但这些事件不构成任何模型输出。
//! 如果每个 chunk 都重置计时器，一个只发 lifecycle 的网关就能让请求永不失败、
//! 永不故障转移。本模块只回答一个问题：**这段字节里是否已经出现语义输出**。
//! 一旦为真，静默守卫切回「每 chunk 重置」的普通 idle 超时。
//!
//! 判据刻意与具体协议无关（守卫拿不到下游/上游协议）：
//! - Responses：只有 `response.created` / `response.in_progress` / `response.queued`
//!   是 lifecycle，其余事件（含错误）都算语义输出；
//! - Anthropic：只有 `message_start` / `ping` 是 lifecycle，`content_block_*`、
//!   `message_delta`、`message_stop`、`error` 都算；
//! - Chat：纯 role / 空 delta / 空 choices 不算，非空 content / reasoning_content /
//!   tool_calls、finish_reason、usage、error、`[DONE]` 都算。
//!
//! 解析器容忍任意分片边界、注释行、坏 JSON 帧与多行 data；单帧缓冲有上限，
//! 超过上限的帧必然不是 lifecycle（直接视为语义输出），避免恶意流撑爆内存。

use serde_json::Value;

/// 单行缓冲上限。lifecycle 事件远小于这个尺寸；超限帧按语义输出处理并停止缓冲。
const MAX_LINE_BYTES: usize = 1024 * 1024;
/// 单个 SSE frame 的累计字节上限。多行 `data:` 拼接后的帧同样不得无限增长。
const MAX_FRAME_BYTES: usize = 1024 * 1024;

#[derive(Default)]
pub(crate) struct PrimingDetector {
    line: Vec<u8>,
    data: String,
    event: String,
    frame_bytes: usize,
    after_cr: bool,
    semantic: bool,
}

impl PrimingDetector {
    /// 喂入一段上游字节；返回截至目前是否已经观察到语义输出。
    pub(crate) fn observe(&mut self, chunk: &[u8]) -> bool {
        if self.semantic {
            return true;
        }
        for &byte in chunk {
            if self.semantic {
                break;
            }
            if byte == b'\n' && self.after_cr {
                self.after_cr = false;
                continue;
            }
            self.after_cr = byte == b'\r';
            if byte == b'\n' || byte == b'\r' {
                let line = std::mem::take(&mut self.line);
                self.handle_line(&line);
            } else if self.line.len() < MAX_LINE_BYTES {
                self.line.push(byte);
            } else {
                // 超长帧不是 lifecycle，按语义输出处理并丢弃当前行。
                self.semantic = true;
                self.line.clear();
                self.data.clear();
                self.event.clear();
            }
        }
        self.semantic
    }

    fn handle_line(&mut self, raw: &[u8]) {
        if raw.is_empty() {
            self.dispatch();
            return;
        }
        if raw.starts_with(b":") {
            return;
        }
        let Ok(line) = std::str::from_utf8(raw) else {
            return;
        };
        let (field, value) = line.split_once(':').unwrap_or((line, ""));
        let value = value.strip_prefix(' ').unwrap_or(value);
        match field {
            "data" => {
                let added = value.len() + usize::from(!self.data.is_empty());
                if self.frame_bytes.saturating_add(added) > MAX_FRAME_BYTES {
                    self.reset_frame();
                    self.semantic = true;
                    return;
                }
                self.frame_bytes = self.frame_bytes.saturating_add(added);
                if !self.data.is_empty() {
                    self.data.push('\n');
                }
                self.data.push_str(value);
            }
            "event" => {
                if self.frame_bytes.saturating_add(value.len()) > MAX_FRAME_BYTES {
                    self.reset_frame();
                    self.semantic = true;
                    return;
                }
                self.frame_bytes = self.frame_bytes.saturating_add(value.len());
                self.event = value.to_string();
            }
            _ => {}
        }
    }

    fn reset_frame(&mut self) {
        self.line.clear();
        self.data.clear();
        self.event.clear();
        self.frame_bytes = 0;
    }

    fn dispatch(&mut self) {
        let event = std::mem::take(&mut self.event);
        let data = std::mem::take(&mut self.data);
        self.frame_bytes = 0;
        if data.is_empty() || self.semantic {
            return;
        }
        if frame_is_semantic(&event, &data) {
            self.semantic = true;
        }
    }
}

fn frame_is_semantic(event: &str, data: &str) -> bool {
    let trimmed = data.trim();
    if trimmed == "[DONE]" {
        return true;
    }
    let Ok(value) = serde_json::from_str::<Value>(trimmed) else {
        // 解析不了的帧不当作输出，但显式 error 事件仍按失败处理。
        return matches!(event, "error" | "response.failed");
    };
    let Some(obj) = value.as_object() else {
        return event == "error" || event == "response.failed";
    };
    if is_error_frame(event, obj) {
        return true;
    }
    let kind = obj
        .get("type")
        .and_then(Value::as_str)
        .filter(|kind| !kind.is_empty() && *kind != "message")
        .unwrap_or(event);
    if matches!(
        kind,
        "response.created" | "response.in_progress" | "response.queued" | "message_start" | "ping"
    ) {
        return false;
    }
    if matches!(kind, "error" | "response.failed") {
        return true;
    }
    if obj.get("choices").is_some_and(Value::is_array)
        || obj
            .get("object")
            .and_then(Value::as_str)
            .is_some_and(|object| object.starts_with("chat.completion"))
    {
        return chat_chunk_is_semantic(obj);
    }
    // 其余 Responses / Anthropic 事件（content_block_*、output_text.delta、
    // reasoning_summary_text.delta、message_delta、message_stop、response.completed…）
    // 都是输出或终态。
    true
}

fn is_error_frame(event: &str, obj: &serde_json::Map<String, Value>) -> bool {
    matches!(event, "error" | "response.failed")
        || obj.get("error").is_some_and(|error| !error.is_null())
        || obj.get("type").and_then(Value::as_str) == Some("error")
        || obj.get("type").and_then(Value::as_str) == Some("response.failed")
        || obj
            .get("response")
            .and_then(|response| response.get("status"))
            .and_then(Value::as_str)
            == Some("failed")
}

fn chat_chunk_is_semantic(obj: &serde_json::Map<String, Value>) -> bool {
    if obj.get("usage").is_some_and(|usage| !usage.is_null()) {
        return true;
    }
    if obj.get("error").is_some_and(|error| !error.is_null()) {
        return true;
    }
    let Some(choices) = obj.get("choices").and_then(Value::as_array) else {
        return false;
    };
    choices.iter().any(|choice| {
        choice
            .get("finish_reason")
            .and_then(Value::as_str)
            .is_some_and(|reason| !reason.is_empty())
            || choice
                .get("delta")
                .and_then(Value::as_object)
                .is_some_and(|delta| {
                    delta
                        .iter()
                        .any(|(key, value)| key != "role" && value_has_output(value))
                })
            || choice
                .get("message")
                .and_then(Value::as_object)
                .is_some_and(|message| {
                    message
                        .iter()
                        .any(|(key, value)| key != "role" && value_has_output(value))
                })
            || choice.get("text").is_some_and(value_has_output)
    })
}

fn value_has_output(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::String(text) => !text.is_empty(),
        Value::Array(items) => !items.is_empty(),
        Value::Object(map) => !map.is_empty(),
        Value::Bool(_) | Value::Number(_) => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn observe_all(chunks: &[&str]) -> bool {
        let mut detector = PrimingDetector::default();
        let mut semantic = false;
        for chunk in chunks {
            semantic |= detector.observe(chunk.as_bytes());
        }
        semantic
    }

    #[test]
    fn responses_lifecycle_is_not_semantic_but_output_is() {
        for kind in ["response.created", "response.in_progress", "response.queued"] {
            let frame = format!("event: {kind}\ndata: {{\"type\":\"{kind}\"}}\n\n");
            assert!(!observe_all(&[&frame]), "{kind} must stay lifecycle");
        }
        let output = "event: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"hi\"}\n\n";
        assert!(observe_all(&[output]));
        let failed = "event: response.failed\ndata: {\"type\":\"response.failed\"}\n\n";
        assert!(observe_all(&[failed]));
    }

    #[test]
    fn anthropic_lifecycle_is_not_semantic_but_content_is() {
        for kind in ["message_start", "ping"] {
            let frame = format!("event: {kind}\ndata: {{\"type\":\"{kind}\"}}\n\n");
            assert!(!observe_all(&[&frame]), "{kind} must stay lifecycle");
        }
        let start = "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0}\n\n";
        assert!(observe_all(&[start]));
        let delta = "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"hi\"}}\n\n";
        assert!(observe_all(&[delta]));
        let error = "event: error\ndata: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\"}}\n\n";
        assert!(observe_all(&[error]));
    }

    #[test]
    fn chat_role_only_chunks_are_lifecycle_until_real_output() {
        let role_only = "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\",\"content\":\"\"},\"finish_reason\":null}]}\n\n";
        assert!(!observe_all(&[role_only]));
        let empty = "data: {\"choices\":[]}\n\n";
        assert!(!observe_all(&[empty]));
        let content = "data: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\n";
        assert!(observe_all(&[content]));
        let reasoning = "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"hmm\"}}]}\n\n";
        assert!(observe_all(&[reasoning]));
        let tools = "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0}]}}]}\n\n";
        assert!(observe_all(&[tools]));
        let finish = "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n";
        assert!(observe_all(&[finish]));
        let usage = "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":1}}\n\n";
        assert!(observe_all(&[usage]));
        assert!(observe_all(&["data: [DONE]\n\n"]));
    }

    #[test]
    fn arbitrary_chunk_boundaries_comments_and_bad_frames_do_not_break_detection() {
        let lifecycle = ": keep-alive\r\n\r\nevent: response.created\r\ndata: {\"type\":\"response.created\"}\r\n\r\n";
        let mut detector = PrimingDetector::default();
        let mut semantic = false;
        for byte in lifecycle.as_bytes() {
            semantic |= detector.observe(std::slice::from_ref(byte));
        }
        assert!(!semantic, "lifecycle across single-byte chunks must not end priming");

        // 坏 JSON 帧与注释不能永久破坏解析器，后续语义事件仍要被识别。
        assert!(!detector.observe(b"data: {not-json}\n\n: ping\n\n"));
        let output = "data: {\"choices\":[{\"delta\":{\"content\":\"x\"}}]}\n\n";
        let mut semantic = false;
        for byte in output.as_bytes() {
            semantic |= detector.observe(std::slice::from_ref(byte));
        }
        assert!(semantic);
    }

    #[test]
    fn oversized_frame_is_bounded_and_counts_as_semantic() {
        let mut detector = PrimingDetector::default();
        let big = vec![b'x'; MAX_LINE_BYTES + 16];
        assert!(detector.observe(&big));
        assert!(detector.line.len() <= MAX_LINE_BYTES);
        assert!(detector.semantic);
    }

    #[test]
    fn oversized_multi_line_data_frame_is_bounded_and_counts_as_semantic() {
        let mut detector = PrimingDetector::default();
        let line = format!("data: {}\n", "x".repeat(256 * 1024));
        let mut saw_limit = false;
        for _ in 0..8 {
            saw_limit |= detector.observe(line.as_bytes());
            if saw_limit {
                break;
            }
        }
        assert!(saw_limit, "multi-line data frame must stop accepting bytes after limit");
        assert!(detector.data.len() <= MAX_FRAME_BYTES);
        assert!(detector.semantic);
        assert_eq!(detector.frame_bytes, 0);
    }
}
