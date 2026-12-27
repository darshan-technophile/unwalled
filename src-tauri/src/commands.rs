//! Tauri commands the frontend calls. Contract:
//! - search_tracks{query, limit} -> Track[]
//! - trending_tracks{limit} -> Track[]
//! - get_lyrics{title, artist, duration} -> Lyrics | null
//! - download_track{videoId, title, artist} -> path string,
//!   emits "download-progress" {videoId, downloaded, total}
//! - list_downloads{} -> LocalFile[]
//! - delete_download{path}
//! - open_downloads_folder{}
//! - downloads_dir{} -> path string
//! - sb_play_local{path, title} -> {ok, local, path}
//! - search_suggestions{query} -> string[] (best-effort, [] on failure)
//! - fetch_url_text{url} -> page text (public pages, ~4 MB cap)
//! - scan_folder{path} -> ScannedLocalFile[] (recursive, 500 cap)
//! - set_mini_window{on} / open_external{url} (github/instagram only)
//! - mpris_update{update} -> () (media-controls state to D-Bus;
//!   controls come back as `mpris-control` events, see mpris.rs)
//! All JSON is camelCase; errors reject with a human-readable string.
//!
//! Linux-only: search/trending/downloads and all playback go through
//! the Shellbeats daemon (see shellbeats.rs). Lyrics come from
//! LRCLIB (lyrics.rs).

