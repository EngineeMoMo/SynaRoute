//! Shared streaming lifecycle: raw upstream counters, bounded usage windows, translation,
//! and one Drop settlement. Operator/disconnect endings never impersonate upstream health.
use super::{active_requests::{Control, End, Phase, Streaming}, codex_images, ResBody};
use crate::{model::{CategoryType, Protocol, ProviderKey}, store::Store, upstream::SseTranslator};
use bytes::Bytes;
use futures_util::{Stream, StreamExt};
use http_body_util::{BodyExt, StreamBody};
use hyper::{body::Frame, Response, StatusCode};
use std::{pin::Pin, sync::Arc};

type Upstream = Pin<Box<dyn Stream<Item = Result<Bytes, reqwest::Error>> + Send + Sync>>;
const WINDOW: usize = 8192;

struct State {
    gemini: Option<super::gemini::Stream>,
    meter: crate::store::routing::dispatch::Meter,
    upstream: Upstream, translator: Option<SseTranslator>, finished: bool,
    head: Vec<u8>, tail: Vec<u8>, errored: bool, eof: bool,
    monitor: Option<crate::upstream::sse_frames::Monitor>,
    redactor: super::stream_redaction::Redactor,
    native_response: bool,
    store: Arc<Store>, category: CategoryType, key_id: String, requested_model: String, real_model: String,
    lease: Option<crate::store::routing::runtime::Lease>, active: Control,
}
impl State {
    fn observe(&mut self, bytes: &[u8]) -> usize {
        let consumed = self.monitor.as_mut().map_or(bytes.len(), |monitor| monitor.push(bytes));
        if self.native_response {
            if let (Some(lease), Some(id)) = (&self.lease, self.monitor.as_ref().and_then(|monitor| monitor.response_id())) {
                self.store.routing_runtime.observe_response(lease, id, &self.key_id, &self.real_model);
            }
        }
        let n = (WINDOW - self.head.len()).min(bytes.len());
        self.head.extend_from_slice(&bytes[..n]);
        if bytes.len() >= WINDOW {
            self.tail.clear(); self.tail.extend_from_slice(&bytes[bytes.len()-WINDOW..]);
        } else {
            let remove = self.tail.len().saturating_add(bytes.len()).saturating_sub(WINDOW);
            self.tail.drain(..remove); self.tail.extend_from_slice(bytes);
        }
        consumed
    }
    fn saw_error(&self) -> bool {
        self.errored || self.eof && self.redactor.pending() || self.translator.as_ref().is_some_and(SseTranslator::failed)
            || self.monitor.as_ref().is_some_and(|monitor| monitor.failed(self.eof))
            || self.eof && self.gemini.as_ref().is_some_and(super::gemini::Stream::incomplete)
    }
}
impl Drop for State {
    fn drop(&mut self) {
        use crate::store::routing::dispatch::Outcome;
        if self.gemini.as_ref().is_some_and(|stream| stream.declined) {
            crate::store::routing::policy::stream_end(&self.store, &self.lease, true);
            self.store.append_event(self.category, "error", Some(&self.key_id), "Gemini 按内容策略拒绝流式请求，未切换 Key");
            return;
        }
        let errored = self.saw_error();
        if !matches!(self.active.end(), Some(End::Operator | End::Disconnected)) && (self.errored || (self.eof && self.monitor.is_some())) {
            crate::health::record_stream_end(&self.store, self.category, &self.key_id, &self.requested_model, &self.real_model, errored);
            crate::store::routing::policy::stream_end(&self.store, &self.lease, errored);
        }
        let usage = if let Some(tr) = &self.translator { tr.accumulated_usage() } else if let Some(monitor) = &self.monitor { monitor.usage() } else {
            let mut raw = String::from_utf8_lossy(&self.head).into_owned();
            raw.push('\n'); raw.push_str(&String::from_utf8_lossy(&self.tail));
            crate::upstream::extract_usage_from_sse(&raw)
        };
        self.meter.outcome = match self.active.end() {
            Some(End::Operator) => Outcome::Cancelled,
            Some(End::Complete) if !errored => Outcome::Complete,
            _ => Outcome::Interrupted,
        };
        self.meter.settle(&self.store, self.category, &self.key_id, &self.real_model, usage);
        if let Some(u) = usage {
            if let Some(lease) = &self.lease {
                self.store.routing_runtime.record_cache_usage(lease, &u);
            }
            let collapse = format!("ok:{}:{}:true", self.key_id, self.requested_model);
            self.store.backfill_usage_for_collapsed_event(self.category, Some(&self.key_id), &collapse, u, &self.real_model);
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn response(
    resp: reqwest::Response, permit: tokio::sync::OwnedSemaphorePermit, store: &Arc<Store>,
    category: CategoryType, key: &ProviderKey, secret: &str, requested_model: &str, real_model: &str,
    downstream: Protocol, translator: Option<SseTranslator>, gemini: Option<super::gemini::Stream>,
    lease: Option<crate::store::routing::runtime::Lease>, meter: crate::store::routing::dispatch::Meter, active: Control,
) -> crate::error::AppResult<Response<ResBody>> {
    let translated = translator.is_some();
    let content_type = resp.headers().get("content-type").and_then(|h| h.to_str().ok()).unwrap_or("text/event-stream").to_owned();
    let encoding = resp.headers().get("content-encoding").and_then(|h| h.to_str().ok())
        .map(str::trim).filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("identity")).map(str::to_owned);
    if encoding.is_some() || !content_type.split(';').next().is_some_and(|kind| kind.trim().eq_ignore_ascii_case("text/event-stream")) {
        return Err(crate::error::AppError::upstream_msg("Upstream streaming response must be unencoded text/event-stream"));
    }
    let monitor = (encoding.is_none() && content_type.split(';').next().is_some_and(|kind| kind.trim().eq_ignore_ascii_case("text/event-stream")))
        .then(|| crate::upstream::sse_frames::Monitor::new(key.protocol));
    active.phase(Phase::Waiting);
    // One shared inlet for both streaming exits; permit stays with this stream, not the handler.
    let counter = active.clone();
    let upstream = crate::upstream::guard_stream_idle(resp.bytes_stream().inspect(move |chunk| {
        if let Ok(bytes) = chunk { counter.received(bytes.len()); }
    }), permit);
    let state = State { upstream, translator, finished: false, head: Vec::new(), tail: Vec::new(),
        gemini,
        errored: false, eof: false, monitor, redactor: super::stream_redaction::Redactor::new(key, secret), store: store.clone(), category, key_id: key.id.clone(),
        requested_model: requested_model.into(), real_model: real_model.into(), lease, meter, active,
        native_response: key.protocol == Protocol::OpenaiResponses && downstream == key.protocol };
    let stream = futures_util::stream::unfold(state, move |mut st| async move {
        if st.finished { return None; }
        loop {
            match st.upstream.next().await {
                Some(Ok(bytes)) => {
                    let bytes = match st.gemini.as_mut().map(|native| native.push(&bytes, &st.real_model)) {
                        None => bytes,
                        Some(Ok(frame)) => frame,
                        Some(Err(_)) => {
                            st.upstream = Box::pin(futures_util::stream::empty());
                            st.errored = true;
                            st.finished = true;
                            st.active.finish(End::UpstreamError);
                            if st.gemini.as_ref().is_some_and(|stream| stream.declined) {
                                return Some((Ok(super::gemini::refusal_frame(downstream)), st));
                            }
                            return Some((Ok(Bytes::from(crate::upstream::sse_frames::failure(downstream))), st));
                        }
                    };
                    let bytes = Bytes::from(st.redactor.push(&bytes));
                    let consumed = st.observe(&bytes);
                    let output = match &mut st.translator {
                        Some(tr) => Bytes::from(tr.push(&bytes)), None => bytes.slice(..consumed),
                    };
                    if !output.is_empty() { return Some((Ok(output), st)); }
                }
                Some(Err(e)) => {
                    st.errored = true; st.finished = true; st.active.finish(End::UpstreamError);
                    return Some((Err(std::io::Error::other(st.redactor.message(&crate::diagnostics::http_error_message(e)))), st));
                }
                None => {
                    st.eof = true; st.finished = true;
                    // Release the network stream and its permit before yielding a final frame.
                    // That frame may remain blocked by downstream backpressure indefinitely.
                    st.upstream = Box::pin(futures_util::stream::empty());
                    let pending = st.redactor.finish();
                    st.observe(&pending);
                    let mut tail = st.translator.as_mut().map(|tr| tr.push(&pending)).unwrap_or_else(|| String::from_utf8_lossy(&pending).into_owned());
                    if let Some(translator) = &mut st.translator { tail.push_str(&translator.finish()); }
                    let error = st.saw_error();
                    st.active.finish(if error { End::UpstreamError } else { End::Complete });
                    if error && st.translator.is_none() && !st.monitor.as_ref().is_some_and(|monitor| monitor.explicit_error()) {
                        return Some((Ok(Bytes::from(crate::upstream::sse_frames::failure(downstream))), st));
                    }
                    if tail.is_empty() { return None; }
                    return Some((Ok(Bytes::from(tail)), st));
                }
            }
        }
    });
    let stream: Pin<Box<dyn Stream<Item = std::io::Result<Bytes>> + Send + Sync>> = if translated {
        Box::pin(stream)
    } else {
        Box::pin(codex_images::stream(stream, category, downstream, &content_type, encoding.as_deref(), store))
    };
    let body = BodyExt::boxed(StreamBody::new(stream.map(|chunk| chunk.map(Frame::data))));
    let mut builder = Response::builder().status(StatusCode::OK).header("cache-control", "no-cache")
        .header("content-type", if translated { "text/event-stream" } else { &content_type });
    if !translated { if let Some(enc) = encoding { builder = builder.header("content-encoding", enc); } }
    let mut response = builder.body(body).map_err(|e| crate::error::AppError::upstream_msg(e.to_string()))?;
    response.extensions_mut().insert(Streaming);
    Ok(response)
}
