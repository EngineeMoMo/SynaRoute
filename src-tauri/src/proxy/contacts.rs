use super::ResBody;
use crate::{error::AppResult, model::{CategoryType, Protocol}, store::{Store, routing::{self, config::{PrivacyConfig, PrivacyMode}, detectors, identity::Hints, privacy}}, upstream::sse_frames::Decoder};
use bytes::Bytes;
use futures_util::StreamExt;
use http_body_util::{BodyExt, StreamBody};
use hyper::{Response, body::Frame};
use serde_json::Value;
use zeroize::Zeroizing;

#[derive(Default)]
pub(super) struct Contacts(Vec<(String, Zeroizing<String>)>);

pub(super) fn prepare(store: &Store, category: CategoryType, body: &mut Value, protocol: Protocol, hints: &mut Hints) -> AppResult<Contacts> {
    let mut contacts = Contacts::default();
    let settings = routing::settings(store)?;
    let Some(policy) = settings.categories.get(&category) else { return Ok(contacts); };
    let config = &policy.privacy;
    if config.mode != PrivacyMode::Redact { return Ok(contacts); }
    let (mut masked, outcome) = privacy::prepare_request(store, category, body, protocol, config)?;
    if outcome.counts.is_empty() { return Ok(contacts); }
    let terms = privacy::terms(store, config)?;
    if hints.local() && policy.advanced.restore_contacts {
        hints.before_masking = routing::identity::identify(hints, body, category, protocol).map(|identity| (identity.session, identity.turn));
        let root = if protocol == Protocol::OpenaiResponses { "input" } else { "messages" };
        if let Some(text) = body[root].as_str() {
            contacts.mask(text, &mut masked[root], config, &terms);
        } else if let Some(items) = body[root].as_array() {
            for (index, message) in items.iter().enumerate().filter(|(_, item)| item["role"] == "user") {
                let target = &mut masked[root][index]["content"];
                if let Some(text) = message["content"].as_str() { contacts.mask(text, target, config, &terms); }
                if let Some(parts) = message["content"].as_array() {
                    for (position, part) in parts.iter().enumerate() {
                        if !matches!(part["type"].as_str(), Some("text" | "input_text")) { continue; }
                        if let Some(text) = part["text"].as_str() { contacts.mask(text, &mut target[position]["text"], config, &terms); }
                    }
                }
            }
        }
    }
    if !privacy::scan_request(&masked, protocol, config, &terms)?.counts.is_empty() {
        return Err(routing::config::invalid("有无法完整遮罩的分段内容"));
    }
    *body = masked;
    Ok(contacts)
}

impl Contacts {
    fn mask(&mut self, text: &str, target: &mut Value, config: &PrivacyConfig, terms: &[String]) {
        let scan = detectors::scan(text, config, terms);
        if scan.limited || scan.findings.is_empty() || target.as_str() != Some(&scan.redacted) { return; }
        let protected = detectors::scan(text, &PrivacyConfig { credentials: true, ..Default::default() }, terms);
        if protected.limited || !protected.findings.is_empty() { return; }
        let mut output = String::new();
        let mut position = 0;
        for item in scan.findings {
            let value = &text[item.start..item.end];
            if !matches!(item.kind.as_str(), "email" | "phone") || value.len() > 254 || self.0.len() >= 64 { return; }
            output.push_str(&text[position..item.start]);
            if let Some((tag, _)) = self.0.iter().find(|(_, original)| original.as_str() == value) {
                output.push_str(tag);
            } else {
                let tag = format!("SRCONTACT{}END", uuid::Uuid::new_v4().simple());
                output.push_str(&tag);
                self.0.push((tag, Zeroizing::new(value.to_owned())));
            }
            position = item.end;
        }
        output.push_str(&text[position..]);
        *target = Value::String(output);
    }

    fn plain(text: &str) -> bool {
        text.chars().all(|ch| ch.is_alphanumeric() || ch.is_whitespace() || "，。！？、；：,.!?".contains(ch))
    }

