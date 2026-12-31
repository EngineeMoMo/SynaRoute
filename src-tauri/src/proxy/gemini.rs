use super::request_body::AttemptBody;
use crate::{error::{AppError, AppResult}, model::{Protocol, ProviderKey}, store::routing::dispatch::Meter, upstream::sse_frames::Decoder};
use bytes::Bytes;
use serde_json::{json, Value};
use std::collections::HashMap;

mod signatures;
#[cfg(test)] mod round_trip_tests;
pub(crate) use signatures::SignatureCache;
pub(super) use signatures::Signatures;

fn unsupported() -> AppError { AppError::Invalid("Gemini 原生线路不支持此请求的模型、内容或工具格式".into()) }
fn invalid_reply() -> AppError { AppError::upstream_msg("Gemini returned no usable candidate or blocked this response") }

fn declined(source: &Value) -> bool {
    source["promptFeedback"]["blockReason"].as_str().is_some_and(|reason| !reason.is_empty() && reason != "BLOCK_REASON_UNSPECIFIED")
        || matches!(source["candidates"][0]["finishReason"].as_str(), Some("SAFETY" | "RECITATION" | "BLOCKLIST" | "PROHIBITED_CONTENT" | "SPII" | "IMAGE_SAFETY" | "IMAGE_PROHIBITED_CONTENT" | "IMAGE_RECITATION"))
}

pub(super) fn refusal_frame(protocol: Protocol) -> Bytes {
    let error = json!({"code":"content_policy_violation","type":"invalid_request_error","message":"Gemini declined the request."});
    Bytes::from(match protocol {
        Protocol::OpenaiChat | Protocol::Gemini => format!("data: {}\n\n", json!({"error":error})),
        Protocol::Anthropic => format!("event: error\ndata: {}\n\n", json!({"type":"error","error":error})),
        Protocol::OpenaiResponses => format!("event: response.failed\ndata: {}\n\n", json!({"type":"response.failed","response":{"object":"response","status":"failed","error":error}})),
    })
}

fn parts(content: &Value) -> AppResult<Vec<Value>> {
    if let Some(text) = content.as_str() { return Ok(vec![json!({"text": text})]); }
    if content.is_null() { return Ok(Vec::new()); }
    content.as_array().ok_or_else(unsupported)?.iter().map(|block| {
        match block["type"].as_str() {
            Some("text" | "input_text") => Ok(json!({"text": block["text"].as_str().ok_or_else(unsupported)?})),
            Some("image_url") => {
                let uri = block["image_url"]["url"].as_str().ok_or_else(unsupported)?;
                let (mime, data) = uri.strip_prefix("data:").and_then(|uri| uri.split_once(";base64,")).ok_or_else(unsupported)?;
                if !mime.starts_with("image/") || data.is_empty() { return Err(unsupported()); }
                Ok(json!({"inlineData": {"mimeType":mime,"data":data}}))
            }
            _ => Err(unsupported()),
        }
    }).collect()
}

