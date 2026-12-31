use super::hub::{self, LIMIT, VERSION};
use crate::store::routing::library::Server;
use parking_lot::Mutex;
use serde_json::{json, Value};
use std::{collections::HashMap, path::PathBuf, process::Stdio, time::Duration};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tokio::{io::{AsyncBufRead, AsyncBufReadExt, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader}, sync::{mpsc, oneshot, watch}};

type Reply = Result<Value, &'static str>;
pub(super) type Sender = mpsc::Sender<Call>;
pub(super) struct Call { method: String, params: Value, done: oneshot::Sender<Reply> }

struct Running {
    server: Server,
    send: Sender,
    task: tauri::async_runtime::JoinHandle<()>,
}

impl Drop for Running {
    fn drop(&mut self) { self.task.abort(); }
}

#[derive(Default)]
pub struct Pool {
    pub(super) metrics: hub::Metrics,
    running: Mutex<HashMap<String, Running>>,
    launching: tokio::sync::Mutex<()>,
    stopped: watch::Sender<()>,
}

impl Pool {
    pub fn stop_all(&self) {
        self.metrics.reset();
        let mut running = self.running.lock();
        self.stopped.send_replace(());
        running.clear();
    }

    pub(super) fn sender(&self, server: &Server) -> Result<Sender, &'static str> {
        self.running.lock().get(&server.name).filter(|item| &item.server == server && !item.send.is_closed())
            .map(|item| item.send.clone()).ok_or("Start the stdio server in Skills → Library & MCP first")
    }
}

pub(super) async fn request(sender: &Sender, method: &str, params: Value) -> Reply {
    let (done, receive) = oneshot::channel();
    sender.try_send(Call { method: method.into(), params, done }).map_err(|_| "Local MCP server is busy or stopped")?;
    receive.await.map_err(|_| "Local MCP server stopped")?
}

async fn exchange<R, W>(reader: &mut R, writer: &mut W, id: u32, method: &str, params: Value) -> Reply
where R: AsyncBufRead + Unpin, W: AsyncWrite + Unpin {
    let mut message = json!({"jsonrpc":"2.0","method":method,"params":params});
    if id > 0 { message["id"] = json!(id); }
    let mut bytes = serde_json::to_vec(&message).map_err(|_| "Invalid MCP input")?;
    if bytes.len() > LIMIT { return Err("MCP input exceeded 512 KiB"); }
    bytes.push(b'\n');
    writer.write_all(&bytes).await.map_err(|_| "Cannot write to MCP server")?;
    writer.flush().await.map_err(|_| "Cannot flush MCP input")?;
    if id == 0 { return Ok(Value::Null); }
    let mut line = Vec::new();
    for _ in 0..64 {
        line.clear();
        let size = (&mut *reader).take(LIMIT as u64 + 1).read_until(b'\n', &mut line).await.map_err(|_| "Cannot read MCP output")?;
        if size > LIMIT || line.last() != Some(&b'\n') { return Err("MCP output exceeded the limit or ended early"); }
        let response: Value = serde_json::from_slice(&line).map_err(|_| "Invalid MCP JSON")?;
        if response.get("id").is_none() && response["method"].is_string() { continue; }
        return hub::result(response, id);
    }
    Err("Too many MCP notifications")
}

async fn handshake(reader: &mut (impl AsyncBufRead + Unpin), writer: &mut (impl AsyncWrite + Unpin)) -> Result<(), &'static str> {
    let initialize = json!({"protocolVersion":VERSION,"capabilities":{},"clientInfo":{"name":"SynaRoute","version":env!("CARGO_PKG_VERSION")}});
    let reply = exchange(reader, writer, 1, "initialize", initialize).await?;
    if !matches!(reply["protocolVersion"].as_str(), Some(VERSION | "2025-03-26" | "2024-11-05")) {
        return Err("Unsupported MCP version");
    }
    exchange(reader, writer, 0, "notifications/initialized", json!({})).await?;
    Ok(())
}

async fn serve(mut reader: impl AsyncBufRead + Unpin, mut writer: impl AsyncWrite + Unpin, mut receive: mpsc::Receiver<Call>) {
    let mut id = 1u32;
    while let Some(mut call) = receive.recv().await {
        if call.done.is_closed() { continue; }
        id = id.wrapping_add(1).max(2);
        let result = tokio::select! {
            biased;
            _ = call.done.closed() => break,
            result = exchange(&mut reader, &mut writer, id, &call.method, call.params) => result,
        };
        let failed = matches!(&result, Err(error) if *error != hub::METHOD_ERROR);
        let _ = call.done.send(result);
        if failed { break; }
    }
}