    fn restored(&self, text: &str) -> Option<String> {
        if text.len() > 65536 || !text.contains("SRCONTACT") || !Self::plain(text) { return None; }
        let mut result = text.to_owned();
        for (tag, value) in &self.0 {
            match result.matches(tag).take(9).count() {
                0 => continue,
                9 => return None,
                _ => result = result.replace(tag, value),
            }
        }
        (result != text).then_some(result)
    }

    pub(super) fn reply(&self, bytes: Bytes, protocol: Protocol) -> Bytes {
        if self.0.is_empty() { return bytes; }
        let Ok(mut body) = serde_json::from_slice::<Value>(&bytes) else { return bytes; };
        if !body["error"].is_null() || body["status"] == "failed" || body["type"] == "error" { return bytes; }
        let single = |value: &Value| value.as_array().is_some_and(|items| items.len() == 1);
        let path = match protocol {
            Protocol::Anthropic if single(&body["content"]) && body["content"][0]["type"] == "text" => "/content/0/text",
            Protocol::OpenaiChat if single(&body["choices"]) && body["choices"][0]["message"]["tool_calls"].is_null() && body["choices"][0]["message"]["function_call"].is_null() => "/choices/0/message/content",
            Protocol::OpenaiResponses if single(&body["output"]) && body["output"][0]["type"] == "message" && single(&body["output"][0]["content"]) && body["output"][0]["content"][0]["type"] == "output_text" => "/output/0/content/0/text",
            _ => return bytes,
        };
        if let Some(field) = body.pointer_mut(path) {
            if let Some(restored) = field.as_str().and_then(|text| self.restored(text)) {
                *field = Value::String(restored);
                return Bytes::from(body.to_string());
            }
        }
        bytes
    }

    pub(super) fn stream(self, response: Response<ResBody>, protocol: Protocol) -> Response<ResBody> {
        if self.0.is_empty() { return response; }
        let (parts, body) = response.into_parts();
        let mut frames = RestoreStream::default();
        let stream = body.into_data_stream().map(move |chunk| {
            let bytes = chunk?;
            let output = frames.push(&self, protocol, &bytes)?;
            Ok::<_, std::io::Error>(Frame::data(Bytes::from(output)))
        });
        Response::from_parts(parts, BodyExt::boxed(StreamBody::new(stream)))
    }
}

#[derive(Default)]
struct RestoreStream {
    decoder: Decoder,
    text: String,
    prefix: String,
    unsafe_context: bool,
    pending: Vec<(Value, &'static str)>,
    buffered: usize,
    restored_text: Option<(String, String)>,
}

impl RestoreStream {
    fn possible_tag(text: &str) -> bool {
        const PREFIX: &str = "SRCONTACT";
        text.contains(PREFIX) || (1..PREFIX.len()).any(|length| text.ends_with(&PREFIX[..length]))
    }

