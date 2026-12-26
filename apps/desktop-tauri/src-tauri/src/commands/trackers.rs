use autakimi_core::EpisodeSkipTimes;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::State;

use crate::AppState;

const ANILIST_TOKEN_KEY: &str = "anilist_token";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchAniListArgs {
    pub query: String,
    #[serde(rename = "type", default = "default_media_type")]
    pub media_type: String,
}

fn default_media_type() -> String {
    "MANGA".to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAniListArgs {
    pub media_id: i64,
    pub status: Option<String>,
    pub progress: Option<i64>,
    pub score: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkipTimesArgs {
    pub mal_id: Option<u64>,
    pub episode: Option<u32>,
}

fn read_anilist_token(state: &AppState) -> Option<String> {
    state
        .core
        .db
        .get_setting(ANILIST_TOKEN_KEY)
        .ok()
        .flatten()
        .filter(|t| !t.trim().is_empty())
}

#[tauri::command]
pub fn tracker_set_token_anilist(state: State<'_, AppState>, token: String) -> Result<(), String> {
    state
        .core
        .db
        .set_setting(ANILIST_TOKEN_KEY, token.trim())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn tracker_logout_anilist(state: State<'_, AppState>) -> Result<(), String> {
    state
        .core
        .db
        .set_setting(ANILIST_TOKEN_KEY, "")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn tracker_get_user_anilist(state: State<'_, AppState>) -> Result<Option<Value>, String> {
    let Some(token) = read_anilist_token(&state) else {
        return Ok(None);
    };
    let query = r#"query { Viewer { id name avatar { large } } }"#;
    let res = state
        .tracker
        .anilist_graphql(query, json!({}), Some(&token))
        .await
        .map_err(|e| e.to_string())?;
    Ok(res.get("data").and_then(|d| d.get("Viewer")).cloned())
}

#[tauri::command]
pub async fn tracker_search_anilist(
    state: State<'_, AppState>,
    args: SearchAniListArgs,
) -> Result<Vec<Value>, String> {
    let token = read_anilist_token(&state);
    let query = r#"
        query ($search: String, $type: MediaType) {
          Page(perPage: 20) {
            media(search: $search, type: $type) {
              id
              idMal
              title { romaji english native }
              coverImage { large medium }
              episodes
              chapters
              status
              averageScore
            }
          }
        }
    "#;
    let vars = json!({
        "search": args.query,
        "type": args.media_type.to_ascii_uppercase()
    });
    let res = state
        .tracker
        .anilist_graphql(query, vars, token.as_deref())
        .await
        .map_err(|e| e.to_string())?;

    let items = res
        .get("data")
        .and_then(|d| d.get("Page"))
        .and_then(|p| p.get("media"))
        .and_then(|m| m.as_array())
        .cloned()
        .unwrap_or_default();
    Ok(items)
}

#[tauri::command]
pub async fn tracker_get_media_anilist(
    state: State<'_, AppState>,
    media_id: i64,
) -> Result<Option<Value>, String> {
    let token = read_anilist_token(&state);
    let query = r#"
        query ($id: Int) {
          Media(id: $id) {
            id
            idMal
            title { romaji english native }
            coverImage { large medium }
            episodes
            chapters
            status
            averageScore
            mediaListEntry { status progress score }
          }
        }
    "#;
    let res = state
        .tracker
        .anilist_graphql(query, json!({ "id": media_id }), token.as_deref())
        .await
        .map_err(|e| e.to_string())?;
    Ok(res.get("data").and_then(|d| d.get("Media")).cloned())
}

#[tauri::command]
pub async fn tracker_update_anilist(
    state: State<'_, AppState>,
    args: UpdateAniListArgs,
) -> Result<Value, String> {
    let token = read_anilist_token(&state)
        .ok_or_else(|| "AniList token not configured".to_string())?;

    let mutation = r#"
        mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $score: Float) {
          SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, score: $score) {
            id
            status
            progress
            score
          }
        }
    "#;
    let vars = json!({
        "mediaId": args.media_id,
        "status": args.status,
        "progress": args.progress,
        "score": args.score
    });
    state
        .tracker
        .anilist_graphql(mutation, vars, Some(&token))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn tracker_get_skip_times(
    state: State<'_, AppState>,
    args: SkipTimesArgs,
) -> Result<Option<EpisodeSkipTimes>, String> {
    let (Some(mal_id), Some(episode)) = (args.mal_id, args.episode) else {
        return Ok(None);
    };
    state
        .tracker
        .get_skip_times(mal_id, episode)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn tracker_process_queue(state: State<'_, AppState>) -> Result<Value, String> {
    let Some(token) = read_anilist_token(&state) else {
        return Ok(json!({ "processed": 0, "failed": 0 }));
    };
    let items = state
        .core
        .db
        .get_anilist_queue()
        .map_err(|e| e.to_string())?;

    let mutation = r#"
        mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $score: Float) {
          SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, score: $score) {
            id
            status
            progress
            score
          }
        }
    "#;

    let mut processed = 0usize;
    let mut failed = 0usize;
    for item in items {
        let vars = json!({
            "mediaId": item.media_id,
            "status": item.status,
            "progress": item.progress,
            "score": item.score
        });
        match state
            .tracker
            .anilist_graphql(mutation, vars, Some(&token))
            .await
        {
            Ok(_) => {
                let _ = state.core.db.remove_anilist_queue_item(item.id);
                processed += 1;
            }
            Err(err) => {
                let _ = state
                    .core
                    .db
                    .record_anilist_queue_error(item.id, &err.to_string());
                failed += 1;
            }
        }
    }

    Ok(json!({ "processed": processed, "failed": failed }))
}
