//! Shared app state and wire types.

use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: u64,
    pub thumbnail: String,
    pub source: String,
    pub source_id: String,
    pub stream_url: String,
    pub bitrate: String,
    pub play_count: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    pub plain_lyrics: Option<String>,
    pub synced_lyrics: Option<String>,
    pub track_name: String,
    pub artist_name: String,
}

/// Cheap to clone (Arcs + reqwest client).
#[derive(Clone)]
pub struct AppState {
    pub http: reqwest::Client,
    pub downloads_dir: Arc<Mutex<Option<PathBuf>>>,
    /// Shellbeats daemon client (the Linux engine).
    pub shellbeats: crate::shellbeats::Daemon,
}

impl AppState {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(30))
            .build()
            .expect("failed to build HTTP client");
        Self {
            http,
            downloads_dir: Arc::new(Mutex::new(None)),
            shellbeats: crate::shellbeats::Daemon::default(),
        }
    }
}
