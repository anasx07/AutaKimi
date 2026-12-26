use std::sync::{Arc, Mutex};

use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::AppState;

const DEFAULT_DISCORD_CLIENT_ID: &str = "1366859782274908160";

#[derive(Default)]
pub struct DiscordRpcState {
    client: Option<DiscordIpcClient>,
    enabled: bool,
    connected: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordActivityInput {
    pub title: Option<String>,
    pub details: Option<String>,
    pub state: Option<String>,
    pub media_type: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub enabled: bool,
    pub connected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn ensure_connected(inner: &mut DiscordRpcState) -> Result<&mut DiscordIpcClient, String> {
    if inner.client.is_none() {
        let client_id = std::env::var("AUTAKIMI_DISCORD_CLIENT_ID")
            .unwrap_or_else(|_| DEFAULT_DISCORD_CLIENT_ID.to_string());
        let mut client = DiscordIpcClient::new(&client_id).map_err(|e| e.to_string())?;
        client.connect().map_err(|e| e.to_string())?;
        inner.connected = true;
        inner.client = Some(client);
    }
    inner
        .client
        .as_mut()
        .ok_or_else(|| "Discord client not initialized".to_string())
}

pub fn new_discord_state() -> Arc<Mutex<DiscordRpcState>> {
    Arc::new(Mutex::new(DiscordRpcState::default()))
}

#[tauri::command]
pub fn discord_set_activity(
    state: State<'_, AppState>,
    input: DiscordActivityInput,
) -> Result<DiscordRpcStatus, String> {
    let mut guard = state
        .discord
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    guard.enabled = true;

    let details_text = input
        .details
        .or(input.title)
        .unwrap_or_else(|| "Browsing AutaKimi".to_string());
    let state_text = input.state.unwrap_or_else(|| {
        match input.media_type.as_deref() {
            Some("anime") => "Watching Anime".to_string(),
            Some("manga") => "Reading Manga".to_string(),
            _ => "Idle".to_string(),
        }
    });

    match ensure_connected(&mut guard) {
        Ok(client) => {
            let payload = activity::Activity::new()
                .details(&details_text)
                .state(&state_text);
            if let Err(err) = client.set_activity(payload) {
                guard.connected = false;
                guard.client = None;
                return Ok(DiscordRpcStatus {
                    enabled: true,
                    connected: false,
                    error: Some(err.to_string()),
                });
            }
            Ok(DiscordRpcStatus {
                enabled: true,
                connected: true,
                error: None,
            })
        }
        Err(err) => Ok(DiscordRpcStatus {
            enabled: true,
            connected: false,
            error: Some(err),
        }),
    }
}

#[tauri::command]
pub fn discord_clear(state: State<'_, AppState>) -> Result<DiscordRpcStatus, String> {
    let mut guard = state
        .discord
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    if let Some(client) = guard.client.as_mut() {
        let _ = client.clear_activity();
    }
    Ok(DiscordRpcStatus {
        enabled: guard.enabled,
        connected: guard.connected,
        error: None,
    })
}

#[tauri::command]
pub fn discord_get_status(state: State<'_, AppState>) -> Result<DiscordRpcStatus, String> {
    let guard = state
        .discord
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    Ok(DiscordRpcStatus {
        enabled: guard.enabled,
        connected: guard.connected,
        error: None,
    })
}
