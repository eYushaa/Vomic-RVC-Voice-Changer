//! The local server: lets other programs on this computer use Vomic.
//!
//! HTTP for asking and changing things, a WebSocket for what goes on all the
//! time (state, levels, the finished voice). `docs/API.md` describes it, and the
//! server hands that guide out itself at `/`.
//!
//! It listens on 127.0.0.1 only. Web pages can reach that address too, so every
//! request except for the guide needs the key from the settings.
//!
//! What is switched on and off belongs to the interface. A change is therefore
//! handed to it as an event and answered through [`ApiServer::reply`], which
//! keeps the window and other programs in step.

use crate::error::{Result, VomicError};
use crate::settings::ServerSettings;
use axum::body::Bytes;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{broadcast, mpsc, oneshot, watch};

const GUIDE: &str = include_str!("../../docs/API.md");
/// A key shorter than this is no protection.
const MIN_KEY: usize = 16;
/// Loading a voice for the first time takes a while.
const ANSWER_WITHIN: Duration = Duration::from_secs(120);
const MAX_UPLOAD: usize = 200 << 20;
const MAX_SECONDS: usize = 600;

type Work<T> = Pin<Box<dyn Future<Output = Result<T>> + Send>>;

/// A stretch of the finished voice, mono.
pub struct VoiceBlock {
    pub samples: Vec<f32>,
    pub sample_rate: u32,
}

/// What the server needs from the app.
pub trait Host: Send + Sync + 'static {
    /// Hand a change to the interface, which answers through [`ApiServer::reply`].
    fn change(&self, id: u64, change: &Value);
    fn voices(&self) -> Result<Value>;
    fn recordings(&self) -> Result<Value>;
    fn recording_path(&self, id: &str) -> Result<Option<PathBuf>>;
    /// rms, peak and the frequency bands of this moment.
    fn levels(&self) -> Value;
    fn listen(&self) -> broadcast::Receiver<Arc<VoiceBlock>>;
    /// The AI voice is speaking live and cannot do anything else.
    fn voice_busy(&self) -> bool;
    fn convert(&self, samples: Vec<f32>, sample_rate: u32, pitch: Option<f32>) -> Work<Vec<f32>>;
}

struct Running {
    port: u16,
    stop: watch::Sender<bool>,
}

/// Shown in the settings.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatus {
    pub running: bool,
    pub port: u16,
    pub problem: Option<String>,
}

pub struct ApiServer {
    running: Mutex<Option<Running>>,
    problem: Mutex<Option<String>>,
    wanted: Mutex<ServerSettings>,
    /// Null until the interface has said how things stand.
    state: watch::Sender<Value>,
    effects: Mutex<Value>,
    waiting: Mutex<HashMap<u64, oneshot::Sender<std::result::Result<(), String>>>>,
    next_id: AtomicU64,
    converting: tokio::sync::Mutex<()>,
}

impl Default for ApiServer {
    fn default() -> Self {
        Self {
            running: Mutex::new(None),
            problem: Mutex::new(None),
            wanted: Mutex::new(ServerSettings::default()),
            state: watch::Sender::new(Value::Null),
            effects: Mutex::new(json!([])),
            waiting: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            converting: tokio::sync::Mutex::new(()),
        }
    }
}

impl ApiServer {
    /// Start, stop or restart, so that the server is as the settings say.
    pub fn apply(self: &Arc<Self>, host: Arc<dyn Host>, settings: &ServerSettings) {
        let mut running = self.running.lock();
        let before = std::mem::replace(&mut *self.wanted.lock(), settings.clone());
        if before == *settings && running.is_some() == settings.enabled {
            return;
        }
        if let Some(old) = running.take() {
            let _ = old.stop.send(true);
        }
        *self.problem.lock() = None;
        if !settings.enabled {
            return;
        }
        match self.start(host, settings) {
            Ok(new) => *running = Some(new),
            Err(e) => {
                log::warn!("local server: {e}");
                *self.problem.lock() = Some(e);
            }
        }
    }