use crate::lyrics;
use crate::state::{AppState, Lyrics, Track};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFile {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub video_id: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    video_id: String,
    downloaded: u64,
    total: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedLocalFile {
    pub path: String,
    pub name: String,
    pub title: String,
    pub artist: String,
    pub size: u64,
}

/// Audio containers the local library recognises. Mirrors
/// AUDIO_EXTENSIONS in src/utils/trackRouting.ts; keep in sync.
const AUDIO_EXTENSIONS: [&str; 10] = [
    "mp3", "m4a", "mp4", "webm", "ogg", "opus", "flac", "wav", "aac", "mkv",
];

const BROWSER_UA: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 \
    (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn is_audio_path(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => AUDIO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

/// Same rule as the daemon's is_valid_video_id: 11 chars [A-Za-z0-9_-].
fn is_valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn require_video_id(id: &str) -> Result<(), String> {
    if is_valid_video_id(id) {
        Ok(())
    } else {
        Err(format!(
            "'{id}' is not a valid video id, so it cannot be streamed or downloaded. \
             local files play from disk instead."
        ))
    }
}

/// "Artist - Title [videoid].mp3" -> ("Title", "Artist").
/// Mirrors parseLocalFileName in src/utils/trackRouting.ts.
fn parse_local_file_name(name: &str) -> (String, String) {
    let stem = name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name);
    let mut cleaned = stem.trim();
    if cleaned.ends_with(']') {
        if let Some(open) = cleaned.rfind('[') {
            let inner = &cleaned[open + 1..cleaned.len() - 1];
            if is_valid_video_id(inner) {
                cleaned = cleaned[..open].trim_end().trim_end_matches('_').trim_end();
            }
        }
    }
    match cleaned.split_once(" - ") {
        Some((artist, title)) if !artist.trim().is_empty() && !title.trim().is_empty() => {
            (title.trim().to_string(), artist.trim().to_string())
        }
        _ if !cleaned.is_empty() => (cleaned.to_string(), "unknown artist".to_string()),
        _ => (name.to_string(), "unknown artist".to_string()),
    }
}

/// Percent-encode a query component (RFC 3986 unreserved set kept).
fn url_encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[tauri::command]
pub async fn search_tracks(
    state: State<'_, AppState>,
    query: String,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    daemon_search(&state, &query, limit.unwrap_or(25)).await
}

/// Shellbeats search -> Unwalled Track shape. Shellbeats/yt-dlp gives
/// title + video_id + duration; artist is split from "Artist - Title"
/// when present, thumbnail is the standard YouTube still.
async fn daemon_search(
    state: &AppState,
    query: &str,
    limit: u32,
) -> Result<Vec<Track>, String> {
    let resp = state
        .shellbeats
        .request(
            "search",
            json!({ "query": query, "limit": limit.clamp(1, 50) }),
            Duration::from_secs(90),
        )
        .await?;
    if resp.get("yt_blocked").and_then(Value::as_bool) == Some(true) {
        return Err(
            "YouTube is bot-checking this connection (sign-in required).              Configure cookies in ~/.shellbeats/config.json or try again later."
                .to_string(),
        );
    }
    let mut tracks = Vec::new();
    if let Some(results) = resp.get("results").and_then(Value::as_array) {
        for r in results {
            let video_id = r.get("video_id").and_then(Value::as_str).unwrap_or("");
            if video_id.is_empty() {
                continue;
            }
            let title = r
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("youtube track")
                .to_string();
            let artist = match title.split_once(" - ") {
                Some((left, _)) if left.chars().count() <= 60 => left.trim().to_string(),
                _ => "youtube creator".to_string(),
            };
            tracks.push(Track {
                id: format!("yt_{video_id}"),
                title,
                artist,
                album: String::new(),
                duration: r.get("duration").and_then(Value::as_u64).unwrap_or(0),
                thumbnail: format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"),
                source: "youtube".to_string(),
                source_id: video_id.to_string(),
                stream_url: String::new(),
                bitrate: String::new(),
                play_count: 0,
            });
        }
    }
    Ok(tracks)
}

#[tauri::command]
pub async fn trending_tracks(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    // yt-dlp has no trending feed extractor; the home list is a
    // Shellbeats search for current hits. Honest, if approximate.
    // DS confirmed 2026-12-18 this works on the Pi; leave it.
    daemon_search(&state, "trending music hits", limit.unwrap_or(24)).await
}

#[tauri::command]
pub async fn get_lyrics(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    duration: Option<f64>,
) -> Result<Option<Lyrics>, String> {
    lyrics::fetch_lyrics(&state, &title, &artist, duration).await
}

/// Downloads live in Shellbeats' folder, ~/Music/shellbeats.
async fn resolve_downloads_dir(app: &AppHandle, state: &AppState) -> Result<PathBuf, String> {
    // Shellbeats' download dir (config download_path default).
    let _ = app;
    let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".to_string());
    let dir = PathBuf::from(home).join("Music").join("shellbeats");
    let _ = std::fs::create_dir_all(&dir);
    let mut guard = state.downloads_dir.lock().await;
    *guard = Some(dir.clone());
    Ok(dir)
}


#[tauri::command]
pub async fn downloads_dir(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    let dir = resolve_downloads_dir(&app, &state).await?;
    Ok(dir.to_string_lossy().into_owned())
}


#[tauri::command]
pub async fn download_track(
    app: AppHandle,
    state: State<'_, AppState>,
    video_id: String,
    title: String,
    artist: String,
) -> Result<String, String> {
    require_video_id(&video_id)?;
    daemon_download(&app, &state, &video_id, &title, &artist).await
}


/// Linux download: queue it in Shellbeats (yt-dlp -x --audio-format
/// mp3 into ~/Music/shellbeats) and wait for its worker. Progress is
/// indeterminate (Shellbeats exposes queue state, not bytes), so the
/// frontend sees 0 until the finished file's real size arrives.
async fn daemon_download(
    app: &AppHandle,
    state: &AppState,
    video_id: &str,
    title: &str,
    artist: &str,
) -> Result<String, String> {
    let full_title = if artist.is_empty() || artist == "youtube creator" {
        title.to_string()
    } else if title.to_lowercase().starts_with(&artist.to_lowercase()) {
        title.to_string()
    } else {
        format!("{artist} - {title}")
    };
    let resp = state
        .shellbeats
        .request(
            "queue_download",
            json!({ "video_id": video_id, "title": full_title, "playlist": "" }),
            Duration::from_secs(30),
        )
        .await?;
    let filename = resp
        .get("filename")
        .and_then(Value::as_str)
        .ok_or("shellbeats did not return a download filename")?
        .to_string();
    let download_path = resp
        .get("download_path")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or(resolve_downloads_dir(app, state).await?);
    let final_path = download_path.join(&filename);
    let emit = |downloaded: u64, total: u64| {
        let _ = app.emit(
            "download-progress",
            DownloadProgress {
                video_id: video_id.to_string(),
                downloaded,
                total,
            },
        );
    };
    emit(0, 0);
    // Already on disk (queue_download reports already_present).
    if resp.get("already_present").and_then(Value::as_bool) == Some(true)
        && final_path.exists()
    {
        let size = std::fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);
        emit(size, size);
        return Ok(final_path.to_string_lossy().into_owned());
    }
    for _ in 0..600 {
        tokio::time::sleep(Duration::from_secs(1)).await;
        let resp = state
            .shellbeats
            .request("downloads", json!({}), Duration::from_secs(15))
            .await?;
        let mut status = "";
        if let Some(tasks) = resp.get("tasks").and_then(Value::as_array) {
            for t in tasks {
                if t.get("video_id").and_then(Value::as_str) == Some(video_id)
                    && t.get("playlist").and_then(Value::as_str) == Some("")
                {
                    status = t.get("status").and_then(Value::as_str).unwrap_or("");
                }
            }
        }
        match status {
            "completed" => {
                let size = std::fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);
                if size == 0 {
                    return Err("shellbeats reported the download complete but the file is missing".to_string());
                }
                emit(size, size);
                return Ok(final_path.to_string_lossy().into_owned());
            }
            "failed" => {
                return Err(
                    "shellbeats download failed (yt-dlp error; see ~/.shellbeats/shellbeats.log)"
                        .to_string(),
                );
            }
            _ => emit(0, 0),
        }
    }
    Err("shellbeats download timed out after 10 minutes".to_string())
}


