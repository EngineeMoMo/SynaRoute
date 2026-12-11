mod config;

use crate::{error::AppResult, http_ingress, model::CategoryType, proxy, store::Store};
use bytes::Bytes;
use hyper::{body::Incoming, service::service_fn, Method, Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use std::{net::IpAddr, path::Path, sync::Arc};
use tokio::{
    net::TcpListener,
    signal::unix::{signal, SignalKind},
    sync::Semaphore,
};
use zeroize::Zeroizing;

fn reply(status: StatusCode) -> Response<proxy::ResBody> {
    let mut response = Response::new(proxy::full_body(Bytes::new()));
    *response.status_mut() = status;
    response
}

async fn handle(
    store: Arc<Store>,
    token: Arc<Zeroizing<String>>,
    peer: IpAddr,
    mut request: Request<Incoming>,
) -> Result<Response<proxy::ResBody>, hyper::Error> {
    if let Err(status) = http_ingress::check_host(&request)
        .and_then(|()| http_ingress::check_origin(request.headers()))
    {
        return Ok(reply(status));
    }
    let path = request.uri().path();
    if request.method() == Method::GET && path == "/healthz" {
        return Ok(reply(StatusCode::NO_CONTENT));
    }
    if !proxy::lan_guard::matches_token(&request, &token) {
        return Ok(reply(StatusCode::UNAUTHORIZED));
    }
    let allowed = match *request.method() {
        Method::GET => matches!(path, "/v1/models" | "/clients/opencode/config"),
        Method::POST => matches!(
            path,
            "/v1/chat/completions" | "/v1/messages" | "/v1/messages/count_tokens" | "/v1/responses"
        ),
        _ => false,
    };
    if !allowed || request.uri().query().is_some() {
        return Ok(reply(StatusCode::NOT_FOUND));
    }
    if path == "/clients/opencode/config" {
        let authority = request.headers().get(hyper::header::HOST).and_then(|host| host.to_str().ok())
            .and_then(|host| host.parse::<hyper::http::uri::Authority>().ok());
        let port = authority.and_then(|host| if host.as_str() == host.host() { Some(80) } else { host.port_u16() });
        let Some(port) = port.filter(|port| *port != 0) else { return Ok(reply(StatusCode::BAD_REQUEST)) };
        let result = crate::opencode::profile(&store, port, crate::opencode::ClientAuth::Container);
        let (status, value) = match result {
            Ok(profile) => (StatusCode::OK, profile),
            Err(error) => (StatusCode::UNPROCESSABLE_ENTITY, serde_json::json!({"error": error.to_string()})),
        };
        let mut response = reply(status);
        response.headers_mut().insert(hyper::header::CONTENT_TYPE, "application/json".parse().unwrap());
        response.headers_mut().insert(hyper::header::CACHE_CONTROL, "no-store".parse().unwrap());
        *response.body_mut() = proxy::full_body(Bytes::from(value.to_string()));
        return Ok(response);
    }
    let inbound = std::mem::take(request.headers_mut());
    for name in [
        "host",
        "content-type",
        "accept",
        "user-agent",
        "anthropic-version",
        "anthropic-beta",
        "openai-beta",
    ] {
        for value in inbound.get_all(name) {
            request.headers_mut().append(name, value.clone());
        }
    }
    request
        .extensions_mut()
        .insert(crate::store::routing::identity::VerifiedPeer(peer));
    proxy::handle_request(store, CategoryType::Codex, "headless:codex".into(), request).await
}

#[tokio::main]
async fn serve() -> AppResult<()> {
    let directory = tempfile::tempdir()?;
    let store = Arc::new(Store::open_in(directory.path().to_owned())?);
    let password = Zeroizing::new(uuid::Uuid::new_v4().simple().to_string());
    store.secrets.write().enable_master_password(&password)?;
    drop(password);
    let token = Arc::new(config::load(
        &store,
        Path::new("/etc/synaroute/providers.json"),
        Path::new("/run/secrets"),
    )?);
    let listener = TcpListener::bind((std::net::Ipv4Addr::UNSPECIFIED, 8787)).await?;
    let connections = Arc::new(Semaphore::new(http_ingress::CONNECTION_LIMIT));
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    eprintln!("SynaRoute headless proxy ready on port 8787");
    loop {
        let (stream, peer) = tokio::select! {
            result = listener.accept() => result?,
            _ = terminate.recv() => break,
            _ = interrupt.recv() => break,
        };
        let Ok(permit) = connections.clone().try_acquire_owned() else {
            continue;
        };
        let store = store.clone();
        let token = token.clone();
        tokio::spawn(async move {
            let _permit = permit;
            let service =
                service_fn(move |request| handle(store.clone(), token.clone(), peer.ip(), request));
            let _ = http_ingress::http1()
                .serve_connection(TokioIo::new(stream), service)
                .await;
        });
    }
    Ok(())
}

pub fn run() -> i32 {
    match serve() {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("SynaRoute headless startup or listener error: {error}");
            1
        }
    }
}
