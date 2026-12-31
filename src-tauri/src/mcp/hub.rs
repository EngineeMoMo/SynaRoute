use crate::{model::CategoryType, store::{Store, routing::library::{identifier, Server}}};
use serde_json::{json, Value};
use std::time::Duration;
use std::{collections::BTreeMap, sync::Arc, time::Instant};
use parking_lot::Mutex;

pub(super) const METHOD_ERROR: &str = "MCP method returned an error";

#[derive(Default, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    calls: u64,
    successes: u64,
    active: usize,
    total_ms: u64,
    last_error: Option<&'static str>,
    error_at: Option<i64>,
    last_at: i64,
    changed: bool,
    #[serde(skip)]
    tools: Option<Vec<String>>,
}

#[derive(Default)]
pub(super) struct Metrics(Mutex<BTreeMap<String, Arc<Mutex<Stats>>>>);

impl Metrics {
    pub(super) fn reset(&self) { self.0.lock().clear(); }
    fn service(&self, name: &str) -> Arc<Mutex<Stats>> {
        self.0.lock().entry(name.into()).or_default().clone()
    }
    fn begin(&self, server: &Server) -> Result<Observation> {
        let stats = self.service(&server.name);
        let mut data = stats.lock();
        if data.active >= server.limits.parallel { return Err("MCP service concurrency limit reached"); }
        data.active += 1;
        drop(data);
        Ok(Observation { stats, start: Instant::now(), error: Some("Cancelled") })
    }
}

struct Observation { stats: Arc<Mutex<Stats>>, start: Instant, error: Option<&'static str> }

impl Drop for Observation {
    fn drop(&mut self) {
        let mut stats = self.stats.lock();
        stats.active = stats.active.saturating_sub(1);
        stats.calls = stats.calls.saturating_add(1);
        stats.total_ms = stats.total_ms.saturating_add(self.start.elapsed().as_millis() as u64);
        stats.last_at = jiff::Timestamp::now().as_millisecond();
        if let Some(error) = self.error { stats.last_error = Some(error); stats.error_at = Some(stats.last_at); }
        else { stats.successes = stats.successes.saturating_add(1); }
    }
}

#[tauri::command]
pub fn agent_service_stats(state: tauri::State<'_, crate::AppState>) -> BTreeMap<String, Stats> {
    state.store.routing_runtime.library.processes.metrics.0.lock().iter().map(|(name, stats)| (name.clone(), stats.lock().clone())).collect()
}

#[cfg(test)]
async fn approve(_: CategoryType, _: &Server, _: &str) -> Result<()> { Err("Desktop approval required") }

#[cfg(not(test))]
async fn approve(category: CategoryType, server: &Server, tool: &str) -> Result<()> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    static CONFIRM: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _lock = CONFIRM.try_lock().map_err(|_| "Another approval is pending")?;
    let app = crate::events::app_handle().ok_or("Desktop approval required")?;
    let (send, receive) = tokio::sync::oneshot::channel();
    app.dialog().message(format!("允许此次工具调用？/ Allow this call?\n{} · {} / {tool}\n客户端标签不代表已验证身份。Client label is not verified.", category.as_str(), server.name))
        .buttons(MessageDialogButtons::OkCancel).show(move |accepted| { let _ = send.send(accepted); });
    if receive.await.unwrap_or(false) { Ok(()) } else { Err("User denied MCP call") }
}

pub(super) const VERSION: &str = "2025-06-18";
pub(super) const LIMIT: usize = 512 * 1024;
static CALLS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(8);
type Result<T> = std::result::Result<T, &'static str>;

pub(super) fn schema() -> Value {
    json!({"tools":[super::tool_schema(),
        {"name":"synaroute_find_tools","description":"Discover approved local MCP tools. Omit server for a list, or provide a server name for input schemas.",
         "inputSchema":{"type":"object","properties":{"server":{"type":"string"},"query":{"type":"string"}},"additionalProperties":false}},
        {"name":"synaroute_call_tool","description":"Call one explicitly allowed tool on a local MCP server.",
         "inputSchema":{"type":"object","required":["server","tool","arguments"],"properties":{"server":{"type":"string"},"tool":{"type":"string"},"arguments":{"type":"object"}},"additionalProperties":false}}
    ]})
}

fn content(body: Value) -> Value { json!({"content":[{"type":"text","text":body.to_string()}]}) }

struct Session<'a> {
    local: Option<super::managed::Sender>,
    client: reqwest::Client,
    endpoint: &'a str,
    session: Option<reqwest::header::HeaderValue>,
    version: String,
}

