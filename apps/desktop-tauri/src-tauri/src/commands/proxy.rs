use std::collections::HashMap;

use serde::Deserialize;
use tauri::State;

use crate::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetStreamHeadersArgs {
    pub url: String,
    pub headers: HashMap<String, String>,
}

#[tauri::command]
pub fn proxy_get_base_url(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.proxy_base_url.clone())
}

#[tauri::command]
pub fn proxy_set_stream_headers(
    state: State<'_, AppState>,
    args: SetStreamHeadersArgs,
) -> Result<(), String> {
    state
        .proxy_state
        .register_stream_headers(&args.url, args.headers);
    Ok(())
}
