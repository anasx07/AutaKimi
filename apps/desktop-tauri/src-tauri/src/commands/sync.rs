use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::sync::{Arc, Mutex};

use autakimi_core::{
    compute_challenge_hmac, generate_challenge_nonce, verify_challenge_hmac, AutaKimiCore,
    Extension, HistoryEntry, LibraryEntry, ListQueryArgs, MAX_SYNC_PAYLOAD_BYTES,
};
use axum::body::Bytes;
use axum::extract::State as AxumState;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;
use tokio::sync::oneshot;

use crate::AppState;

#[derive(Default)]
pub struct SyncServerState {
    running: bool,
    port: u16,
    host: String,
    secret: String,
    connected_clients: usize,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

pub fn new_sync_state() -> Arc<Mutex<SyncServerState>> {
    Arc::new(Mutex::new(SyncServerState::default()))
}

impl SyncServerState {
    pub fn is_running(&self) -> bool {
        self.running
    }
}

#[derive(Clone)]
struct SyncRouteState {
    core: Arc<AutaKimiCore>,
    secret: String,
    nonces: Arc<Mutex<HashMap<String, std::time::Instant>>>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncSnapshot {
    library: Vec<LibraryEntry>,
    history: Vec<HistoryEntry>,
    settings: HashMap<String, String>,
    extensions: Vec<Extension>,
}

fn detect_lan_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(local) = sock.local_addr() {
                if let IpAddr::V4(v4) = local.ip() {
                    return v4.to_string();
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn verify_request_hmac(state: &SyncRouteState, headers: &HeaderMap) -> bool {
    let Some(nonce) = headers
        .get("x-autakimi-nonce")
        .and_then(|v| v.to_str().ok())
    else {
        return false;
    };
    let Some(sig) = headers
        .get("x-autakimi-signature")
        .and_then(|v| v.to_str().ok())
    else {
        return false;
    };

    // Consume nonce (valid for 2 minutes) to prevent replay attacks
    let valid_nonce = {
        let mut map = state.nonces.lock().unwrap_or_else(|p| p.into_inner());
        map.retain(|_, ts| ts.elapsed().as_secs() < 120);
        map.remove(nonce).is_some()
    };
    if !valid_nonce {
        return false;
    }

    verify_challenge_hmac(&state.secret, nonce, sig)
}

async fn challenge_handler(AxumState(state): AxumState<SyncRouteState>) -> Json<Value> {
    let nonce = generate_challenge_nonce();
    {
        let mut map = state.nonces.lock().unwrap_or_else(|p| p.into_inner());
        map.retain(|_, ts| ts.elapsed().as_secs() < 120);
        map.insert(nonce.clone(), std::time::Instant::now());
    }
    Json(json!({ "nonce": nonce }))
}

async fn pull_handler(
    AxumState(state): AxumState<SyncRouteState>,
    headers: HeaderMap,
) -> Result<Json<SyncSnapshot>, StatusCode> {
    if !verify_request_hmac(&state, &headers) {
        return Err(StatusCode::UNAUTHORIZED);
    }

    let library = state
        .core
        .db
        .get_library(&ListQueryArgs {
            limit: Some(100_000),
            offset: Some(0),
            media_type: None,
        })
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let history = state
        .core
        .db
        .get_history(&ListQueryArgs {
            limit: Some(100_000),
            offset: Some(0),
            media_type: None,
        })
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let settings = state
        .core
        .db
        .get_settings()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let extensions = state
        .core
        .db
        .get_extensions()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(SyncSnapshot {
        library,
        history,
        settings,
        extensions,
    }))
}

async fn push_handler(
    AxumState(state): AxumState<SyncRouteState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>, StatusCode> {
    if !verify_request_hmac(&state, &headers) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    if body.len() > MAX_SYNC_PAYLOAD_BYTES {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    let snapshot: SyncSnapshot =
        serde_json::from_slice(&body).map_err(|_| StatusCode::BAD_REQUEST)?;

    for (k, v) in &snapshot.settings {
        let _ = state.core.db.set_setting(k, v);
    }
    for ext in &snapshot.extensions {
        let _ = state.core.db.add_extension(ext);
    }
    for item in &snapshot.library {
        let _ = state.core.db.toggle_library(item);
    }
    for h in &snapshot.history {
        let _ = state.core.db.add_history(h);
    }

    Ok(Json(json!({ "success": true })))
}

#[tauri::command]
pub async fn sync_start_server(state: State<'_, AppState>) -> Result<Value, String> {
    {
        let guard = state.sync.lock().unwrap_or_else(|p| p.into_inner());
        if guard.running {
            return Ok(json!({
                "running": true,
                "host": guard.host,
                "port": guard.port
            }));
        }
    }

    let secret = generate_challenge_nonce();
    // Smoke-check HMAC helper so secret is guaranteed non-empty
    let _ = compute_challenge_hmac(&secret, "init").map_err(|e| e.to_string())?;

    let listener = match tokio::net::TcpListener::bind("0.0.0.0:47832").await {
        Ok(l) => l,
        Err(_) => tokio::net::TcpListener::bind("0.0.0.0:0")
            .await
            .map_err(|e| format!("Failed to bind LAN sync server: {e}"))?,
    };
    let addr: SocketAddr = listener.local_addr().map_err(|e| e.to_string())?;
    let host = detect_lan_ip();
    let (tx, rx) = oneshot::channel::<()>();

    let route_state = SyncRouteState {
        core: state.core.clone(),
        secret: secret.clone(),
        nonces: Arc::new(Mutex::new(HashMap::new())),
    };

    let app = Router::new()
        .route("/sync/challenge", get(challenge_handler))
        .route("/sync/pull", post(pull_handler))
        .route("/sync/push", post(push_handler))
        .with_state(route_state);

    tauri::async_runtime::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async {
                let _ = rx.await;
            })
            .await;
    });

    {
        let mut guard = state.sync.lock().unwrap_or_else(|p| p.into_inner());
        guard.running = true;
        guard.port = addr.port();
        guard.host = host.clone();
        guard.secret = secret;
        guard.connected_clients = 0;
        guard.shutdown_tx = Some(tx);
    }

    Ok(json!({
        "running": true,
        "host": host,
        "port": addr.port()
    }))
}

#[tauri::command]
pub fn sync_stop_server(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state.sync.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(tx) = guard.shutdown_tx.take() {
        let _ = tx.send(());
    }
    guard.running = false;
    guard.port = 0;
    guard.connected_clients = 0;
    Ok(())
}

#[tauri::command]
pub fn sync_get_status(state: State<'_, AppState>) -> Value {
    let guard = state.sync.lock().unwrap_or_else(|p| p.into_inner());
    json!({
        "running": guard.running,
        "host": guard.host,
        "port": guard.port,
        "connectedClients": guard.connected_clients
    })
}

#[tauri::command]
pub fn sync_get_pairing_payload(state: State<'_, AppState>) -> Result<Value, String> {
    let guard = state.sync.lock().unwrap_or_else(|p| p.into_inner());
    if !guard.running {
        return Err("Sync server is not running".into());
    }
    Ok(json!({
        "host": guard.host,
        "port": guard.port,
        "secret": guard.secret,
        "url": format!("http://{}:{}", guard.host, guard.port)
    }))
}
