use super::{config::{AffinityMode, CategoryPolicy, PrivacyMode}, dispatch::{Effect, Extension, Meter, Options, Profile, Strategy}, runtime::Runtime, Store};
use crate::{model::{CategoryType, Protocol, ProviderKey, TokenUsage}, proxy::ProxyManager};
use http_body_util::{BodyExt, Full};
use hyper::{Request, Response, body::Incoming, service::service_fn};
use hyper_util::rt::TokioIo;
use serde_json::{json, Value};
use std::sync::Arc;

const CATEGORY: CategoryType = CategoryType::ClaudeCli;
fn key(name: &str) -> ProviderKey {
    ProviderKey { id: name.into(), enabled: true, category_id: CATEGORY, protocol: Protocol::OpenaiChat, ..Default::default() }
}

fn options() -> Options {
    let now = super::insights::now_ms();
    let mut options = Options { strategy: Strategy::Smart, sessions: true, ..Default::default() };
    for (id, hours) in [("later", 12), ("soon", 2)] {
        options.profiles.insert(id.into(), Profile { capacity: 2000, hours: 24, reset_at: now + hours * 3_600_000, ..Default::default() });
    }
    options
}

#[test]
fn quota_sort_exhaustion_missing_profile_and_extension_boundaries() {
    let temp = tempfile::tempdir().unwrap();
    let store = Store::new_at(temp.path().join("config.json"), temp.path().join("secrets.enc")).unwrap();
    let mut meter = Meter { options: options(), ..Default::default() };
    store.upsert_key(key("soon")).unwrap();
    let first = |meter: &Meter| {
        let mut keys = vec![key("later"), key("soon")];
        meter.rank(&store, "m", &mut keys);
        keys.remove(0).id
    };
    assert_eq!(first(&meter), "soon");
    meter.options.strategy = Strategy::Pace;
    assert_eq!(first(&meter), "soon");
    meter.settle(&store, CATEGORY, "soon", "m", Some(TokenUsage { input: 1500, cache_read: 500, ..Default::default() }));
    assert_eq!(first(&meter), "later");
    meter.options.strategy = Strategy::Smart;
    meter.options.extensions.push(Extension { id: "rank".into(), enabled: true, key_id: "soon".into(), model_prefix: "m".into(), effect: Effect::Prefer });
    assert_eq!(first(&meter), "later");
    meter.options.strategy = Strategy::Order;
    assert_eq!(first(&meter), "soon");
    meter.options.extensions.clear();
    meter.options.strategy = Strategy::Smart;
    meter.options.profiles.remove("later");
    assert_eq!(first(&meter), "later");
    meter.options.strategy = Strategy::Rotate;
    meter.turn = Some("one".into());
    assert_eq!(first(&meter), "later");
    assert_eq!(first(&meter), "later");
    meter.turn = Some("two".into());
    assert_eq!(first(&meter), "soon");
    let profile = meter.options.profiles.get_mut("soon").unwrap();
    profile.hours = 0;
    assert!(meter.options.validate().is_err());
}