/// Parse the [videoId] suffix from "Artist - Title [videoId].m4a".
fn video_id_from_filename(name: &str) -> Option<String> {
    let stem = name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name);
    let open = stem.rfind('[')?;
    let close = stem.rfind(']')?;
    if close != stem.len() - 1 || close <= open + 1 {
        return None;
    }
    let id = &stem[open + 1..close];
    if id.len() == 11
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        Some(id.to_string())
    } else {
        None
    }
}

struct EntryShim {
    path: PathBuf,
    name: String,
}

#[tauri::command]
pub async fn list_downloads(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<LocalFile>, String> {
    let dir = resolve_downloads_dir(&app, &state).await?;
    let mut files: Vec<(std::time::SystemTime, LocalFile)> = Vec::new();
    // Recursive: Shellbeats files live in the root and in per-playlist
    // subdirectories; the old engine used a flat folder.
    fn collect(dir: &Path, depth: usize, out: &mut Vec<std::path::PathBuf>) {
        if depth > 3 {
            return;
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    collect(&path, depth + 1, out);
                } else if path.is_file() {
                    out.push(path);
                }
            }
        }
    }
    let mut paths = Vec::new();
    collect(&dir, 0, &mut paths);
    for path in paths {
        let entry_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let entry = EntryShim { path: path.clone(), name: entry_name };
        if !path.is_file() {
            continue;
        }
        let name = entry.name.clone();
        if !is_audio_path(&path) {
            continue;
        }
        let metadata = match std::fs::metadata(&entry.path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified = metadata
            .modified()
            .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
        files.push((
            modified,
            LocalFile {
                path: path.to_string_lossy().into_owned(),
                video_id: video_id_from_filename(&name),
                name,
                size: metadata.len(),
            },
        ));
    }
    // Newest first.
    files.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(files.into_iter().map(|(_, f)| f).collect())
}