async fn start(server: Server, path: PathBuf) -> Result<Running, String> {
    crate::skills::files::check_ancestors(&path).map_err(|error| error.to_string())?;
    let mut command = crate::proc::hidden(&path);
    command.env_clear().stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    for name in ["SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "LANG"] {
        if let Some(value) = std::env::var_os(name) { command.env(name, value); }
    }
    let working = tempfile::tempdir().map_err(|error| error.to_string())?;
    command.current_dir(working.path());
    let (mut child, tree) = crate::proc::tree::spawn(&mut command).await.map_err(|error| error.to_string())?;
    let mut reader = BufReader::new(child.stdout.take().ok_or("Missing MCP stdout")?);
    let mut writer = child.stdin.take().ok_or("Missing MCP stdin")?;
    tokio::time::timeout(Duration::from_secs(8), handshake(&mut reader, &mut writer))
        .await.map_err(|_| "Local MCP handshake timed out")??;
    let (send, receive) = mpsc::channel::<Call>(4);
    let task = tauri::async_runtime::spawn(async move {
        let _working = working;
        let _tree = tree;
        tokio::select! {
            _ = child.wait() => {},
            _ = serve(reader, writer, receive) => {},
        }
    });
    Ok(Running { server, send, task })
}

async fn authorize(app: &tauri::AppHandle, name: &str) -> Result<Option<PathBuf>, String> {
    let (sender, receiver) = oneshot::channel();
    let picker = app.dialog().file().set_title("选择可信 MCP 程序 / Select a trusted MCP executable");
    #[cfg(windows)]
    let picker = picker.add_filter("MCP executable", &["exe"]);
    picker.pick_file(move |selected| { let _ = sender.send(selected.and_then(|file| file.into_path().ok())); });
    let Some(path) = receiver.await.ok().flatten() else { return Ok(None); };
    if !path.is_absolute() || !path.is_file() || path.to_string_lossy().starts_with("\\\\") { return Err("Invalid MCP executable".into()); }
    crate::skills::files::check_ancestors(&path).map_err(|error| error.to_string())?;
    #[cfg(windows)]
    if !path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("exe")) { return Err("Select an .exe file".into()); }
    let (sender, receiver) = oneshot::channel();
    app.dialog().message(format!("启动本机 MCP 服务 {name}？仅运行可信程序，程序拥有当前用户权限。\nRun this trusted program with your user privileges?\n\n{}", path.display()))
        .kind(MessageDialogKind::Warning).buttons(MessageDialogButtons::OkCancel)
        .show(move |accepted| { let _ = sender.send(accepted); });
    Ok(receiver.await.unwrap_or(false).then_some(path))
}

