//! Responses 上游 SSE → Anthropic 下游 SSE 的事件翻译。

use serde_json::{json, Value};

use super::{sse, SseTranslator};

impl SseTranslator {
    /// 一个 Responses SSE 事件 → Anthropic SSE 事件文本。覆盖文本增量、**工具调用**与收尾。
    /// 工具调用必须翻译（2026-07-30 实机根因）：桌面端故障转移到 Responses 上游时，MCP 工具调用
    /// 走 `response.output_item.added/.done` 的 `function_call` item；早期实现只认 `output_text`，
    /// 其余静默丢弃 → 表现为「模型从不调用 synaroute_ai」，MCP 侧永远等不到 tools/call。
    pub(super) fn responses_event_to_anthropic(&mut self, ev: &Value) -> String {
        let ty = ev.get("type").and_then(|t| t.as_str()).unwrap_or("");
        let mut out = String::new();
        match ty {
            "response.created" => {
                if self.model.is_empty() {
                    if let Some(m) = ev
                        .get("response")
                        .and_then(|r| r.get("model"))
                        .and_then(|m| m.as_str())
                    {
                        self.model = m.to_string();
                    }
                }
            }
            "response.output_text.delta" => {
                out.push_str(&self.ensure_anthropic_started());
                self.pending_responses_reasoning.clear();
                let delta = ev.get("delta").and_then(|d| d.as_str()).unwrap_or("");
                if !delta.is_empty() {
                    out.push_str(&self.close_anthropic_thinking_block(None));
                    let idx = self.ensure_anthropic_text_block(&mut out);
                    self.saw_text = true;
                    out.push_str(&sse(
                        "content_block_delta",
                        &json!({
                            "type": "content_block_delta", "index": idx,
                            "delta": { "type": "text_delta", "text": delta }
                        }),
                    ));
                }
            }
            "response.reasoning_summary_text.delta" | "response.reasoning_text.delta" => {
                self.responses_reasoning_delta(ev, &mut out);
            }
            // 工具调用：Responses 用独立 output item 承载。`added` 时 item 尚无完整 arguments
            // （上游可能后续用 function_call_arguments.delta 补），故只在 `done` 落块——彼时
            // arguments 已完整，Anthropic 侧可一次性发出 start + input_json_delta + stop。
            "response.output_item.done" => {
                if let Some(item) = ev.get("item") {
                    if item.get("type").and_then(Value::as_str) == Some("reasoning") {
                        let item_id = item
                            .get("id")
                            .and_then(Value::as_str)
                            .or_else(|| ev.get("item_id").and_then(Value::as_str))
                            .unwrap_or("");
                        self.responses_reasoning_item_done(item, item_id, &mut out);
                    } else {
                        out.push_str(&self.emit_anthropic_tool_block(item));
                    }
                }
            }
            "response.completed" => {
                // 上游 Responses 用 `status:"incomplete"` 表达「被上限截断」（不是另一个事件名）。
                // 不读它，下游 Anthropic 就只会收到 end_turn —— 半截回答被当正常结束。
                if ev.get("response").and_then(|r| r.get("status")).and_then(|s| s.as_str())
                    == Some("incomplete")
                {
                    self.upstream_truncated = true;
                }
                // usage 归位：Responses 的 usage 在 completed 里，Anthropic 由 message_delta 承载。
                if let Some(u) = ev.get("response").and_then(|r| r.get("usage")) {
                    self.capture_openai_usage(u);
                }
                // 兜底：部分上游只在 completed.output[] 里给 reasoning / 工具调用，
                // 不发独立 output_item.done（或事件被中间层裁剪）。这里补扫一遍，
                // 靠 handled / anthropic_tool_seen 去重；扫描前不能清缓冲，否则只剩
                // completed 里的 signed reasoning 会丢失增量阶段缓存的文本。
                if let Some(items) = ev
                    .get("response")
                    .and_then(|r| r.get("output"))
                    .and_then(|o| o.as_array())
                {
                    let items = items.clone();
                    for item in &items {
                        if item.get("type").and_then(Value::as_str) == Some("reasoning") {
                            let item_id = item.get("id").and_then(Value::as_str).unwrap_or("");
                            self.responses_reasoning_item_done(item, item_id, &mut out);
                        } else {
                            out.push_str(&self.emit_anthropic_tool_block(item));
                        }
                    }
                }
                self.pending_responses_reasoning.clear();
                out.push_str(&self.emit_anthropic_stop());
            }
            _ => {}
        }
        out
    }
}