#[tauri::command]
pub async fn delete_download(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<(), String> {
    let dir = resolve_downloads_dir(&app, &state).await?;
    let target = PathBuf::from(&path);
    // Only delete inside the downloads dir.
    let canonical_dir = dir
        .canonicalize()
        .map_err(|e| format!("downloads folder unavailable: {e}"))?;
    let canonical_target = target
        .canonicalize()
        .map_err(|_| "that download no longer exists".to_string())?;
    if !canonical_target.starts_with(&canonical_dir) {
        return Err("refusing to delete a file outside the downloads folder".to_string());
    }
    std::fs::remove_file(&canonical_target)
        .map_err(|e| format!("could not delete the download: {e}"))
}

#[tauri::command]
pub async fn open_downloads_folder(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let dir = resolve_downloads_dir(&app, &state).await?;
    std::process::Command::new("xdg-open")
        .arg(&dir)
        .spawn()
        .map_err(|e| format!("could not open the downloads folder: {e}"))?;
    Ok(())
}

// --- Shellbeats playback commands ------------------------------------------
// Thin forwards to the daemon.

#[tauri::command]
pub async fn sb_play(
    state: State<'_, AppState>,
    video_id: String,
    title: String,
    playlist: Option<String>,
) -> Result<Value, String> {
    // Defense in depth: a local-<path> id must never reach the daemon
    // as a video_id (that was the "invalid video id" local-mp3 bug).
    require_video_id(&video_id)?;
    state
        .shellbeats
        .request(
            "play",
            json!({ "video_id": video_id, "title": title, "playlist": playlist.unwrap_or_default() }),
            Duration::from_secs(30),
        )
        .await
}

#[tauri::command]
pub async fn sb_pause(
    state: State<'_, AppState>,
    paused: Option<bool>,
) -> Result<Value, String> {
    let args = match paused {
        Some(p) => json!({ "paused": p }),
        None => json!({}),
    };
    state
        .shellbeats
        .request("pause", args, Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_resume(state: State<'_, AppState>) -> Result<Value, String> {
    state
        .shellbeats
        .request("resume", json!({}), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_stop(state: State<'_, AppState>) -> Result<Value, String> {
    state
        .shellbeats
        .request("stop", json!({}), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_seek(
    state: State<'_, AppState>,
    seconds: f64,
    absolute: bool,
) -> Result<Value, String> {
    state
        .shellbeats
        .request(
            "seek",
            json!({ "seconds": seconds, "absolute": absolute }),
            Duration::from_secs(15),
        )
        .await
}

/// Frontend volume is 0..1; mpv/daemon volume is 0..100.
#[tauri::command]
pub async fn sb_volume(state: State<'_, AppState>, volume: f64) -> Result<Value, String> {
    state
        .shellbeats
        .request(
            "volume",
            json!({ "volume": (volume.clamp(0.0, 1.0) * 100.0) }),
            Duration::from_secs(15),
        )
        .await
}

#[tauri::command]
pub async fn sb_mute(state: State<'_, AppState>, muted: bool) -> Result<Value, String> {
    state
        .shellbeats
        .request("mute", json!({ "muted": muted }), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_set_eq(
    state: State<'_, AppState>,
    bands: Vec<f64>,
) -> Result<Value, String> {
    state
        .shellbeats
        .request("set_eq", json!({ "bands": bands }), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_status(state: State<'_, AppState>) -> Result<Value, String> {
    state
        .shellbeats
        .request("status", json!({}), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_playlists(state: State<'_, AppState>) -> Result<Value, String> {
    state
        .shellbeats
        .request("playlists", json!({}), Duration::from_secs(15))
        .await
}

#[tauri::command]
pub async fn sb_playlist_songs(
    state: State<'_, AppState>,
    playlist: String,
) -> Result<Value, String> {
    state
        .shellbeats
        .request(
            "playlist_songs",
            json!({ "playlist": playlist }),
            Duration::from_secs(15),
        )
        .await
}

#[tauri::command]
pub async fn sb_playlist_add(
    state: State<'_, AppState>,
    playlist: String,
    video_id: String,
    title: String,
    duration: u64,
) -> Result<Value, String> {
    require_video_id(&video_id)?;
    state
        .shellbeats
        .request(
            "playlist_add",
            json!({
                "playlist": playlist,
                "video_id": video_id,
                "title": title,
                "duration": duration,
            }),
            Duration::from_secs(30),
        )
        .await
}

// --- Local playback, suggestions, page fetch, folder scan, window ----

/// Play a local audio file through the daemon's play_local{path,title}.
/// The daemon answers a bare {ok:true}; normalise to the same shape
/// sb_play returns ({ok, local, path}) so the frontend sees one shape.
#[tauri::command]
pub async fn sb_play_local(
    state: State<'_, AppState>,
    path: String,
    title: String,
) -> Result<Value, String> {
    let file = PathBuf::from(&path);
    if !file.is_file() {
        return Err(format!("that local file no longer exists: {path}"));
    }
    if !is_audio_path(&file) {
        return Err(format!("that file is not a supported audio file: {path}"));
    }
    state
        .shellbeats
        .request(
            "play_local",
            json!({ "path": path, "title": title }),
            Duration::from_secs(30),
        )
        .await?;
    Ok(json!({ "ok": true, "local": true, "path": path }))
}

/// Search-as-you-type suggestions from YouTube's suggest endpoint.
/// Best-effort: every failure is an empty list, never an error the
/// search box has to handle.
#[tauri::command]
pub async fn search_suggestions(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<String>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let url = format!(
        "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q={}",
        url_encode_component(query)
    );
    let resp = match state
        .http
        .get(&url)
        .header("User-Agent", BROWSER_UA)
        .timeout(Duration::from_secs(5))
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return Ok(Vec::new()),
    };
    // Shape: ["query", ["suggestion", ...], ...]
    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => return Ok(Vec::new()),
    };
    let mut out: Vec<String> = Vec::new();
    if let Some(items) = body.get(1).and_then(Value::as_array) {
        for item in items {
            if let Some(s) = item.as_str() {
                let s = s.trim();
                if !s.is_empty() && !out.iter().any(|o| o == s) {
                    out.push(s.to_string());
                }
            }
            if out.len() >= 8 {
                break;
            }
        }
    }
    Ok(out)
}

/// Fetch a public page as text for playlist import (public
/// Spotify/Apple/YouTube pages). No cookies or auth are sent, so
/// login-walled pages return their public shell. Capped at ~4 MB.
#[tauri::command]
pub async fn fetch_url_text(
    state: State<'_, AppState>,
    url: String,
) -> Result<String, String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("only http(s) links can be imported".to_string());
    }
    let mut resp = state
        .http
        .get(&url)
        .header("User-Agent", BROWSER_UA)
        .header("Accept", "text/html,application/xhtml+xml")
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("could not fetch that link: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!(
            "that link answered {} ({}), so there is nothing to import",
            status.as_u16(),
            status.canonical_reason().unwrap_or("error")
        ));
    }
    const MAX_BYTES: usize = 4 * 1024 * 1024;
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("could not read that page: {e}"))?
    {
        if buf.len() + chunk.len() > MAX_BYTES {
            return Err("that page is too large to import (over 4 MB)".to_string());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

/// Recursively scan a folder for audio files (std fs only, capped at
/// 500 files, hidden directories skipped, symlinked dirs not followed
/// so a link cycle cannot loop the scan).
#[tauri::command]
pub async fn scan_folder(path: String) -> Result<Vec<ScannedLocalFile>, String> {
    let expanded = if path == "~" {
        std::env::var("HOME").unwrap_or_else(|_| path.clone())
    } else if let Some(rest) = path.strip_prefix("~/") {
        match std::env::var("HOME") {
            Ok(home) => format!("{home}/{rest}"),
            Err(_) => path.clone(),
        }
    } else {
        path.clone()
    };
    let root = PathBuf::from(&expanded);
    if !root.is_dir() {
        return Err(format!("that folder does not exist: {expanded}"));
    }
    const MAX_FILES: usize = 500;
    let mut found: Vec<ScannedLocalFile> = Vec::new();
    let mut stack: Vec<PathBuf> = vec![root];
    while let Some(dir) = stack.pop() {
        if found.len() >= MAX_FILES {
            break;
        }
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(_) => continue,
        };
        for entry in entries.flatten() {
            if found.len() >= MAX_FILES {
                break;
            }
            let entry_path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            let file_type = match entry.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            if file_type.is_dir() {
                if !name.starts_with('.') {
                    stack.push(entry_path);
                }
            } else if (file_type.is_file() || file_type.is_symlink())
                && !name.starts_with('.')
                && is_audio_path(&entry_path)
                && entry_path.is_file()
            {
                let size = std::fs::metadata(&entry_path).map(|m| m.len()).unwrap_or(0);
                let (title, artist) = parse_local_file_name(&name);
                found.push(ScannedLocalFile {
                    path: entry_path.to_string_lossy().into_owned(),
                    name,
                    title,
                    artist,
                    size,
                });
            }
        }
    }
    found.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(found)
}

/// Mini player window: shrink + always-on-top, or restore the
/// tauri.conf.json default size (1280x800, min 360x600). The frontend
/// owns remembering that mini mode is on; Rust just applies it.
#[tauri::command]
pub async fn set_mini_window(app: AppHandle, on: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("the main window is not available")?;
    if on {
        window
            .set_min_size(Some(LogicalSize::new(320.0, 180.0)))
            .map_err(|e| format!("could not shrink the window: {e}"))?;
        window
            .set_size(LogicalSize::new(380.0, 220.0))
            .map_err(|e| format!("could not shrink the window: {e}"))?;
        window
            .set_always_on_top(true)
            .map_err(|e| format!("could not keep the window on top: {e}"))?;
        // Best-effort bottom-right placement; a WM may ignore it.
        if let Ok(Some(monitor)) = window.current_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size();
            let x = size.width as f64 / scale - 380.0 - 16.0;
            let y = size.height as f64 / scale - 220.0 - 16.0;
            if x > 0.0 && y > 0.0 {
                let _ = window.set_position(LogicalPosition::new(x, y));
            }
        }
    } else {
        window
            .set_always_on_top(false)
            .map_err(|e| format!("could not restore the window: {e}"))?;
        window
            .set_min_size(Some(LogicalSize::new(360.0, 600.0)))
            .map_err(|e| format!("could not restore the window: {e}"))?;
        window
            .set_size(LogicalSize::new(1280.0, 800.0))
            .map_err(|e| format!("could not restore the window: {e}"))?;
    }
    Ok(())
}

/// Open a leave-a-star / follow link in the system browser. Only the
/// project's own GitHub and Instagram prefixes are allowed; this is
/// not a general-purpose URL opener.
#[tauri::command]
pub async fn open_external(url: String) -> Result<(), String> {
    const ALLOWED: [&str; 2] = ["https://github.com/", "https://www.instagram.com/"];
    if !ALLOWED.iter().any(|prefix| url.starts_with(prefix)) {
        return Err("that link cannot be opened from here".to_string());
    }
    std::process::Command::new("xdg-open")
        .arg(&url)
        .spawn()
        .map_err(|e| format!("could not open the link: {e}"))?;
    Ok(())
}

/// Push playback state to the MPRIS player (metadata, status,
/// position) so the desktop media widget / media keys / playerctl
/// track the app. Fire-and-forget: registration or D-Bus failures
/// are logged in mpris.rs and never reject into playback code.
#[tauri::command]
pub async fn mpris_update(
    app: AppHandle,
    state: State<'_, crate::mpris::MprisShared>,
    update: crate::mpris::MprisUpdate,
) -> Result<(), String> {
    state.update(|| crate::mpris_handler(app.clone()), &update);
    Ok(())
}