fn request(body: &Value, signatures: Option<&Signatures>) -> AppResult<Value> {
    if !body["n"].is_null() && body["n"] != 1 || !body["tools"].is_null() && !body["tools"].is_array()
        || !body["functions"].is_null() || !body["function_call"].is_null() { return Err(unsupported()); }
    let mut names = HashMap::new();
    let mut contents = Vec::<Value>::new();
    let mut system = Vec::new();
    for message in body["messages"].as_array().ok_or_else(unsupported)? {
        let mut blocks = Vec::new();
        let role = match message["role"].as_str() {
            Some("developer" | "system") => { system.extend(parts(&message["content"])?); continue; }
            Some("user") => { blocks = parts(&message["content"])?; "user" }
            Some("assistant") => {
                if !message["function_call"].is_null() || !message["tool_calls"].is_null() && !message["tool_calls"].is_array() { return Err(unsupported()); }
                blocks = parts(&message["content"])?;
                for tool in message["tool_calls"].as_array().into_iter().flatten() {
                    let name = tool["function"]["name"].as_str().ok_or_else(unsupported)?;
                    let args: Value = serde_json::from_str(tool["function"]["arguments"].as_str().ok_or_else(unsupported)?).map_err(|_| unsupported())?;
                    if !args.is_object() { return Err(unsupported()); }
                    let id = tool["id"].as_str().ok_or_else(unsupported)?;
                    if id.is_empty() || name.is_empty() || names.insert(id, name).is_some() { return Err(unsupported()); }
                    let signature = tool["extra_content"]["google"]["thought_signature"].as_str().map(str::to_owned)
                        .or_else(|| signatures?.lookup(id, name, &args));
                    let mut part = json!({"functionCall":{"name":name,"args":args}});
                    if let Some(signature) = signature { part["thoughtSignature"] = Value::String(signature); }
                    blocks.push(part);
                }
                "model"
            }
            Some("tool") => {
                let id = message["tool_call_id"].as_str().ok_or_else(unsupported)?;
                let name = names.remove(id).ok_or_else(unsupported)?;
                blocks.push(json!({"functionResponse":{"name":name,"response":{"result":message["content"]}}}));
                "user"
            }
            _ => return Err(unsupported()),
        };
        if blocks.is_empty() { return Err(unsupported()); }
        if let Some(last) = contents.last_mut().filter(|last| last["role"] == role) {
            last["parts"].as_array_mut().ok_or_else(unsupported)?.extend(blocks);
        } else { contents.push(json!({"role":role,"parts":blocks})); }
    }
    if contents.is_empty() || !names.is_empty() { return Err(unsupported()); }
    let mut payload = json!({"contents":contents});
    if !system.is_empty() { payload["systemInstruction"] = json!({"parts":system}); }
    let mut config = json!({});
    for (source, target) in [("temperature", "temperature"), ("top_p", "topP"), ("top_k", "topK"), ("max_tokens", "maxOutputTokens"), ("max_completion_tokens", "maxOutputTokens"), ("seed", "seed")] {
        if !body[source].is_null() { config[target] = body[source].clone(); }
    }
    if !body["stop"].is_null() { config["stopSequences"] = if body["stop"].is_string() { json!([body["stop"]]) } else { body["stop"].clone() }; }
    match body["response_format"]["type"].as_str() {
        Some("json_object" | "json_schema") => {
            config["responseMimeType"] = json!("application/json");
            if body["response_format"]["type"] == "json_schema" {
                let schema = body.pointer("/response_format/json_schema/schema").filter(|schema| schema.is_object()).ok_or_else(unsupported)?;
                config["responseJsonSchema"] = schema.clone();
            }
        }
        Some("text") | None => {}
        _ => return Err(unsupported()),
    }
    payload["generationConfig"] = config;
    if let Some(tools) = body["tools"].as_array().filter(|items| !items.is_empty()) {
        let mut functions = Vec::new();
        for tool in tools {
            if tool["type"] != "function" || tool["function"]["name"].as_str().is_none_or(str::is_empty)
                || !tool["function"]["parameters"].is_null() && !tool["function"]["parameters"].is_object() { return Err(unsupported()); }
            let func = &tool["function"];
            let mut declaration = json!({"name":func["name"]});
            if func["description"].is_string() { declaration["description"] = func["description"].clone(); }
            if func["parameters"].is_object() { declaration["parametersJsonSchema"] = func["parameters"].clone(); }
            functions.push(declaration);
        }
        payload["tools"] = json!([{"functionDeclarations":functions}]);
        let choice = &body["tool_choice"];
        payload["toolConfig"]["functionCallingConfig"] = match choice.as_str() {
            Some("none") => json!({"mode":"NONE"}),
            Some("required") => json!({"mode":"ANY"}),
            _ if choice["type"] == "function" && tools.iter().any(|tool| tool["function"]["name"] == choice["function"]["name"]) => json!({"mode":"ANY", "allowedFunctionNames":[choice["function"]["name"]]}),
            _ if choice.is_null() || choice == "auto" => json!({"mode":"AUTO"}),
            _ => return Err(unsupported()),
        };
    } else if !body["tool_choice"].is_null() && !matches!(body["tool_choice"].as_str(), Some("auto" | "none")) {
        return Err(unsupported());
    }
    Ok(payload)
}