impl<'a> Session<'a> {
    async fn open(store: &Store, server: &'a Server) -> Result<Self> {
        server.validate().map_err(|_| "Invalid MCP endpoint")?;
        let client = reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(2)).build().map_err(|_| "Cannot start local MCP client")?;
        let mut session = Self { client, endpoint: &server.url, session: None, version: VERSION.into(), local: None };
        if server.url == "stdio" {
            session.local = Some(store.routing_runtime.library.processes.sender(server)?);
            return Ok(session);
        }
        let result = session.send(1, "initialize", json!({"protocolVersion":VERSION,"capabilities":{},"clientInfo":{"name":"SynaRoute","version":env!("CARGO_PKG_VERSION")}})).await?;
        let version = result["protocolVersion"].as_str().filter(|value| matches!(*value, "2025-03-26" | VERSION)).ok_or("Unsupported MCP protocol")?;
        session.version = version.to_owned();
        session.send(0, "notifications/initialized", json!({})).await?;
        Ok(session)
    }

    async fn send(&mut self, id: u32, method: &str, params: Value) -> Result<Value> {
        if let Some(local) = &self.local { return super::managed::request(local, method, params).await; }
        let mut message = json!({"jsonrpc":"2.0","method":method,"params":params});
        if id != 0 { message["id"] = json!(id); }
        let bytes = serde_json::to_vec(&message).map_err(|_| "Invalid MCP input")?;
        if bytes.len() > LIMIT { return Err("MCP input exceeded 512 KiB"); }
        let mut request = self.client.post(self.endpoint).header("Accept","application/json, text/event-stream")
            .header("Content-Type", "application/json").body(bytes);
        if id != 1 { request = request.header("MCP-Protocol-Version", &self.version); }
        if let Some(session) = &self.session { request = request.header("Mcp-Session-Id", session); }
        let mut response = request.send().await.map_err(|_| "MCP service unavailable")?;
        if !response.status().is_success() { return Err("MCP service rejected request"); }
        if id == 0 { return Ok(Value::Null); }
        if id == 1 { self.session = response.headers().get("mcp-session-id").cloned(); }
        let is_sse = response.headers().get("content-type").and_then(|header| header.to_str().ok()).is_some_and(|text| text.starts_with("text/event-stream"));
        let mut decoder = crate::upstream::sse_frames::Decoder::default();
        let mut body = Vec::new();
        let mut length = 0;
        while let Some(chunk) = response.chunk().await.map_err(|_| "MCP response interrupted")? {
            length += chunk.len();
            if length > LIMIT { return Err("MCP response exceeded 512 KiB"); }
            if is_sse {
                for event in decoder.push(&chunk) {
                    if event["id"] == id { return result(event, id); }
                }
                if decoder.failed { return Err("Invalid MCP event stream"); }
            } else { body.extend_from_slice(&chunk); }
        }
        result(serde_json::from_slice(&body).map_err(|_| "Invalid MCP response")?, id)
    }

    async fn tools(&mut self, mut accept: impl FnMut(&str, &Value) -> Result<()>) -> Result<()> {
        let mut params = json!({});
        let mut seen = std::collections::HashSet::new();
        for page in 0..8 {
            let list = self.send(2 + page, "tools/list", params).await?;
            for item in list["tools"].as_array().ok_or("Invalid MCP tools list")? {
                let Some(name) = item["name"].as_str() else { continue; };
                if identifier(name) && !name.starts_with("synaroute_") && seen.insert(name.to_owned()) {
                    accept(name, item)?;
                }
            }
            let Some(cursor) = list["nextCursor"].as_str().filter(|cursor| !cursor.is_empty()) else { break; };
            params = json!({"cursor":cursor});
        }
        Ok(())
    }

    async fn close(self) {
        if let Some(id) = self.session {
            let _ = self.client.delete(self.endpoint).header("Mcp-Session-Id", id).header("MCP-Protocol-Version", self.version)
                .timeout(Duration::from_millis(500)).send().await;
        }
    }
}

pub(super) fn result(mut message: Value, id: u32) -> Result<Value> {
    if message["id"] != id || message["jsonrpc"] != "2.0" { return Err("Unexpected MCP reply"); }
    if message.get("result").is_none() && message["error"]["code"].is_i64() && message["error"]["message"].is_string() { return Err(METHOD_ERROR); }
    if !message["result"].is_object() || message.get("error").is_some() { return Err("Invalid MCP result"); }
    Ok(message["result"].take())
}

fn search(items: &[Server], query: &str) -> Value {
    let names: Vec<_> = items.iter().flat_map(|item| item.tools.iter().filter(|tool| tool.to_ascii_lowercase().contains(query))
        .map(|tool| json!({"server":item.name,"tool":tool}))).collect();
    content(json!(names))
}