#[test]
fn native_failed_attempt_counts_cached_and_thinking_tokens_once_without_a_session() {
    let root = tempfile::tempdir().unwrap();
    let store = Store::new_at(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
    let provider = ProviderKey { protocol: Protocol::Gemini, ..key("soon") };
    store.upsert_key(provider.clone()).unwrap();
    let meter = Meter { options: Options { sessions: false, ..options() }, ..Default::default() };
    let error = json!({"error":{"code":429}, "usageMetadata":{
        "promptTokenCount":100, "cachedContentTokenCount":70, "candidatesTokenCount":5, "thoughtsTokenCount":6
    }});
    meter.failed_usage(&store, &provider, "model", &error.to_string());
    let windows = store.routing_runtime.insights.windows_for(&[provider]);
    assert_eq!(windows["soon"].used, 111);
    assert_eq!(windows["soon"].samples, 1);
}

#[test]
fn usage_is_scoped_to_client_and_dynamic_prefers_health_before_reset_time() {
    let root = tempfile::tempdir().unwrap();
    let store = Store::new_at(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
    let mut meter = Meter { options: options(), ..Default::default() };
    let mut keys = [key("later"), key("soon")];
    meter.options.strategy = Strategy::Usage;
    let usage = Some(TokenUsage { input: 20, output: 10, ..Default::default() });
    store.append_event_full(CategoryType::Codex, "route", Some("later"), "foreign", None, None, usage);
    meter.rank(&store, "model", &mut keys);
    assert_eq!(keys[0].id, "later");
    store.append_event_full(CATEGORY, "route", Some("later"), "local", None, None, usage);
    meter.rank(&store, "model", &mut keys);
    assert_eq!(keys[0].id, "soon");
    keys[0].health.fail_count = 1;
    meter.options.strategy = Strategy::Dynamic;
    meter.rank(&store, "model", &mut keys);
    assert_eq!(keys[0].id, "later");
    keys[1].health.fail_count = 0;
    meter.rank(&store, "model", &mut keys);
    assert_eq!(keys[0].id, "soon");
}

#[test]
fn native_profiles_require_matching_chat_keys_and_never_survive_key_deletion() {
    let root = tempfile::tempdir().unwrap();
    let store = Store::new_at(root.path().join("config.json"), root.path().join("secrets.enc")).unwrap();
    let mut policy = CategoryPolicy::default();
    policy.advanced.profiles.insert("native".into(), Profile { gemini: true, ..Default::default() });
    policy.advanced.extensions.push(Extension { id: "watch".into(), key_id: "native".into(), model_prefix: String::new(), effect: Effect::Observe, enabled: true });
    for candidate in [ProviderKey { category_id: CategoryType::Codex, ..key("native") }, ProviderKey { protocol: Protocol::Anthropic, ..key("native") }] {
        assert!(policy.advanced.validate_targets(&[candidate], CATEGORY).is_err());
    }
    store.upsert_key(key("native")).unwrap();
    super::save_policy(&store, CATEGORY, policy.clone(), None, 0).unwrap();
    let meter = Meter { session: Some("digest".into()), options: policy.advanced.clone(), ..Default::default() };
    meter.settle(&store, CATEGORY, "native", "test", None);
    assert!(store.routing_runtime.insights.flush());
    store.delete_key("native").unwrap();
    meter.settle(&store, CATEGORY, "native", "test", None);
    assert!(store.routing_runtime.insights.flush());
    let raw = std::fs::read_to_string(root.path().join("routing-insights.json")).unwrap();
    assert!(!raw.contains("digest") && !raw.contains("native"));
    let settings = super::settings(&store).unwrap();
    assert!(settings.categories[&CATEGORY].advanced.is_default());
    assert_eq!(settings.revision, 2);
    assert!(super::save_policy(&store, CATEGORY, policy, None, 1).is_err());
}

#[test]
fn cache_restart_checks_identity_expiry_failure_and_user_clear() {
    let temp = tempfile::tempdir().unwrap();
    let config = temp.path().join("config.json");
    let runtime = Runtime::open(&config);
    let begin = |runtime: &Runtime, id: &str| {
        let mut lease = runtime.begin(CATEGORY, "session", "turn", 1, "fingerprint", AffinityMode::Cache).unwrap();
        lease.durable = Some(id.into());
        lease.cache_profiles.insert("key".into(), Profile { cache_minutes: 30, infer_write: true, ..Default::default() });
        runtime.restore_cache(&lease);
        lease
    };
    let lease = begin(&runtime, "provider");
    runtime.served(&lease, "key", "model");
    runtime.record_cache_usage(&lease, &TokenUsage { input: 1500, ..Default::default() });
    assert!(runtime.cache_binding_is_warm(&lease));
    let stored = runtime.insights.restore("session", CATEGORY, "provider").unwrap();
    assert!(stored.expires > super::insights::now_ms() + 1_700_000);
    assert!(runtime.insights.flush());
    let changed = Runtime::open(&config);
    assert!(!changed.cache_binding_is_warm(&begin(&changed, "changed")));
    let restarted = Runtime::open(&config);
    let after = begin(&restarted, "provider");
    assert!(restarted.cache_binding_is_warm(&after));
    restarted.served(&after, "key", "model");
    restarted.failed(&after);
    assert!(restarted.insights.restore("session", CATEGORY, "provider").is_none());
    restarted.insights.remember("session", Some(stored));
    restarted.reset(CATEGORY);
    assert!(restarted.insights.flush());
    let cleared = Runtime::open(&config);
    assert!(!cleared.cache_binding_is_warm(&begin(&cleared, "provider")));
}

#[tokio::test]
async fn proxy_restart_keeps_warm_cache_until_explicit_reset() {
    let root = tempfile::tempdir().unwrap();
    let config = root.path().join("config.json");
    let store = Arc::new(Store::new_at(config.clone(), root.path().join("secrets.enc")).unwrap());
    store.set_proxy_port(CATEGORY, 0).unwrap();
    let proxy = ProxyManager::new(store.clone());
    let runtime = &store.routing_runtime;
    proxy.start(CATEGORY).await.unwrap();
    let mut lease = runtime.begin(CATEGORY, "session", "turn", 1, "fingerprint", AffinityMode::Cache).unwrap();
    lease.durable = Some("provider".into());
    runtime.served(&lease, "key", "model");
    runtime.record_cache_usage(&lease, &TokenUsage { cache_read: 1500, ..Default::default() });
    proxy.restart(CATEGORY).await.unwrap();
    assert!(runtime.state(&lease).is_none());
    assert!(runtime.insights.restore("session", CATEGORY, "provider").is_some());
    assert!(runtime.insights.restore("session", CategoryType::Codex, "provider").is_none());
    runtime.reset(CATEGORY);
    runtime.record_cache_usage(&lease, &TokenUsage { cache_read: 1500, ..Default::default() });
    assert!(runtime.insights.flush());
    assert!(Runtime::open(&config).insights.restore("session", CATEGORY, "provider").is_none());
    proxy.stop_all();
}

#[tokio::test]
async fn gemini_with_proxy_masks_contacts_restores_text_and_settles_each_response_once() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            tokio::spawn(async move {
                let service = service_fn(|request: Request<Incoming>| async move {
                    let streaming = request.uri().path().ends_with(":streamGenerateContent");
                    assert!(request.uri().path().starts_with("/v1beta/models/gemini-test:"));
                    assert_eq!(request.headers()["x-goog-api-key"], "dummy");
                    assert!(!request.headers().contains_key("authorization"));
                    let data = request.collect().await.unwrap().to_bytes();
                    let body: Value = serde_json::from_slice(&data).unwrap();
                    let text = body["contents"][0]["parts"][0]["text"].as_str().unwrap();
                    assert!(text.contains("SRCONTACT"));
                    assert!(!text.contains("example.org"));
                    if text.starts_with("partial ") || text.starts_with("unmetered ") {
                        let mut response = json!({"candidates":[{"content":{"parts":[{"text":"answer"}]}}]});
                        if text.starts_with("unmetered ") { response["candidates"][0]["finishReason"] = json!("STOP"); }
                        return Ok(Response::builder().header("content-type", "text/event-stream").body(Full::new(bytes::Bytes::from(format!("data: {response}\n\n")))).unwrap());
                    }
                    if text.starts_with("refuse ") {
                        let refusal = json!({"promptFeedback":{"blockReason":"SAFETY"}});
                        let (mime, data) = if streaming { ("text/event-stream", format!("data: {refusal}\n\n")) } else { ("application/json", refusal.to_string()) };
                        return Ok(Response::builder().header("content-type", mime).body(Full::new(bytes::Bytes::from(data))).unwrap());
                    }
                    let response = json!({"candidates":[{"content":{"parts":[{"text":text}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":80,"cachedContentTokenCount":50,"candidatesTokenCount":7}});
                    let (mime, data) = if streaming {
                        let first = json!({"candidates":[{"content":{"parts":[{"text":&text[..9]}]}}]});
                        let mut last = response.clone();
                        last["candidates"][0]["content"]["parts"][0]["text"] = json!(&text[9..]);
                        ("text/event-stream", format!("data: {first}\n\ndata: {last}\n\n"))
                    } else { ("application/json", response.to_string()) };
                    Ok::<_, std::convert::Infallible>(Response::builder().header("content-type", mime).body(Full::new(bytes::Bytes::from(data))).unwrap())
                });
                let _ = hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service).await;
            });
        }
    });
    let temp = tempfile::tempdir().unwrap();
    let store = Arc::new(Store::credential_fixture(temp.path().join("config.json"), temp.path().join("secrets.enc")).unwrap());
    let mut provider = key("gemini-test-key");
    provider.protocol = Protocol::Gemini;
    provider.base_url = url;
    provider.default_model = Some("gemini-test".into());
    store.upsert_key(provider.clone()).unwrap();
    store.secrets.write().set(&provider.id, "dummy").unwrap();
    let mut policy = CategoryPolicy::default();
    policy.privacy.mode = PrivacyMode::Redact;
    policy.privacy.emails = true;
    policy.advanced.restore_contacts = true;
    policy.advanced.sessions = true;
    policy.advanced.profiles.insert(provider.id.clone(), Profile { hours: 24, capacity: 9999, ..Default::default() });
    super::save_policy(&store, CATEGORY, policy, None, 0).unwrap();
    store.set_proxy_port(CATEGORY, 0).unwrap();
    let proxy = ProxyManager::new(store.clone());
    let port = proxy.start(CATEGORY).await.unwrap();
    let client = reqwest::Client::builder().no_proxy().timeout(std::time::Duration::from_secs(8)).build().unwrap();
    for stream in [false, true] {
        let response = client.post(format!("http://127.0.0.1:{port}/v1/chat/completions")).header("x-synaroute-session-id", "test-session-id")
            .json(&json!({"model":"gemini-test","stream":stream,"messages":[{"role":"user","content":"mail user@example.org"}]})).send().await.unwrap();
        let status = response.status();
        let text = response.text().await.unwrap();
        assert!(status.is_success(), "{status}: {text}");
        assert!(text.contains("mail user@example.org"), "{text}");
        if stream { assert_eq!(text.matches("[DONE]").count(), 1); }
    }
    for stream in [false, true] {
        let response = client.post(format!("http://127.0.0.1:{port}/v1/chat/completions")).header("x-synaroute-session-id", "test-session-id")
            .json(&json!({"model":"gemini-test","stream":stream,"messages":[{"role":"user","content":"refuse user@example.org"}]})).send().await.unwrap();
        assert_eq!(response.status().as_u16(), if stream { 200 } else { 400 });
        let body = response.text().await.unwrap();
        assert!(body.contains("Gemini declined") && !body.contains("example.org"), "{body}");
        assert_eq!(store.get_key(&provider.id).unwrap().health.fail_count, 0);
    }
    for prompt in ["unmetered", "partial"] {
        let response = client.post(format!("http://127.0.0.1:{port}/v1/chat/completions")).header("x-synaroute-session-id", "test-session-id")
            .json(&json!({"model":"gemini-test","stream":true,"messages":[{"role":"user","content":format!("{prompt} user@example.org")}]})).send().await.unwrap();
        let text = response.text().await.unwrap();
        assert_eq!(text.contains("[DONE]"), prompt == "unmetered", "{text}");
        assert_eq!(text.contains("api_error"), prompt == "partial", "{text}");
    }
    store.flush_usage_if_dirty();
    let raw = std::fs::read_to_string(temp.path().join("routing-insights.json")).unwrap();
    assert!(!raw.contains("example.org") && !raw.contains("test-session-id") && !raw.contains("dummy"));
    let report = &serde_json::from_str::<Value>(&raw).unwrap()["report"];
    let rows = report["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    let sum = |field: &str| rows.iter().map(|row| row[field].as_u64().unwrap()).sum::<u64>();
    assert_eq!(sum("requests"), 4);
    assert_eq!(sum("missing"), 2);
    assert_eq!(sum("interrupted"), 1);
    assert_eq!(sum("cancelled"), 0);
    assert_eq!(rows.iter().find(|row| row["requests"] == 2).unwrap()["usage"]["cacheRead"], 100);
    assert_eq!(report["windows"]["gemini-test-key"]["used"], 174);
    proxy.stop_all();
    task.abort();
}

#[tokio::test]
async fn gemini_aggregation_round_trips_function_signatures_without_hidden_text() {
    use crate::upstream::{MultimodalPrompt, ToolDef, ToolResultMsg, ToolSession, TurnOutcome, TurnParams};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let provider = ProviderKey { protocol: Protocol::Gemini, base_url: format!("http://{}/v1beta", listener.local_addr().unwrap()), ..key("native-tool") };
    let task = tokio::spawn(async move {
        for turn in 0..2 {
            let (socket, _) = listener.accept().await.unwrap();
            let service = service_fn(move |request: Request<Incoming>| async move {
                assert_eq!(request.uri().path(), "/v1beta/models/gemini-test:generateContent");
                assert_eq!(request.headers()["x-goog-api-key"], "dummy");
                let data = request.collect().await.unwrap().to_bytes();
                let body: Value = serde_json::from_slice(&data).unwrap();
                assert_eq!(body["tools"][0]["functionDeclarations"][0]["name"], "weather");
                let parts = if turn == 0 {
                    json!([{"thought":true,"text":"hidden"},{"functionCall":{"name":"weather","args":{"city":"A"}},"thoughtSignature":"test-signature"}])
                } else {
                    assert!(!body.to_string().contains("hidden"));
                    assert_eq!(body["contents"][1]["parts"][0]["thoughtSignature"], "test-signature");
                    assert_eq!(body["contents"][2]["parts"][0]["functionResponse"]["response"]["result"], "sunny");
                    json!([{"text":"done"}])
                };
                let response = json!({"candidates":[{"content":{"parts":parts},"finishReason":"STOP"}]});
                Ok::<_, std::convert::Infallible>(Response::builder().header("connection", "close").body(Full::new(bytes::Bytes::from(response.to_string()))).unwrap())
            });
            hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service).await.unwrap();
        }
    });
    let mut session = ToolSession::new(provider.protocol, &MultimodalPrompt::from_text("weather"));
    let params = TurnParams { key: &provider, secret: "dummy", model: "gemini-test", max_tokens: None, retry: false, request_timeout: std::time::Duration::from_secs(5) };
    let tools = [ToolDef { name: "weather".into(), description: "weather".into(), input_schema: json!({"type":"object","properties":{"city":{"type":"string"}}}) }];
    let TurnOutcome::ToolCalls { calls, .. } = session.turn(&params, &tools).await.unwrap() else { panic!("missing function call"); };
    assert_eq!(calls[0].args["city"], "A");
    session.push_tool_results(&[ToolResultMsg { id: calls[0].id.clone(), content: "sunny".into(), is_error: false }]);
    assert_eq!(session.turn(&params, &tools).await.unwrap(), TurnOutcome::Text("done".into()));
    task.await.unwrap();
}