pub(super) fn enabled(meter: &Meter, key: &ProviderKey) -> bool {
    key.protocol == Protocol::Gemini || meter.options.profiles.get(&key.id).is_some_and(|profile| profile.gemini)
}

pub(super) fn wire(meter: &Meter, key: &ProviderKey, model: &str, resource: &str, stream: bool, body: &mut AttemptBody<'_>, signatures: Option<Signatures>) -> AppResult<(String, Option<Stream>)> {
    if !enabled(meter, key) { return Ok((crate::upstream::join_endpoint(&key.base_url, resource), None)); }
    if key.protocol.intermediate() != Protocol::OpenaiChat
        || !resource.split('?').next().is_some_and(|path| path.ends_with("/chat/completions")) { return Err(unsupported()); }
    let endpoint = generate_url(key, model, stream)?;
    *body = AttemptBody::Owned(request(body, signatures.as_ref())?);
    Ok((endpoint, Some(Stream { signatures, ..Default::default() })))
}

pub(crate) fn models_url(key: &ProviderKey) -> AppResult<String> {
    let base = key.base_url.trim_end_matches('/');
    if base.contains(['?', '#']) { return Err(unsupported()); }
    let version = if base.ends_with("/v1beta") || base.ends_with("/v1") { "" } else { "/v1beta" };
    Ok(format!("{base}{version}/models"))
}

fn generate_url(key: &ProviderKey, model: &str, stream: bool) -> AppResult<String> {
    let model = model.strip_prefix("models/").unwrap_or(model);
    if model.is_empty() || model.len() > 200 || !model.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte)) { return Err(unsupported()); }
    let method = if stream { "streamGenerateContent?alt=sse" } else { "generateContent" };
    Ok(format!("{}/{model}:{method}", models_url(key)?))
}

pub(crate) fn prepare(key: &ProviderKey, model: &str, body: &mut Value, url: String) -> AppResult<String> {
    if key.protocol != Protocol::Gemini { return Ok(url); }
    *body = request(body, None)?;
    generate_url(key, model, false)
}

pub(crate) fn normalize(key: &ProviderKey, model: &str, body: Value) -> AppResult<Value> {
    if key.protocol != Protocol::Gemini { return Ok(body); }
    Stream::default().convert(&body, model, false)
}

pub(crate) fn normalize_text(key: &ProviderKey, model: &str, raw: String) -> AppResult<String> {
    if key.protocol != Protocol::Gemini { return Ok(raw); }
    Ok(normalize(key, model, serde_json::from_str(&raw).map_err(|_| invalid_reply())?)?.to_string())
}

pub(super) fn headers(builder: reqwest::RequestBuilder, key: &ProviderKey, secret: &str) -> reqwest::RequestBuilder {
    let mut builder = builder.header("x-goog-api-key", secret).header("accept-encoding", "identity");
    for (name, value) in super::custom_headers::headers_for(key) {
        if !name.eq_ignore_ascii_case("x-goog-api-key") { builder = builder.header(name, value); }
    }
    builder
}

#[derive(Default)]
pub(super) struct Stream {
    signatures: Option<Signatures>,
    decoder: Decoder,
    id: String,
    tool_index: usize,
    started: bool,
    done: bool,
    pub(super) declined: bool,
}

impl Stream {
    pub(super) fn incomplete(&self) -> bool { !self.done || self.decoder.pending() || self.decoder.failed }

