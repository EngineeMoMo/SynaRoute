//! Responses→Anthropic 的 reasoning 缓冲状态。
//!
//! Anthropic thinking block 必须带可重放 signature。Responses 上游在增量阶段
//! 通常只给文本，签名要等 `response.output_item.done` 的 `encrypted_content`
//! 才出现；先把同一 item 的增量收在小缓冲里，done 时有可编码信封才一次性发出，
//! 没有签名则丢弃。缓冲条数和总体积都受上限约束。

use std::collections::HashMap;

use super::sse_bounds::{LimitKind, MAX_ACCUM_BYTES, MAX_REASONING_IDS};

pub(super) struct PendingReasoning {
    pub(super) text: String,
}

#[derive(Default)]
pub(super) struct PendingReasoningBuffer {
    entries: HashMap<String, PendingReasoning>,
    len: usize,
}

impl PendingReasoningBuffer {
    pub(super) fn push(&mut self, item_id: &str, delta: &str) -> Option<LimitKind> {
        if delta.is_empty() {
            return None;
        }
        if !self.entries.contains_key(item_id) && self.entries.len() >= MAX_REASONING_IDS {
            return Some(LimitKind::ReasoningIds);
        }
        if self.len.saturating_add(delta.len()) > MAX_ACCUM_BYTES {
            return Some(LimitKind::Accum);
        }
        let entry = self
            .entries
            .entry(item_id.to_string())
            .or_insert_with(|| PendingReasoning {
                text: String::new(),
            });
        entry.text.push_str(delta);
        self.len += delta.len();
        None
    }

    pub(super) fn take(&mut self, item_id: &str) -> String {
        let Some(entry) = self.entries.remove(item_id) else {
            return String::new();
        };
        self.len = self.len.saturating_sub(entry.text.len());
        entry.text
    }

    pub(super) fn clear(&mut self) {
        self.entries.clear();
        self.len = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_reasoning_is_bounded_and_clears() {
        let mut buffer = PendingReasoningBuffer::default();
        assert!(buffer.push("rs_1", "hello").is_none());
        assert_eq!(buffer.take("rs_1"), "hello");
        assert!(buffer.push("rs_2", "x").is_none());
        buffer.clear();
        assert_eq!(buffer.take("rs_2"), "");
    }

    #[test]
    fn pending_reasoning_rejects_new_items_at_id_limit() {
        let mut buffer = PendingReasoningBuffer::default();
        for i in 0..MAX_REASONING_IDS {
            assert!(buffer.push(&format!("rs_{i}"), "x").is_none());
        }
        assert_eq!(
            buffer.push("rs_overflow", "x"),
            Some(LimitKind::ReasoningIds)
        );
        assert!(buffer.push("rs_0", "y").is_none());
        assert_eq!(buffer.take("rs_0"), "xy");
        assert!(buffer.push("rs_overflow", "x").is_none());
    }

    #[test]
    fn pending_reasoning_rejects_oversized_total_before_inserting_entry() {
        let mut buffer = PendingReasoningBuffer::default();
        let big = "x".repeat(MAX_ACCUM_BYTES);
        assert!(buffer.push("rs_big", &big).is_none());
        assert_eq!(buffer.push("rs_new", "y"), Some(LimitKind::Accum));
        assert_eq!(buffer.take("rs_new"), "");
        assert_eq!(buffer.push("rs_big", "y"), Some(LimitKind::Accum));
        assert_eq!(buffer.take("rs_big").len(), MAX_ACCUM_BYTES);
    }
}
