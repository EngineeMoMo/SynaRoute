use crate::{model::{CategoryType, Protocol, ProviderKey}, proxy::ProxyManager, store::{routing::{self, config::{AffinityMode, CategoryPolicy}}, Store}};
use bytes::Bytes;
use http_body_util::{BodyExt, Full};
use hyper::{body::Incoming, service::service_fn, Request, Response};
use hyper_util::rt::TokioIo;
use serde_json::{json, Value};
use std::{sync::Arc, time::Duration};

async fn native_pair(listener: tokio::net::TcpListener) {
    for turn in 0..2 {
        let (socket, _) = listener.accept().await.unwrap();
        let service = service_fn(move |request: Request<Incoming>| async move {
            let stream = request.uri().path().ends_with(":streamGenerateContent");
            let data = request.collect().await.unwrap().to_bytes();
            let body: Value = serde_json::from_slice(&data).unwrap();
            let parts = if turn == 0 {
                json!([{"functionCall":{"name":"weather","args":{"city":"A"}},"thoughtSignature":"fixture-signature"}])
            } else {
                let call = &body["contents"][1]["parts"][0];
                assert_eq!(call["functionCall"]["args"]["city"], "A");
                assert_eq!(call["thoughtSignature"], "fixture-signature");
                assert_eq!(body["contents"][2]["parts"][0]["functionResponse"]["response"]["result"], "sunny");
                json!([{"text":"done"}])
            };
            let response = json!({"candidates":[{"content":{"parts":parts},"finishReason":"STOP"}],
                "usageMetadata":{"promptTokenCount":2000,"cachedContentTokenCount":1500,"candidatesTokenCount":7}});
            let (mime, data) = if stream { ("text/event-stream", format!("data: {response}\n\n")) }
                else { ("application/json", response.to_string()) };
            Ok::<_, std::convert::Infallible>(Response::builder().header("connection", "close").header("content-type", mime)
                .body(Full::new(Bytes::from(data))).unwrap())
        });
        hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service).await.unwrap();
    }
}

fn tool_item(data: &str, responses: bool, stream: bool) -> Value {
    assert!(!data.contains("fixture-signature"));
    if !stream {
        let response: Value = serde_json::from_str(data).unwrap();
        return response[if responses { "output" } else { "content" }][0].clone();
    }
    let events: Vec<Value> = data.lines().filter_map(|line| serde_json::from_str(line.strip_prefix("data: ")?).ok()).collect();
    if responses {
        return events.iter().find(|event| event["type"] == "response.output_item.done" && event["item"]["type"] == "function_call")
            .unwrap_or_else(|| panic!("missing Responses tool: {data}"))["item"].clone();
    }
    let mut tool = events.iter().find(|event| event["content_block"]["type"] == "tool_use")
        .unwrap_or_else(|| panic!("missing Anthropic tool: {data}"))["content_block"].clone();
    let args: String = events.iter().filter_map(|event| event["delta"]["partial_json"].as_str()).collect();
    if !args.is_empty() { tool["input"] = serde_json::from_str(&args).unwrap(); }
    tool
}

#[tokio::test]
async fn cross_protocol_gemini_tools_replay_signatures_and_preserve_native_cache_usage() {
    for (category, responses) in [(CategoryType::Codex, true), (CategoryType::ClaudeCli, false)] {
        for stream in [false, true] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let provider = ProviderKey { id: uuid::Uuid::new_v4().to_string(), enabled: true, protocol: Protocol::Gemini,
                category_id: category, base_url: format!("http://{}", listener.local_addr().unwrap()), default_model: Some("gemini-test".into()), ..Default::default() };
            let task = tokio::spawn(native_pair(listener));
            let root = tempfile::tempdir().unwrap();
            let store = Arc::new(Store::credential_fixture(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap());
            let mut settings = store.get_settings();
            settings.request_log_enabled = true;
            store.save_settings(crate::model::UserPrefs::from(&settings)).unwrap();
            store.upsert_key(provider.clone()).unwrap();
            store.secrets.write().set(&provider.id, "fixture-key").unwrap();
            if !stream {
                let mut policy = CategoryPolicy { affinity: AffinityMode::Cache, ..Default::default() };
                policy.advanced.sessions = true;
                routing::save_policy(&store, category, policy, None, 0).unwrap();
            }
            store.set_proxy_port(category, 0).unwrap();
            let proxy = ProxyManager::new(store.clone());
            let port = proxy.start(category).await.unwrap();
            let client = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(6)).build().unwrap();
            let path = if responses { "responses" } else { "messages" };
            let send = |body: &Value| {
                let mut request = client.post(format!("http://127.0.0.1:{port}/v1/{path}"));
                if !stream { request = request.header(if responses { "thread-id" } else { "x-claude-code-session-id" }, "fixture-session"); }
                request.json(body).send()
            };
            let user = json!({"role":"user","content":"weather"});
            let mut body = if responses {
                json!({"model":"gemini-test","stream":stream,"input":[user],"tools":[{"type":"function","name":"weather","parameters":{"type":"object"}}]})
            } else {
                json!({"model":"gemini-test","stream":stream,"max_tokens":100,"messages":[user],"tools":[{"name":"weather","input_schema":{"type":"object"}}]})
            };
            let first = send(&body).await.unwrap().error_for_status().unwrap().text().await.unwrap();
            let tool = tool_item(&first, responses, stream);
            assert_eq!(tool["name"], "weather", "{first}");
            body["stream"] = json!(false);
            if responses {
                body["input"] = json!([user, tool, {"type":"function_call_output","call_id":tool["call_id"],"output":"sunny"}]);
            } else {
                body["messages"] = json!([user, {"role":"assistant","content":[tool]},
                    {"role":"user","content":[{"type":"tool_result","tool_use_id":tool["id"],"content":"sunny"}]}]);
            }
            let second = send(&body).await.unwrap().error_for_status().unwrap().text().await.unwrap();
            assert!(second.contains("done"), "{second}");
            task.await.unwrap();
            let traces: Vec<_> = store.list_all_events().iter().filter_map(|event| store.event_trace(&event.id)).collect();
            assert!(traces.iter().any(|trace| trace.request_body.contains("thoughtSignature")));
            assert!(traces.iter().all(|trace| !trace.request_body.contains("fixture-signature") && !trace.response_body.contains("fixture-signature")));
            if !stream {
                assert!(store.routing_runtime.insights.flush());
                let raw = std::fs::read_to_string(root.path().join("routing-insights.json")).unwrap();
                assert!(!raw.contains("fixture-signature"));
                let ledger: Value = serde_json::from_str(&raw).unwrap();
                let bill = &ledger["report"]["rows"][0];
                assert_eq!(bill["requests"], 2);
                assert_eq!(bill["usage"]["cacheRead"], 3000);
                assert_eq!(bill["usage"]["input"], 1000);
                let sessions = store.routing_runtime.sessions.lock();
                let binding = sessions.values().next().unwrap().binding.as_ref().unwrap();
                assert_eq!(binding.cache_tokens, 1500);
                assert!(binding.cache_until.is_some());
            }
            proxy.stop_all();
        }
    }
}