#[tauri::command]
pub async fn probe_agent_server(state: tauri::State<'_, crate::AppState>, name: String, revision: u64) -> std::result::Result<Vec<String>, String> {
    let library = &state.store.routing_runtime.library;
    let server = library.server(&name, revision).map_err(|error| error.to_string())?;
    tokio::time::timeout(Duration::from_secs(8), async {
        let _permit = CALLS.try_acquire().map_err(|_| "Too many MCP calls")?;
        let mut session = Session::open(&state.store, &server).await?;
        let mut tools = Vec::new();
        let response = session.tools(|name, _| {
            if tools.len() < 128 { tools.push(name.to_owned()); }
            Ok(())
        }).await;
        session.close().await;
        response?;
        library.server(&name, revision).map_err(|_| "Settings changed; reload before probing")?;
        let stats = library.processes.metrics.service(&name);
        let mut stats = stats.lock();
        let mut sorted = tools.clone();
        sorted.sort_unstable();
        stats.changed = stats.tools.as_ref().is_some_and(|old| *old != sorted) || server.tools.iter().any(|tool| !sorted.contains(tool));
        stats.tools = Some(sorted);
        Ok::<_, &'static str>(tools)
    }).await.map_err(|_| "MCP probe timed out")?.map_err(str::to_owned)
}

async fn run(store: &Store, category: CategoryType, server: &Server, tool: Option<&str>, query: &str, args: &Value) -> Result<Value> {
    let _permit = CALLS.try_acquire().map_err(|_| "Too many MCP calls")?;
    if let Some(tool) = tool.filter(|_| server.limits.confirm) {
        approve(category, server, tool).await?;
        if !store.routing_runtime.library.allowed(category).contains(server) { return Err("MCP permission changed"); }
    }
    let mut session = Session::open(store, server).await?;
    let response = async {
        if !store.routing_runtime.library.allowed(category).contains(server) { return Err("MCP permission changed"); }
        if let Some(tool) = tool {
            return session.send(2, "tools/call", json!({"name":tool,"arguments":args})).await;
        }
        let mut tools = Vec::new();
        let mut total = 0;
        session.tools(|name, item| {
            if server.tools.iter().any(|allowed| allowed == name) && name.to_ascii_lowercase().contains(query) {
                let schema = json!({"name":name, "description":item["description"], "inputSchema":item["inputSchema"]});
                total += schema.to_string().len() + 2;
                if total > LIMIT { return Err("Filter tools with query to reduce schema size"); }
                tools.push(schema);
            }
            Ok(())
        }).await?;
        Ok(content(json!(tools)))
    }.await;
    session.close().await;
    if !store.routing_runtime.library.allowed(category).contains(server) { return Err("MCP permission changed"); }
    response
}

