use super::{sse::{SseDirection, SseTranslator}, sse_frames::Monitor};
use crate::model::Protocol;
use serde_json::json;

fn chat_tool_frame(index: usize, id: &str, args: &str, finish: Option<&str>) -> String {
    let event = json!({"choices": [{
        "index": 0, "finish_reason": finish,
        "delta": {"tool_calls": [{"index": index, "id": id, "function": {"name": "probe", "arguments": args}}]}
    }]});
    format!("data: {event}\n\n")
}

#[test]
fn chat_early_finish_accepts_only_missing_arguments_and_keeps_usage() {
    for direction in [SseDirection::ChatToResponses, SseDirection::ChatToAnthropic] {
        for reason in [None, Some("tool_calls")] {
            let wire = [
                chat_tool_frame(0, "complete", "{}", None),
                chat_tool_frame(1, "partial", "{", Some("tool_calls")),
                chat_tool_frame(0, "complete", "ignored", None),
                chat_tool_frame(1, "different", "ignored", None),
                chat_tool_frame(1, "", r#""ok":"joined"}"#, reason),
                chat_tool_frame(1, "partial", "ignored", None),
                chat_tool_frame(2, "extra", "ignored", None),
                "data: {\"choices\":[],\"usage\":{\"completion_tokens\":17}}\n\ndata: [DONE]\n\n".into(),
            ].concat();
            for width in [1, 17, wire.len()] {
                let mut translator = SseTranslator::new(direction);
                for chunk in wire.as_bytes().chunks(width) {
                    let output = translator.push(chunk);
                    assert!(!output.contains("tool_use") && !output.contains("function_call"));
                }
                let output = translator.finish();
                assert!(!translator.failed(), "{direction:?}: {output}");
                assert!(output.contains("joined"), "{direction:?}: {output}");
                assert!(output.contains("complete") && output.contains("partial"));
                assert!(!output.contains("ignored") && !output.contains("different") && !output.contains("extra"));
                assert_eq!(translator.accumulated_usage().unwrap().output, 17);
                assert!(translator.finish().is_empty());
            }
        }
    }
}

#[test]
fn chat_early_finish_isolates_other_choices_and_out_of_range_slots() {
    for direction in [SseDirection::ChatToResponses, SseDirection::ChatToAnthropic] {
        let mut translator = SseTranslator::new(direction);
        let secondary = json!({"choices":[{"index":1, "finish_reason":"length", "delta":{
            "tool_calls":[{"index":0,"id":"target","function":{"name":"probe","arguments":"ignored"}}]
        }}]});
        let other = format!("data: {secondary}\n\n");
        let wire = [
            chat_tool_frame(256, "overflow", "{}", None),
            other.clone(),
            chat_tool_frame(0, "target", "{", Some("tool_calls")),
            other,
            chat_tool_frame(256, "overflow", "ignored", None),
            chat_tool_frame(0, "target", r#""result":"primary"}"#, None),
            "data: [DONE]\n\n".into(),
        ].concat();
        let mut output = translator.push(wire.as_bytes());
        output.push_str(&translator.finish());
        assert!(!translator.failed(), "{output}");
        assert!(output.contains("primary"), "{output}");
        assert!(!output.contains("ignored") && !output.contains("overflow"));
    }
}

#[test]
fn chat_early_finish_rejects_partial_json_at_done_or_eof() {
    for direction in [SseDirection::ChatToResponses, SseDirection::ChatToAnthropic] {
        for reason in [Some("tool_calls"), Some("stop"), None] {
            for suffix in ["", "data: [DONE]\n\n"] {
                let mut translator = SseTranslator::new(direction);
                let mut output = translator.push(chat_tool_frame(0, "partial", "{", reason).as_bytes());
                output.push_str(&translator.push(suffix.as_bytes()));
                if !suffix.is_empty() {
                    output.push_str(&translator.push(chat_tool_frame(0, "partial", "}", None).as_bytes()));
                }
                output.push_str(&translator.finish());
                assert!(translator.failed(), "{direction:?}: {output}");
                assert!(output.contains("event: error") || output.contains("event: response.failed"));
                for forbidden in ["response.completed", "message_stop", "tool_use", "function_call"] {
                    assert!(!output.contains(forbidden), "{direction:?}: {output}");
                }
            }
        }
    }
}

#[test]
fn chat_early_finish_does_not_execute_truncated_calls() {
    for direction in [SseDirection::ChatToResponses, SseDirection::ChatToAnthropic] {
        let mut translator = SseTranslator::new(direction);
        let mut output = translator.push(chat_tool_frame(0, "partial", "{", Some("length")).as_bytes());
        output.push_str(&translator.push(chat_tool_frame(0, "partial", "}", Some("stop")).as_bytes()));
        output.push_str(&translator.finish());
        assert!(output.contains("incomplete") || output.contains("max_tokens"), "{output}");
        assert!(!output.contains("tool_use") && !output.contains("function_call"), "{output}");
    }
}

fn cases() -> [(Protocol, SseDirection, &'static str, &'static str); 6] {
    use SseDirection::*;
    [
        (Protocol::OpenaiChat, ChatToResponses, "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"},\"finish_reason\":null}]}\n\n", "data: [DONE]\n\n"),
        (Protocol::OpenaiChat, ChatToAnthropic, "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n", "data: [DONE]\n\n"),
        (Protocol::Anthropic, AnthropicToChat, "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"partial\"}}\n\n", "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"),
        (Protocol::Anthropic, AnthropicToResponses, "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"partial\"}}\n\n", "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n"),
        (Protocol::OpenaiResponses, ResponsesToChat, "event: response.output_text.delta\ndata: {\"delta\":\"partial\"}\n\n", "event: response.completed\ndata: {\"response\":{\"status\":\"completed\"}}\n\n"),
        (Protocol::OpenaiResponses, ResponsesToAnthropic, "event: response.output_text.delta\ndata: {\"delta\":\"partial\"}\n\n", "event: response.completed\ndata: {\"response\":{\"status\":\"completed\"}}\n\n"),
    ]
}

#[test]
fn bom_and_carriage_returns_preserve_first_event_in_all_six_directions() {
    for (protocol, direction, partial, terminal) in cases() {
        for separator in ["\n", "\r\n", "\r"] {
            let wire = format!("\u{feff}{partial}{terminal}").replace('\n', separator);
            for width in [1, 2, 7, 1024] {
                let mut translator = SseTranslator::new(direction);
                let mut monitor = Monitor::new(protocol);
                let mut output = String::new();
                for chunk in wire.as_bytes().chunks(width) {
                    output.push_str(&translator.push(chunk));
                    monitor.push(chunk);
                }
                output.push_str(&translator.finish());
                assert!(!translator.failed() && !monitor.failed(true), "{direction:?}: {output}");
                assert!(output.contains("partial"), "{direction:?}: {output}");
            }
        }
    }
}

#[test]
fn incomplete_and_named_error_streams_fail_in_all_six_directions() {
    for (protocol, direction, partial, terminal) in cases() {
        for suffix in ["", "event: error\r\ndata: {\r\ndata: \"message\":\"命名错误\"}\r\n\r\n", "data: {malformed}\n\n", "data: {\"truncated\":", "data: null\n\n"] {
            for width in [1, 7, 1024] {
                let wire = format!("{partial}{suffix}");
                let mut translator = SseTranslator::new(direction);
                let mut monitor = Monitor::new(protocol);
                let mut output = String::new();
                for chunk in wire.as_bytes().chunks(width) {
                    output.push_str(&translator.push(chunk));
                    monitor.push(chunk);
                }
                output.push_str(&translator.finish());
                assert!(translator.failed(), "{direction:?}: {output}");
                assert!(monitor.failed(true));
                assert!(!output.contains("response.completed") && !output.contains("message_stop") && !output.contains("[DONE]"), "{direction:?}: {output}");
                assert!(translator.push(terminal.as_bytes()).is_empty());
                assert!(translator.finish().is_empty());
            }
        }
    }
}

#[test]
fn errors_after_terminal_do_not_flush_success_and_duplicate_terminals_are_idempotent() {
    for (protocol, direction, partial, terminal) in cases() {
        let mut translator = SseTranslator::new(direction);
        let mut output = translator.push(format!("{partial}{terminal}").as_bytes());
        output.push_str(&translator.push(b"event: error\ndata: {\"message\":\"late failure\"}\n\n"));
        output.push_str(&translator.finish());
        assert!(translator.failed());
        assert!(!output.contains("response.completed") && !output.contains("message_stop") && !output.contains("[DONE]"), "{direction:?}: {output}");
        let wire = format!("{partial}{terminal}{terminal}");
        let mut translator = SseTranslator::new(direction);
        let mut monitor = Monitor::new(protocol);
        monitor.push(wire.as_bytes());
        let mut output = translator.push(wire.as_bytes());
        output.push_str(&translator.finish());
        assert!(!translator.failed() && !monitor.failed(true), "{direction:?}: {output}");
        assert!(translator.finish().is_empty());
    }
}