    fn start(self: &Arc<Self>, host: Arc<dyn Host>, settings: &ServerSettings) -> std::result::Result<Running, String> {
        if settings.key.len() < MIN_KEY {
            return Err("The key is too short".into());
        }
        // The socket of the server before this one may take a moment to close.
        let mut tries = 0;
        let listener = loop {
            match std::net::TcpListener::bind(("127.0.0.1", settings.port)) {
                Ok(listener) => break listener,
                Err(_) if tries < 10 => std::thread::sleep(Duration::from_millis(50)),
                Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
                    return Err(format!("Port {} is in use by another program", settings.port))
                }
                Err(e) => return Err(format!("Port {} cannot be used: {e}", settings.port)),
            }
            tries += 1;
        };
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let (stop, stopped) = watch::channel(false);
        let router = router(Shared { api: self.clone(), host, key: digest(&settings.key), stopped: stopped.clone() });
        tauri::async_runtime::spawn(async move {
            let listener = match tokio::net::TcpListener::from_std(listener) {
                Ok(listener) => listener,
                Err(e) => return log::error!("local server: {e}"),
            };
            let end = async move {
                let mut stopped = stopped;
                let _ = stopped.wait_for(|stop| *stop).await;
            };
            if let Err(e) = axum::serve(listener, router).with_graceful_shutdown(end).await {
                log::error!("local server: {e}");
            }
        });
        log::info!("local server on http://127.0.0.1:{port}");
        Ok(Running { port, stop })
    }

    pub fn status(&self) -> ServerStatus {
        let running = self.running.lock();
        ServerStatus {
            running: running.is_some(),
            port: running.as_ref().map_or(self.wanted.lock().port, |r| r.port),
            problem: self.problem.lock().clone(),
        }
    }

    /// How things stand, from the interface.
    pub fn publish(&self, state: Value, effects: Value) {
        *self.effects.lock() = effects;
        self.state.send_if_modified(|old| {
            let new = *old != state;
            if new {
                *old = state;
            }
            new
        });
    }

    /// The interface has made a change, or says why not.
    pub fn reply(&self, id: u64, error: Option<String>) {
        if let Some(waiting) = self.waiting.lock().remove(&id) {
            let _ = waiting.send(error.map_or(Ok(()), Err));
        }
    }

    async fn change(&self, host: &dyn Host, change: Value) -> std::result::Result<Value, Failure> {
        if !change.as_object().is_some_and(|c| !c.is_empty()) {
            return Err(Failure::bad("send a JSON object with what to change"));
        }
        if self.state.borrow().is_null() {
            return Err(Failure::starting());
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        self.waiting.lock().insert(id, tx);
        host.change(id, &change);
        let answer = tokio::time::timeout(ANSWER_WITHIN, rx).await;
        self.waiting.lock().remove(&id);
        match answer {
            Ok(Ok(Ok(()))) => Ok(self.state.borrow().clone()),
            Ok(Ok(Err(message))) => Err(Failure::bad(message)),
            _ => Err(Failure(StatusCode::GATEWAY_TIMEOUT, "Vomic did not answer in time".into())),
        }
    }
}

/* ------------------------------------------------------------- requests -- */

#[derive(Clone)]
struct Shared {
    api: Arc<ApiServer>,
    host: Arc<dyn Host>,
    key: [u8; 32],
    stopped: watch::Receiver<bool>,
}

/// An answer that says what went wrong: `{"error": "…"}`.
struct Failure(StatusCode, String);

impl Failure {
    fn bad(message: impl Into<String>) -> Self {
        Self(StatusCode::BAD_REQUEST, message.into())
    }
    fn starting() -> Self {
        Self(StatusCode::SERVICE_UNAVAILABLE, "Vomic is still starting".into())
    }
}