pub(super) async fn dispatch(store: &Store, category: CategoryType, params: &Value) -> std::result::Result<Value, (i64, String)> {
    let args = &params["arguments"];
    let lookup = params["name"] == "synaroute_find_tools";
    let list = store.routing_runtime.library.allowed(category);
    let query = args["query"].as_str().unwrap_or_default().to_ascii_lowercase();
    if lookup && args["server"].is_null() { return Ok(search(&list, &query)); }
    let denied = || (-32602, "MCP service or tool is not allowed".to_owned());
    let server = list.iter().find(|item| args["server"] == item.name).ok_or_else(denied)?;
    let tool = if lookup { None } else {
        let name = args["tool"].as_str().filter(|name| identifier(name)).ok_or_else(denied)?;
        if !args["arguments"].is_object() || !server.tools.iter().any(|item| item == name) { return Err(denied()); }
        Some(name)
    };
    let mut observation = store.routing_runtime.library.processes.metrics.begin(server).map_err(|error| (-32000, error.into()))?;
    let timeout = server.limits.seconds.min(if lookup { 10 } else { 60 });
    let result = tokio::time::timeout(Duration::from_secs(timeout),
        run(store, category, server, tool, &query, &args["arguments"])).await.unwrap_or(Err("MCP call timed out"));
    let success = result.as_ref().is_ok_and(|value| value["isError"] != true);
    observation.error = if success { None } else { Some(result.as_ref().err().copied().unwrap_or("Tool returned an error")) };
    store.append_event(category, "mcp", None, &format!("MCP {} / {} · {}", server.name, tool.unwrap_or("tools/list"), if success { "OK" } else { "Error" }));
    Ok(result.unwrap_or_else(super::tool_error_content))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{mcp::McpCaller, store::routing::library::Catalog};
    use http_body_util::{BodyExt, Full};
    use hyper::{Request, Response, body::Incoming, service::service_fn};
    use hyper_util::rt::TokioIo;
    use std::sync::Arc;

    #[tokio::test]
    async fn confirmation_is_fail_closed_and_parallel_cap_releases_on_cancellation() {
        let mut server = Server { name: "fixture".into(), url: "stdio".into(), enabled: true, clients: vec![CategoryType::Codex], tools: vec!["read".into()], project: None, limits: Default::default() };
        server.limits.parallel = 1;
        server.limits.confirm = true;
        assert!(approve(CategoryType::Codex, &server, "read").await.is_err());
        let metrics = Metrics::default();
        let call = metrics.begin(&server).unwrap();
        assert!(metrics.begin(&server).is_err());
        drop(call);
        let stats = metrics.service("fixture");
        assert_eq!(stats.lock().last_error, Some("Cancelled"));
        assert!(metrics.begin(&server).is_ok());
    }

    #[tokio::test]
    async fn tools_require_bound_client_project_and_explicit_allowlist() {
        let temp = tempfile::tempdir().unwrap();
        let store = Arc::new(Store::new_at(temp.path().join("config.json"), temp.path().join("secrets.enc")).unwrap());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/mcp", listener.local_addr().unwrap());
        let project = Some(temp.path().to_string_lossy().into_owned());
        let server = Server { name: "demo".into(), url, enabled: true, clients: vec![CategoryType::Codex], tools: vec!["allowed".into()], project: project.clone(), limits: Default::default() };
        let library = &store.routing_runtime.library;
        let catalog = library.save(Catalog { servers: vec![server], ..Default::default() }).unwrap();
        let caller = McpCaller::Bound(CategoryType::Codex);
        let list = |caller| super::super::dispatch(&store, "tools/list", Value::Null, caller);
        assert_eq!(list(caller).await.unwrap()["tools"].as_array().unwrap().len(), 1);
        library.save(Catalog { active_project: project, ..catalog }).unwrap();
        for other in [McpCaller::Unbound, McpCaller::StdioLegacy, McpCaller::Bound(CategoryType::ClaudeCli)] {
            assert_eq!(list(other).await.unwrap()["tools"].as_array().unwrap().len(), 1);
        }
        assert_eq!(list(caller).await.unwrap()["tools"].as_array().unwrap().len(), 3);
        let call = |name: &str| json!({"name":"synaroute_call_tool","arguments":{"server":"demo","tool":name,"arguments":{"message":"private-call-input"}}});
        assert!(super::super::dispatch(&store, "tools/call", call("denied"), caller).await.is_err());
        let task = tokio::spawn(async move {
            while let Ok((socket, _)) = listener.accept().await {
                tokio::spawn(async move {
                    let service = service_fn(|request: Request<Incoming>| async move {
                        let session = request.headers().get("mcp-session-id").cloned();
                        let mut response = Response::builder().header("content-type", "application/json");
                        let method = request.method().clone();
                        let bytes = request.collect().await.unwrap().to_bytes();
                        let body: Value = serde_json::from_slice(&bytes).unwrap_or_default();
                        if body["method"] != "initialize" { assert_eq!(session.unwrap(), "fixture"); }
                        let result = match body["method"].as_str() {
                            Some("initialize") => { response = response.header("mcp-session-id", "fixture"); json!({"protocolVersion":VERSION}) }
                            Some("notifications/initialized") => json!({}),
                            Some("tools/list") if body["params"]["cursor"].is_null() => json!({"tools":[{"name":"denied"}],"nextCursor":"more"}),
                            Some("tools/list") => {
                                assert_eq!(body["params"]["cursor"], "more");
                                json!({"tools":[{"name":"allowed","inputSchema":{"type":"object"}}, {"name":"allowed"}]})
                            }
                            Some("tools/call") => {
                                assert_eq!(body["params"]["name"], "allowed");
                                json!({"content":[{"type":"text","text":"success"}]})
                            }
                            _ => { assert_eq!(method, "DELETE"); json!({}) }
                        };
                        let data = json!({"jsonrpc":"2.0","id":body["id"],"result":result});
                        Ok::<_, std::convert::Infallible>(response.body(Full::new(bytes::Bytes::from(data.to_string()))).unwrap())
                    });
                    let _ = hyper::server::conn::http1::Builder::new().serve_connection(TokioIo::new(socket), service).await;
                });
            }
        });
        let lookup = json!({"name":"synaroute_find_tools","arguments":{"server":"demo"}});
        let tools = super::super::dispatch(&store, "tools/call", lookup, caller).await.unwrap().to_string();
        assert!(tools.contains("allowed") && !tools.contains("denied"));
        assert_eq!(tools.matches("allowed").count(), 1);
        let reply = super::super::dispatch(&store, "tools/call", call("allowed"), caller).await.unwrap();
        assert_eq!(reply["content"][0]["text"], "success");
        assert!(!serde_json::to_string(&store.list_events(CategoryType::Codex)).unwrap().contains("private-call-input"));
        task.abort();
    }
}