#[tauri::command]
pub async fn manage_agent_server(app: tauri::AppHandle, state: tauri::State<'_, crate::AppState>, name: String, action: String, revision: u64) -> Result<Vec<String>, String> {
    let library = &state.store.routing_runtime.library;
    let pool = &library.processes;
    match action.as_str() {
        "stop" => { pool.running.lock().remove(&name); }
        "status" => {}
        "start" | "restart" => {
            let _guard = pool.launching.try_lock().map_err(|_| "Another server is starting")?;
            let mut stopped = pool.stopped.subscribe();
            let server = library.server(&name, revision).map_err(|error| error.to_string())?;
            if server.url != "stdio" { return Err("Not a stdio server".into()); }
            if action != "restart" && pool.sender(&server).is_ok() { return Err("Server already running".into()); }
            let launch = async {
                let Some(path) = authorize(&app, &name).await? else { return Ok::<_, String>(None); };
                library.server(&name, revision).map_err(|error| error.to_string())?;
                if action == "restart" { pool.running.lock().remove(&name); }
                start(server, path).await.map(Some)
            };
            let started = tokio::select! {
                biased;
                _ = stopped.changed() => return Err("Server start cancelled".into()),
                result = launch => result?,
            };
            if let Some(running) = started {
                library.install_process(revision, || {
                    let mut processes = pool.running.lock();
                    if !stopped.has_changed().unwrap_or(true) { processes.insert(name, running); }
                }).map_err(|error| error.to_string())?;
            }
        }
        _ => return Err("Unknown MCP action".into()),
    }
    let mut processes = pool.running.lock();
    processes.retain(|_, item| !item.send.is_closed());
    Ok(processes.keys().cloned().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn managed_call_uses_the_callers_full_timeout_and_stops_on_expiry() {
        let (local, remote) = tokio::io::duplex(4096);
        let (reader, writer) = tokio::io::split(local);
        let (send, receive) = mpsc::channel(4);
        let worker = tokio::spawn(serve(BufReader::new(reader), writer, receive));
        let mut remote = BufReader::new(remote);
        let reply = async {
            let mut line = String::new();
            remote.read_line(&mut line).await.unwrap();
            tokio::time::sleep(Duration::from_secs(56)).await;
            remote.get_mut().write_all(b"{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{}}\n").await.unwrap();
        };
        let (result, ()) = tokio::join!(tokio::time::timeout(Duration::from_secs(60), request(&send, "tools/call", json!({}))), reply);
        assert_eq!(result.unwrap().unwrap(), json!({}));
        assert!(tokio::time::timeout(Duration::from_secs(1), request(&send, "tools/call", json!({}))).await.is_err());
        tokio::time::timeout(Duration::from_secs(1), worker).await.unwrap().unwrap();
        assert!(send.is_closed());
    }

    #[tokio::test]
    async fn recoverable_rpc_error_keeps_process_alive() {
        let data = b"{\"jsonrpc\":\"2.0\",\"id\":2,\"error\":{\"code\":-32602,\"message\":\"private\"}}\n{\"jsonrpc\":\"2.0\",\"id\":3,\"result\":{\"tools\":[]}}\n";
        let (send, receive) = mpsc::channel(4);
        let worker = tokio::spawn(serve(data.as_slice(), Vec::new(), receive));
        assert_eq!(request(&send, "tools/call", json!({})).await, Err(hub::METHOD_ERROR));
        assert!(request(&send, "tools/list", json!({})).await.is_ok());
        drop(send);
        worker.await.unwrap();
    }

    #[tokio::test]
    async fn handshake_then_cancel_inflight_call_closes_queue_without_replaying_it() {
        let hello = json!({"jsonrpc":"2.0","id":1,"result":{"protocolVersion":VERSION}}).to_string() + "\n";
        let mut output = Vec::new();
        handshake(&mut hello.as_bytes(), &mut output).await.unwrap();
        let messages: Vec<Value> = output.split(|byte| *byte == b'\n').filter(|line| !line.is_empty())
            .map(|line| serde_json::from_slice(line).unwrap()).collect();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["method"], "initialize");
        assert_eq!(messages[1]["method"], "notifications/initialized");
        assert!(messages[1].get("id").is_none());
        let (local, remote) = tokio::io::duplex(4096);
        let (reader, writer) = tokio::io::split(local);
        let (send, receive) = mpsc::channel(4);
        let worker = tokio::spawn(serve(BufReader::new(reader), writer, receive));
        let mut remote = BufReader::new(remote);
        let (done, waiting) = oneshot::channel();
        send.send(Call { method: "tools/call".into(), params: json!({}), done }).await.unwrap();
        let mut line = String::new();
        tokio::time::timeout(Duration::from_secs(2), remote.read_line(&mut line)).await.unwrap().unwrap();
        assert_eq!(serde_json::from_str::<Value>(&line).unwrap()["id"], 2);
        let (done, queued) = oneshot::channel();
        send.send(Call { method: "tools/call".into(), params: json!({}), done }).await.unwrap();
        drop(waiting);
        tokio::time::timeout(Duration::from_secs(2), worker).await.unwrap().unwrap();
        assert!(send.is_closed() && queued.await.is_err());
        assert_eq!(remote.read_line(&mut line).await.unwrap(), 0);
    }

    #[tokio::test]
    async fn one_json_line_per_call_skips_notifications_and_rejects_wrong_id() {
        let data = b"{\"method\":\"notifications/message\"}\n{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"tools\":[]}}\n";
        let mut output = Vec::new();
        let result = exchange(&mut data.as_slice(), &mut output, 2, "tools/list", json!({})).await.unwrap();
        assert_eq!(result["tools"], json!([]));
        assert_eq!(output.iter().filter(|byte| **byte == b'\n').count(), 1);
        assert!(exchange(&mut data.as_slice(), &mut output, 3, "tools/list", json!({})).await.is_err());
    }
}