impl From<VomicError> for Failure {
    fn from(e: VomicError) -> Self {
        Self(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

type Answer<T> = std::result::Result<T, Failure>;

fn router(shared: Shared) -> Router {
    Router::new()
        .route("/", get(|| async { ([(header::CONTENT_TYPE, "text/plain; charset=utf-8")], GUIDE) }))
        .route("/v1/state", get(state).patch(change))
        .route("/v1/effects", get(effects))
        .route("/v1/voices", get(voices))
        .route("/v1/recordings", get(recordings))
        .route("/v1/recordings/{id}/audio", get(recording_audio))
        .route("/v1/convert", post(convert).layer(DefaultBodyLimit::max(MAX_UPLOAD)))
        .route("/v1/stream", get(stream))
        .fallback(|| async { Failure(StatusCode::NOT_FOUND, "no such address; the guide is at /".into()) })
        .layer(middleware::from_fn_with_state(shared.clone(), guard))
        .with_state(shared)
}

fn digest(key: &str) -> [u8; 32] {
    Sha256::digest(key.as_bytes()).into()
}

/// The key from the header, or from the address for a browser's WebSocket,
/// which cannot send headers.
fn key_of(headers: &HeaderMap, path: &str, query: Option<&str>) -> Option<String> {
    let text = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    let bearer = text("authorization").and_then(|v| v.strip_prefix("Bearer "));
    let from_query = || {
        let keys = query.filter(|_| path == "/v1/stream")?;
        keys.split('&').find_map(|pair| pair.strip_prefix("key="))
    };
    bearer.or_else(|| text("x-api-key")).or_else(from_query).map(|key| key.trim().to_string())
}

/// Lets only holders of the key in, and web pages of any origin if they are.
async fn guard(State(shared): State<Shared>, request: Request, next: Next) -> Response {
    let mut response = if request.method() == Method::OPTIONS {
        StatusCode::NO_CONTENT.into_response()
    } else {
        let path = request.uri().path();
        // Compared as digests, so the time it takes says nothing about the key.
        let known = key_of(request.headers(), path, request.uri().query()).is_some_and(|k| digest(&k) == shared.key);
        if path == "/" || known {
            next.run(request).await
        } else {
            Failure(StatusCode::UNAUTHORIZED, "the key is missing or wrong; see the guide at /".into()).into_response()
        }
    };
    let headers = response.headers_mut();
    for (name, value) in [
        ("access-control-allow-origin", "*"),
        ("access-control-allow-headers", "authorization, x-api-key, content-type"),
        ("access-control-allow-methods", "GET, PATCH, POST"),
        ("access-control-allow-private-network", "true"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

async fn state(State(shared): State<Shared>) -> Answer<Json<Value>> {
    let state = shared.api.state.borrow().clone();
    if state.is_null() {
        return Err(Failure::starting());
    }
    Ok(Json(state))
}

async fn change(State(shared): State<Shared>, body: Bytes) -> Answer<Json<Value>> {
    let change = serde_json::from_slice(&body).map_err(|e| Failure::bad(format!("this is not JSON: {e}")))?;
    shared.api.change(&*shared.host, change).await.map(Json)
}

async fn effects(State(shared): State<Shared>) -> Json<Value> {
    Json(shared.api.effects.lock().clone())
}

async fn voices(State(shared): State<Shared>) -> Answer<Json<Value>> {
    Ok(Json(shared.host.voices()?))
}

async fn recordings(State(shared): State<Shared>) -> Answer<Json<Value>> {
    Ok(Json(shared.host.recordings()?))
}

async fn recording_audio(State(shared): State<Shared>, Path(id): Path<String>) -> Answer<Response> {
    let missing = || Failure(StatusCode::NOT_FOUND, format!("no recording {id}"));
    let path = shared.host.recording_path(&id)?.ok_or_else(missing)?;
    let bytes = tokio::fs::read(&path).await.map_err(|_| missing())?;
    Ok(([(header::CONTENT_TYPE, "audio/wav")], bytes).into_response())
}

#[derive(Deserialize)]
struct ConvertQuery {
    voice: Option<String>,
    pitch: Option<f32>,
}

/// A WAV file in, the same words in another voice out.
async fn convert(State(shared): State<Shared>, Query(query): Query<ConvertQuery>, body: Bytes) -> Answer<Response> {
    if query.pitch.is_some_and(|p| !(-24.0..=24.0).contains(&p)) {
        return Err(Failure::bad("pitch goes from -24 to 24"));
    }
    let (samples, rate) = read_wav(&body).map_err(Failure::bad)?;
    let _one = shared.api.converting.lock().await;
    if shared.host.voice_busy() {
        return Err(Failure(StatusCode::CONFLICT, "AI Voice is speaking live; switch it off first (aiVoice: false)".into()));
    }
    if let Some(voice) = query.voice {
        shared.api.change(&*shared.host, json!({ "voice": voice })).await?;
    }
    let out = shared.host.convert(samples, rate, query.pitch).await?;
    let wav = write_wav(&out, rate).map_err(|e| Failure(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(([(header::CONTENT_TYPE, "audio/wav")], wav).into_response())
}

/// Any PCM or float WAV, mixed down to mono.
fn read_wav(bytes: &[u8]) -> std::result::Result<(Vec<f32>, u32), String> {
    let mut reader = hound::WavReader::new(bytes).map_err(|e| format!("send a WAV file ({e})"))?;
    let spec = reader.spec();
    let channels = spec.channels.max(1) as usize;
    if !(8_000..=192_000).contains(&spec.sample_rate) {
        return Err(format!("{} Hz is not supported", spec.sample_rate));
    }
    if reader.duration() as usize > MAX_SECONDS * spec.sample_rate as usize {
        return Err(format!("at most {} minutes at a time", MAX_SECONDS / 60));
    }
    let samples: std::result::Result<Vec<f32>, _> = match spec.sample_format {
        hound::SampleFormat::Float => reader.samples::<f32>().collect(),
        hound::SampleFormat::Int => {
            let full = (1i64 << (spec.bits_per_sample - 1)) as f32;
            reader.samples::<i32>().map(|s| s.map(|s| s as f32 / full)).collect()
        }
    };
    let samples = samples.map_err(|e| format!("the WAV file is damaged ({e})"))?;
    let mono: Vec<f32> = samples.chunks_exact(channels).map(|f| f.iter().sum::<f32>() / channels as f32).collect();
    if mono.is_empty() {
        return Err("the WAV file is empty".into());
    }
    Ok((mono, spec.sample_rate))
}

fn write_wav(samples: &[f32], sample_rate: u32) -> std::result::Result<Vec<u8>, String> {
    let spec = hound::WavSpec { channels: 1, sample_rate, bits_per_sample: 24, sample_format: hound::SampleFormat::Int };
    let mut out = std::io::Cursor::new(Vec::with_capacity(samples.len() * 3 + 64));
    let mut writer = hound::WavWriter::new(&mut out, spec).map_err(|e| e.to_string())?;
    for s in samples {
        writer.write_sample((s.clamp(-1.0, 1.0) * 8_388_607.0) as i32).map_err(|e| e.to_string())?;
    }
    writer.finalize().map_err(|e| e.to_string())?;
    Ok(out.into_inner())
}

/* --------------------------------------------------------------- stream -- */

#[derive(Deserialize)]
struct StreamQuery {
    #[serde(default)]
    levels: u8,
    #[serde(default)]
    audio: u8,
}

async fn stream(State(shared): State<Shared>, Query(query): Query<StreamQuery>, upgrade: WebSocketUpgrade) -> Response {
    upgrade.max_message_size(64 << 10).on_upgrade(move |socket| talk(socket, shared, query))
}

/// `{"id": 1, "set": {…}}` from the other program.
#[derive(Deserialize)]
struct Order {
    #[serde(default)]
    id: Value,
    set: Value,
}

async fn talk(mut socket: WebSocket, shared: Shared, query: StreamQuery) {
    let mut stopped = shared.stopped.clone();
    let mut state = shared.api.state.subscribe();
    state.mark_changed(); // begin with how things stand
    let mut levels = tokio::time::interval(Duration::from_millis(50));
    levels.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut voice = shared.host.listen();
    let (mut pending, mut rate) = (Vec::<u8>::new(), 0);
    // Answers come from tasks of their own: loading a voice must not hold up the sound.
    let (answers, mut answered) = mpsc::unbounded_channel::<Value>();

    loop {
        let message = tokio::select! {
            _ = async { drop(stopped.wait_for(|stop| *stop).await) } => break,
            incoming = socket.recv() => {
                let Some(Ok(incoming)) = incoming else { break };
                if let Message::Text(text) = incoming {
                    match serde_json::from_str::<Order>(&text) {
                        Ok(order) => {
                            let (shared, answers) = (shared.clone(), answers.clone());
                            tokio::spawn(async move {
                                let answer = match shared.api.change(&*shared.host, order.set).await {
                                    Ok(_) => json!({ "type": "done", "id": order.id }),
                                    Err(e) => json!({ "type": "error", "id": order.id, "error": e.1 }),
                                };
                                let _ = answers.send(answer);
                            });
                        }
                        Err(e) => { let _ = answers.send(json!({ "type": "error", "error": e.to_string() })); }
                    }
                }
                continue;
            }
            Some(answer) = answered.recv() => text(answer),
            changed = state.changed() => {
                if changed.is_err() { break }
                let now = state.borrow_and_update().clone();
                if now.is_null() { continue }
                text(json!({ "type": "state", "state": now }))
            }
            _ = levels.tick(), if query.levels != 0 => {
                let mut now = shared.host.levels();
                now["type"] = json!("levels");
                text(now)
            }
            block = voice.recv(), if query.audio != 0 => {
                // Too slow a listener misses some sound, but never falls behind.
                let block = match block {
                    Ok(block) => block,
                    Err(broadcast::error::RecvError::Lagged(_)) => { pending.clear(); continue }
                    Err(broadcast::error::RecvError::Closed) => break,
                };
                if block.sample_rate != rate {
                    rate = block.sample_rate;
                    pending.clear();
                    let format = json!({ "type": "audio", "sampleRate": rate, "channels": 1, "format": "s16le" });
                    if socket.send(text(format)).await.is_err() { break }
                }
                for s in &block.samples {
                    pending.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32_767.0) as i16).to_le_bytes());
                }
                // About 10 ms per message.
                if pending.len() < rate as usize / 100 * 2 { continue }
                Message::Binary(std::mem::take(&mut pending).into())
            }
        };
        if socket.send(message).await.is_err() {
            break;
        }
    }
}

fn text(value: Value) -> Message {
    Message::Text(value.to_string().into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    const KEY: &str = "0123456789abcdef0123";

    /// Answers changes like the interface does, except for unknown effects.
    struct Fake {
        api: std::sync::Weak<ApiServer>,
        voice: broadcast::Sender<Arc<VoiceBlock>>,
        busy: bool,
    }

    impl Host for Fake {
        fn change(&self, id: u64, change: &Value) {
            let api = self.api.upgrade().unwrap();
            if change["effect"] == "nope" {
                return api.reply(id, Some("no effect nope".into()));
            }
            api.publish(change.clone(), json!([]));
            api.reply(id, None);
        }
        fn voices(&self) -> Result<Value> {
            Ok(json!([{ "id": "v1" }]))
        }
        fn recordings(&self) -> Result<Value> {
            Ok(json!([]))
        }
        fn recording_path(&self, _: &str) -> Result<Option<PathBuf>> {
            Ok(None)
        }
        fn levels(&self) -> Value {
            json!({ "rms": 0.1 })
        }
        fn listen(&self) -> broadcast::Receiver<Arc<VoiceBlock>> {
            self.voice.subscribe()
        }
        fn voice_busy(&self) -> bool {
            self.busy
        }
        fn convert(&self, samples: Vec<f32>, _: u32, pitch: Option<f32>) -> Work<Vec<f32>> {
            let gain = pitch.unwrap_or(1.0);
            Box::pin(async move { Ok(samples.iter().map(|s| s * gain).collect()) })
        }
    }

    fn server(busy: bool) -> (Arc<ApiServer>, u16) {
        let api = Arc::new(ApiServer::default());
        let host = Arc::new(Fake { api: Arc::downgrade(&api), voice: broadcast::channel(4).0, busy });
        // Port 0: any free one.
        api.apply(host, &ServerSettings { enabled: true, port: 0, key: KEY.into() });
        let status = api.status();
        assert!(status.running, "{status:?}");
        (api, status.port)
    }

    fn ask(port: u16, method: &str, path: &str, key: Option<&str>, body: &[u8]) -> (u16, Vec<u8>) {
        let mut socket = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        let key = key.map(|k| format!("Authorization: Bearer {k}\r\n")).unwrap_or_default();
        let head = format!(
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n{key}Content-Length: {}\r\n\r\n",
            body.len()
        );
        socket.write_all(head.as_bytes()).unwrap();
        socket.write_all(body).unwrap();
        let mut answer = Vec::new();
        socket.read_to_end(&mut answer).unwrap();
        let split = answer.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let status = String::from_utf8_lossy(&answer[9..12]).parse().unwrap();
        (status, answer[split + 4..].to_vec())
    }

    #[test]
    fn only_the_guide_is_open_without_the_key() {
        let (api, port) = server(false);
        api.publish(json!({ "muted": false }), json!([]));
        assert_eq!(ask(port, "GET", "/", None, b"").0, 200);
        for path in ["/v1/state", "/v1/voices", "/v1/recordings", "/v1/stream", "/v1/state?key=0123456789abcdef0123"] {
            assert_eq!(ask(port, "GET", path, None, b"").0, 401, "{path}");
        }
        assert_eq!(ask(port, "GET", "/v1/state", Some("0123456789abcdef0124"), b"").0, 401);
        assert_eq!(ask(port, "PATCH", "/v1/state", None, b"{\"muted\":true}").0, 401);
        assert_eq!(ask(port, "GET", "/v1/state", Some(KEY), b"").0, 200);
    }

    #[test]
    fn changes_go_through_the_interface() {
        let (api, port) = server(false);
        assert_eq!(ask(port, "PATCH", "/v1/state", Some(KEY), b"{\"muted\":true}").0, 503, "nothing published yet");
        api.publish(json!({ "muted": false }), json!([]));
        let (status, body) = ask(port, "PATCH", "/v1/state", Some(KEY), b"{\"muted\":true}");
        assert_eq!((status, body), (200, b"{\"muted\":true}".to_vec()));
        assert_eq!(ask(port, "PATCH", "/v1/state", Some(KEY), b"{\"effect\":\"nope\"}").0, 400);
        assert_eq!(ask(port, "PATCH", "/v1/state", Some(KEY), b"{}").0, 400);
        assert_eq!(ask(port, "PATCH", "/v1/state", Some(KEY), b"loud").0, 400);
        assert!(api.waiting.lock().is_empty());
    }

    #[test]
    fn converts_a_wav_file_unless_the_voice_is_live() {
        let wav = write_wav(&[0.5; 4800], 48_000).unwrap();
        let (_api, port) = server(false);
        let (status, body) = ask(port, "POST", "/v1/convert?pitch=0.5", Some(KEY), &wav);
        assert_eq!(status, 200);
        let (samples, rate) = read_wav(&body).unwrap();
        assert_eq!((samples.len(), rate), (4800, 48_000));
        assert!((samples[100] - 0.25).abs() < 1e-3);
        assert_eq!(ask(port, "POST", "/v1/convert", Some(KEY), b"not a wav").0, 400);
        assert_eq!(ask(port, "POST", "/v1/convert?pitch=99", Some(KEY), &wav).0, 400);

        let (_api, port) = server(true);
        assert_eq!(ask(port, "POST", "/v1/convert", Some(KEY), &wav).0, 409);
    }

    #[test]
    fn says_why_it_cannot_run_and_stops_when_switched_off() {
        let (api, port) = server(false);
        let host = Arc::new(Fake { api: Arc::downgrade(&api), voice: broadcast::channel(4).0, busy: false });
        let other = Arc::new(ApiServer::default());
        other.apply(host.clone(), &ServerSettings { enabled: true, port, key: KEY.into() });
        assert!(other.status().problem.unwrap().contains("in use"));
        other.apply(host.clone(), &ServerSettings { enabled: true, port: 0, key: "short".into() });
        assert!(!other.status().running);

        api.apply(host, &ServerSettings { enabled: false, port: 0, key: KEY.into() });
        assert!(!api.status().running);
        let closed = (0..40).any(|_| {
            std::thread::sleep(Duration::from_millis(50));
            std::net::TcpStream::connect(("127.0.0.1", port)).is_err()
        });
        assert!(closed);
    }
}