    fn convert(&mut self, source: &Value, model: &str, streaming: bool) -> AppResult<Value> {
        if declined(source) { self.declined = true; return Err(invalid_reply()); }
        if self.done || source.get("error").is_some() || source["candidates"].as_array().is_some_and(|items| items.len() > 1) { return Err(invalid_reply()); }
        if self.id.is_empty() { self.id = format!("chatcmpl-{}", uuid::Uuid::new_v4().simple()); }
        let candidate = &source["candidates"][0];
        let mut delta = json!({});
        if !self.started { delta["role"] = json!("assistant"); }
        let mut text = String::new();
        let mut calls = Vec::new();
        for part in candidate["content"]["parts"].as_array().into_iter().flatten() {
            if part["thought"] == true { continue; }
            if let Some(value) = part["text"].as_str() { text.push_str(value); }
            if let Some(name) = part["functionCall"]["name"].as_str() {
                let args = part["functionCall"].get("args").cloned().unwrap_or_else(|| json!({}));
                if !args.is_object() { return Err(invalid_reply()); }
                let id = format!("call_{}",uuid::Uuid::new_v4().simple());
                let mut call = json!({"id":id,"type":"function","function":{"name":name,"arguments":args.to_string()}});
                if streaming { call["index"] = json!(self.tool_index); }
                if let Some(signature) = part["thoughtSignature"].as_str() {
                    if let Some(signatures) = &self.signatures { signatures.remember(&id, name, &args, signature); }
                    else { call["extra_content"] = json!({"google":{"thought_signature":signature}}); }
                }
                self.tool_index += 1;
                calls.push(call);
            }
        }
        if !text.is_empty() { delta["content"] = json!(text); self.started = true; }
        if !calls.is_empty() { delta["tool_calls"] = json!(calls); self.started = true; }
        let stop = match candidate["finishReason"].as_str() {
            Some("STOP") if self.tool_index > 0 => json!("tool_calls"),
            Some("STOP") => json!("stop"), Some("MAX_TOKENS") => json!("length"),
            None if streaming && (candidate.is_object() || source["usageMetadata"].is_object()) => Value::Null,
            _ => return Err(invalid_reply()),
        };
        self.done = !stop.is_null();
        if self.done && !self.started { return Err(invalid_reply()); }
        let mut choice = json!({"index":0,"finish_reason":stop});
        choice[if streaming { "delta" } else { "message" }] = delta;
        let mut result = json!({"id":self.id,"object":if streaming {"chat.completion.chunk"} else {"chat.completion"},"model":model,"choices":[choice]});
        if let Some(usage) = crate::upstream::gemini_usage(&source["usageMetadata"]) {
            let input = usage.input + usage.cache_read;
            result["usage"] = json!({"prompt_tokens":input,"completion_tokens":usage.output,"total_tokens":input.saturating_add(usage.output),
                "prompt_tokens_details":{"cached_tokens":usage.cache_read}});
        }
        Ok(result)
    }

    pub fn push(&mut self, chunk: &[u8], model: &str) -> AppResult<Bytes> {
        let events = self.decoder.push(chunk);
        if self.decoder.failed { return Err(invalid_reply()); }
        let mut output = String::new();
        for event in events {
            let chat = self.convert(&event, model, true)?;
            output.push_str(&format!("data: {chat}\n\n"));
            if self.done { output.push_str("data: [DONE]\n\n"); }
        }
        Ok(Bytes::from(output))
    }
}

