use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),

    #[error("Invalid URL: {0}")]
    InvalidUrl(String),

    #[error("Blocked SSRF target: {0}")]
    BlockedHost(String),

    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Invalid input: {0}")]
    InvalidInput(String),
}

pub type CoreResult<T> = Result<T, CoreError>;

/// IPC envelope matching `@common/types` `IpcResult<T>`.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "ok")]
pub enum IpcResult<T: Serialize> {
    #[serde(rename = "true")]
    Ok { value: T },
    #[serde(rename = "false")]
    Err { error: String },
}

impl<T: Serialize> IpcResult<T> {
    pub fn from_core(result: CoreResult<T>) -> Self {
        match result {
            Ok(value) => Self::Ok { value },
            Err(err) => Self::Err {
                error: err.to_string(),
            },
        }
    }
}