    fn emit(output: &mut String, frame: &Value, protocol: Protocol) {
        if frame["type"] == "synaroute.chat.done" { output.push_str("data: [DONE]\n\n"); return; }
        if protocol != Protocol::OpenaiChat {
            if let Some(kind) = frame["type"].as_str().filter(|kind| kind.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))) {
                output.push_str(&format!("event: {kind}\n"));
            }
        }
        output.push_str(&format!("data: {frame}\n\n"));
    }

    fn push(&mut self, contacts: &Contacts, protocol: Protocol, bytes: &[u8]) -> std::io::Result<String> {
        let mut output = String::new();
        let events = self.decoder.push(bytes);
        if self.decoder.failed { return Err(std::io::Error::other("Invalid masked event stream")); }
        for mut frame in events {
            let kind = frame["type"].as_str().unwrap_or_default();
            let path = match protocol {
                Protocol::OpenaiChat if frame["choices"].as_array().is_some_and(|items| items.len() == 1) && frame["choices"][0]["delta"]["tool_calls"].is_null()
                    && frame["choices"][0]["delta"]["function_call"].is_null() => "/choices/0/delta/content",
                Protocol::Anthropic if kind == "content_block_delta" && frame["delta"]["type"] == "text_delta" => "/delta/text",
                Protocol::OpenaiResponses if kind == "response.output_text.delta" => "/delta",
                _ => "",
            };
            let terminal = matches!(kind, "synaroute.chat.done" | "content_block_stop" | "response.output_text.done")
                || matches!(frame["choices"][0]["finish_reason"].as_str(), Some("stop" | "length"));
            if !frame["choices"][0]["delta"]["tool_calls"].is_null() || !frame["choices"][0]["delta"]["function_call"].is_null()
                || frame["choices"].as_array().is_some_and(|choices| choices.len() > 1) || !frame["error"].is_null()
                || matches!(kind, "error" | "response.failed" | "response.incomplete" | "response.function_call_arguments.delta")
                || kind == "content_block_start" && (frame["content_block"]["type"] != "text" || frame["content_block"]["text"].as_str().is_some_and(|text| !text.is_empty()))
                || kind == "response.output_item.added" && frame["item"]["type"] != "message"
                || !frame["choices"][0]["finish_reason"].is_null() && !terminal {
                self.unsafe_context = true;
                self.restored_text = None;
            }
            if let Some(text) = frame.pointer(path).and_then(Value::as_str).filter(|_| !self.unsafe_context) {
                self.restored_text = None;
                self.text.push_str(text);
                self.unsafe_context |= !Contacts::plain(text) || self.prefix.len() + self.text.len() > 65536;
                if !self.unsafe_context && !Self::possible_tag(&self.text) {
                    if protocol == Protocol::OpenaiResponses { self.prefix.push_str(&self.text); }
                    self.text.clear();
                    self.drain(&mut output, contacts, protocol);
                    Self::emit(&mut output, &frame, protocol);
                    continue;
                }
                self.buffered += frame.to_string().len();
                self.pending.push((frame, path));
                self.unsafe_context |= self.buffered > 524288 || self.pending.len() > 512;
                if terminal || self.unsafe_context { self.drain(&mut output, contacts, protocol); }
                continue;
            }
            if !terminal && !self.pending.is_empty() { self.unsafe_context = true; }
            if kind == "response.output_text.done" && frame["text"].as_str().is_some_and(|text| {
                text.strip_prefix(&self.prefix) != Some(self.text.as_str())
            }) { self.unsafe_context = true; }
            self.drain(&mut output, contacts, protocol);
            if kind == "response.output_text.done" { self.prefix.clear(); }
            if protocol == Protocol::OpenaiResponses {
                if let Some((masked, restored)) = &self.restored_text {
                    let pointer = match frame["type"].as_str() {
                        Some("response.output_text.done") => Some("/text"),
                        Some("response.content_part.done") if frame["part"]["type"] == "output_text" => Some("/part/text"),
                        Some("response.output_item.done") if frame["item"]["type"] == "message" => Some("/item/content/0/text"),
                        Some("response.completed") if frame["response"]["output"][0]["type"] == "message" => Some("/response/output/0/content/0/text"),
                        _ => None,
                    };
                    if let Some(value) = pointer.and_then(|path| frame.pointer_mut(path)) {
                        if value.as_str() == Some(masked.as_str()) { *value = Value::String(restored.clone()); }
                    }
                }
            }
            Self::emit(&mut output, &frame, protocol);
        }
        Ok(output)
    }

    fn drain(&mut self, output: &mut String, contacts: &Contacts, protocol: Protocol) {
        if self.pending.is_empty() { return; }
        let text = std::mem::take(&mut self.text);
        self.buffered = 0;
        let restored = if self.unsafe_context { None } else { contacts.restored(&text) };
        if protocol == Protocol::OpenaiResponses {
            self.restored_text = restored.as_ref().map(|result| (format!("{}{text}", self.prefix), format!("{}{result}", self.prefix)));
        }
        for (index, (mut frame, path)) in self.pending.drain(..).enumerate() {
            if let (Some(value), Some(field)) = (restored.as_ref(), frame.pointer_mut(path)) {
                *field = Value::String(if index == 0 { value.clone() } else { String::new() });
            }
            Self::emit(output, &frame, protocol);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn contact_tokens_do_not_restore_in_links_tools_or_error_events() {
        let contacts = Contacts(vec![("SRCONTACT123END".into(), Zeroizing::new("user@example.org".into()))]);
        for message in [json!({"content":"https://example.com/SRCONTACT123END"}),
            json!({"content":"SRCONTACT123END","tool_calls":[{"name":"send"}]}),
            json!({"content":"[link](https://example.org/?q=SRCONTACT123END)"})] {
            let raw = Bytes::from(json!({"choices":[{"message":message}]}).to_string());
            assert_eq!(contacts.reply(raw.clone(), Protocol::OpenaiChat), raw);
        }
        let mut stream = RestoreStream::default();
        let event = b"event: error\ndata: {\"error\":{\"message\":\"SRCONTACT123END\"}}\n\n";
        assert!(!stream.push(&contacts, Protocol::Anthropic, event).unwrap().contains("user@example.org"));
    }

    #[test]
    fn plain_prefix_streams_immediately_and_unsafe_prefix_prevents_later_restoration() {
        let contacts = Contacts(vec![("SRCONTACT123END".into(), Zeroizing::new("user@example.org".into()))]);
        for (prefix, expected) in [("普通文字 ", true), ("https://domain.org/", false), ("`", false)] {
            let mut stream = RestoreStream::default();
            let push = |stream: &mut RestoreStream, value: Value| stream.push(&contacts, Protocol::OpenaiChat, format!("data: {value}\n\n").as_bytes()).unwrap();
            let first = push(&mut stream, json!({"choices":[{"delta":{"content":prefix}}]}));
            assert!(first.contains(prefix));
            let last = push(&mut stream, json!({"choices":[{"delta":{"content":"SRCONTACT123END"},"finish_reason":"stop"}]}));
            assert_eq!(last.contains("user@example.org"), expected);
        }
    }

    #[test]
    fn responses_done_matches_streamed_prefix_and_split_placeholder() {
        let contacts = Contacts(vec![("SRCONTACT123END".into(), Zeroizing::new("user@example.org".into()))]);
        let mut stream = RestoreStream::default();
        let mut push = |event: Value| stream.push(&contacts, Protocol::OpenaiResponses, format!("data: {event}\n\n").as_bytes()).unwrap();
        assert!(push(json!({"type":"response.output_text.delta","delta":"Hello "})).contains("Hello "));
        for text in ["S", "RCONTACT", "123END"] {
            assert!(push(json!({"type":"response.output_text.delta","delta":text})).is_empty());
        }
        let done = push(json!({"type":"response.output_text.done","text":"Hello SRCONTACT123END"}));
        assert!(done.contains("Hello user@example.org"));
        assert_eq!(done.matches("user@example.org").count(), 2);
        assert!(!done.contains("SRCONTACT"));
    }

    #[test]
    fn split_text_reassembles_and_terminal_occurs_once() {
        let contacts = Contacts(vec![("SRCONTACT123END".into(), Zeroizing::new("user@example.org".into()))]);
        let first = json!({"choices":[{"delta":{"content":"SRCON"}}]});
        let second = json!({"choices":[{"delta":{"content":"TACT123END"},"finish_reason":"stop"}]});
        let wire = format!("data: {first}\n\ndata: {second}\n\ndata: [DONE]\n\n");
        for width in [1, 3, 25, 1000] {
            let mut stream = RestoreStream::default();
            let output: String = wire.as_bytes().chunks(width).map(|chunk| stream.push(&contacts, Protocol::OpenaiChat, chunk).unwrap()).collect();
            assert_eq!(output.matches("user@example.org").count(), 1);
            assert_eq!(output.matches("finish_reason").count(), 1);
            assert_eq!(output.matches("[DONE]").count(), 1);
        }
    }
}