pub(super) fn reply(mut adapter: Stream, bytes: &Bytes, model: &str, status: &mut reqwest::StatusCode) -> AppResult<Bytes> {
    let value: Value = serde_json::from_slice(bytes).map_err(|_| invalid_reply())?;
    if declined(&value) {
        *status = reqwest::StatusCode::BAD_REQUEST;
        return Ok(Bytes::from_static(br#"{"error":{"code":"content_policy_violation","message":"Gemini declined the request."}}"#));
    }
    Ok(Bytes::from(adapter.convert(&value, model, false)?.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_tools_system_inline_images_and_usage_round_trip() {
        let body = json!({"messages":[{"role":"system","content":"rules"},
            {"role":"user","content":[{"type":"text","text":"do"},{"type":"image_url","image_url":{"url":"data:image/png;base64,eA=="}}]},
            {"role":"assistant","tool_calls":[{"id":"abc","function":{"name":"search","arguments":"{\"q\":1}"}}]},
            {"role":"tool","tool_call_id":"abc","content":"result"}],
            "tools":[{"type":"function","function":{"name":"search","parameters":{"type":"object"}}}],"tool_choice":"required","max_tokens":128});
        let value = request(&body, None).unwrap();
        assert_eq!(value["systemInstruction"]["parts"][0]["text"], "rules");
        assert_eq!(value["contents"][0]["parts"][1]["inlineData"]["data"], "eA==");
        assert_eq!(value["contents"][1]["parts"][0]["functionCall"]["args"]["q"], 1);
        assert_eq!(value["contents"][2]["parts"][0]["functionResponse"]["name"], "search");
        assert_eq!(value["generationConfig"]["maxOutputTokens"], 128);
        assert_eq!(value["toolConfig"]["functionCallingConfig"]["mode"], "ANY");
        let source = json!({"candidates":[{"content":{"parts":[{"thought":true,"text":"hidden"},{"functionCall":{"name":"search","args":{"q":1}},"thoughtSignature":"sig"}]},"finishReason":"STOP"}],
            "usageMetadata":{"promptTokenCount":100,"cachedContentTokenCount":10,"candidatesTokenCount":2,"thoughtsTokenCount":3}});
        let response = Stream::default().convert(&source, "gemini", false).unwrap();
        assert!(!response.to_string().contains("hidden"));
        assert_eq!(response["choices"][0]["finish_reason"], "tool_calls");
        assert_eq!(response["choices"][0]["message"]["tool_calls"][0]["extra_content"]["google"]["thought_signature"], "sig");
        let usage = crate::upstream::extract_usage(&response).unwrap();
        assert_eq!((usage.input, usage.output, usage.cache_read), (90, 5, 10));
    }

    #[test]
    fn refuses_ambiguous_tools_and_never_downgrades_a_required_choice() {
        let body = json!({"messages":[{"role":"user","content":"go"}], "tools":[{"type":"function","function":{"name":"read"}}]});
        for choice in [json!("unknown"), json!({"type":"function","function":{"name":"other"}})] {
            let mut invalid = body.clone();
            invalid["tool_choice"] = choice;
            assert!(request(&invalid, None).is_err());
        }
        let mut invalid = body;
        invalid["messages"].as_array_mut().unwrap().push(json!({"role":"assistant","tool_calls":[{"id":"a","function":{"name":"read","arguments":"{}"}}]}));
        assert!(request(&invalid, None).is_err());
    }

    #[test]
    fn policy_refusal_survives_fragmentation_and_emits_only_a_sanitized_error() {
        for value in [json!({"promptFeedback":{"blockReason":"SAFETY"}}), json!({"candidates":[{"finishReason":"RECITATION"}]})] {
            let mut stream = Stream::default();
            let wire = format!("data: {value}\n\n");
            assert!(stream.push(&wire.as_bytes()[..12], "model").unwrap().is_empty());
            assert!(stream.push(&wire.as_bytes()[12..], "model").is_err());
            assert!(stream.declined);
        }
        for protocol in [Protocol::OpenaiChat, Protocol::Anthropic, Protocol::OpenaiResponses] {
            let frame = refusal_frame(protocol);
            let mut monitor = crate::upstream::sse_frames::Monitor::new(protocol);
            monitor.push(&frame);
            assert!(monitor.explicit_error());
        }
    }

    #[test]
    fn malformed_or_blocked_replies_never_become_success() {
        let mut status = reqwest::StatusCode::OK;
        let bytes = reply(Stream::default(), &Bytes::from_static(br#"{"promptFeedback":{"blockReason":"SAFETY"}}"#), "model", &mut status).unwrap();
        assert!(super::super::soft_error::policy_rejection(status.as_u16(), &bytes).is_some());
        for value in [json!({}), json!({"promptFeedback":{"blockReason":"SAFETY"}}), json!({"candidates":[{"finishReason":"STOP"}]}), json!({"error":{"message":"error"}})] {
            assert!(Stream::default().convert(&value, "model", false).is_err());
        }
        let body = json!({"messages":[{"role":"user","content":[{"type":"image_url","image_url":{"url":"https://example.org/image"}}]}]});
        assert!(request(&body, None).is_err());
    }
}
