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
//! All JSON is camelCase; errors reject with a human-readable string.
//!
//! On Linux/Raspberry Pi, search/downloads and all playback go
//! through the Shellbeats daemon (see shellbeats.rs); the custom
//! Innertube resolver/stream server is not used there. The one
//! exception is trending metadata (see trending_tracks below).
//! Windows and Android keep the previous native engine. Lyrics
//! (LRCLIB) are shared.

use crate::youtube::{self, AppState, Lyrics, Track};
#[cfg(not(target_os = "linux"))]
use crate::youtube::CHUNK_BYTES;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};
#[cfg(not(target_os = "linux"))]
use tauri::Manager;
#[cfg(not(target_os = "linux"))]
use tokio::io::AsyncWriteExt;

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

#[tauri::command]
pub async fn search_tracks(
    state: State<'_, AppState>,
    query: String,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    #[cfg(target_os = "linux")]
    {
        daemon_search(&state, &query, limit.unwrap_or(25)).await
    }
    #[cfg(not(target_os = "linux"))]
    {
        youtube::search_tracks(&state, &query, limit.unwrap_or(25) as usize).await
    }
}

/// Shellbeats search -> Unwalled Track shape. Shellbeats/yt-dlp gives
/// title + video_id + duration; artist is split from "Artist - Title"
/// when present, thumbnail is the standard YouTube still.
#[cfg(target_os = "linux")]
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
    #[cfg(target_os = "linux")]
    {
        // Trending metadata comes from the previous Innertube method
        // (youtube::trending_tracks: WEB search "trending music"),
        // which carries the real artist channel, duration, thumbnail
        // and view count that a Shellbeats/yt-dlp search cannot.
        // Metadata only: playback and downloads still go through the
        // Shellbeats daemon by video id. If Innertube errors or
        // returns nothing, fall back to the daemon search, logged.
        let limit = limit.unwrap_or(24);
        match youtube::trending_tracks(&state, limit as usize).await {
            Ok(tracks) if !tracks.is_empty() => Ok(tracks),
            Ok(_) => {
                eprintln!(
                    "[unwalled trending] Innertube trending returned no tracks; \
                     falling back to Shellbeats search"
                );
                daemon_search(&state, "trending music hits", limit).await
            }
            Err(e) => {
                eprintln!(
                    "[unwalled trending] Innertube trending failed ({e}); \
                     falling back to Shellbeats search"
                );
                daemon_search(&state, "trending music hits", limit).await
            }
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        youtube::trending_tracks(&state, limit.unwrap_or(24) as usize).await
    }
}

#[tauri::command]
pub async fn get_lyrics(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    duration: Option<f64>,
) -> Result<Option<Lyrics>, String> {
    youtube::fetch_lyrics(&state, &title, &artist, duration).await
}

/// Where downloads live. Desktop: ~/Music/Unwalled. Android: the
/// shared Music dir is usually not writable under scoped storage, so
/// we probe candidates in order and keep the first writable one
/// (app external/document dirs, then app-local data). The asset
/// protocol scope in tauri.conf.json covers all of these so
/// convertFileSrc playback works wherever files land.
#[cfg(target_os = "linux")]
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

#[cfg(not(target_os = "linux"))]
async fn resolve_downloads_dir(app: &AppHandle, state: &AppState) -> Result<PathBuf, String> {
    {
        let guard = state.downloads_dir.lock().await;
        if let Some(dir) = guard.as_ref() {
            return Ok(dir.clone());
        }
    }
    let path = app.path();
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(dir) = path.audio_dir() {
        candidates.push(dir.join("Unwalled"));
    }
    if let Ok(dir) = path.document_dir() {
        candidates.push(dir.join("Unwalled"));
    }
    if let Ok(dir) = path.app_local_data_dir() {
        candidates.push(dir.join("Unwalled"));
    }
    if let Ok(dir) = path.app_data_dir() {
        candidates.push(dir.join("Unwalled"));
    }
    if candidates.is_empty() {
        return Err("could not find a downloads folder on this device".to_string());
    }
    let mut chosen: Option<PathBuf> = None;
    for candidate in &candidates {
        if std::fs::create_dir_all(candidate).is_ok() {
            // create_dir_all can succeed on a read-only-ish path on
            // some platforms; prove writability with a probe file.
            let probe = candidate.join(".unwalled-write-test");
            if std::fs::write(&probe, b"ok").is_ok() {
                let _ = std::fs::remove_file(&probe);
                chosen = Some(candidate.clone());
                break;
            }
        }
    }
    let dir = chosen.unwrap_or_else(|| candidates[0].clone());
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

/// Port of safeFilenameBase from api/lib/youtube.ts.
#[cfg(not(target_os = "linux"))]
fn safe_filename_base(artist: &str, title: &str) -> String {
    let clean = |s: &str| -> String {
        let replaced: String = s
            .chars()
            .map(|c| if "\\/:*?\"<>|".contains(c) { ' ' } else { c })
            .collect();
        let collapsed = replaced.split_whitespace().collect::<Vec<_>>().join(" ");
        collapsed
            .chars()
            .take(80)
            .collect::<String>()
            .trim()
            .to_string()
    };
    let a = clean(artist);
    let mut t = clean(title);
    // YouTube titles often already start with "Artist - ".
    if !a.is_empty() {
        if let Some((left, right)) = t.split_once(" - ") {
            if left.eq_ignore_ascii_case(&a) {
                t = right.trim().to_string();
            }
        }
    }
    let base = [a, t]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" - ");
    if base.is_empty() {
        "unwalled track".to_string()
    } else {
        base
    }
}

#[tauri::command]
pub async fn download_track(
    app: AppHandle,
    state: State<'_, AppState>,
    video_id: String,
    title: String,
    artist: String,
) -> Result<String, String> {
    #[cfg(target_os = "linux")]
    {
        return daemon_download(&app, &state, &video_id, &title, &artist).await;
    }
    #[cfg(not(target_os = "linux"))]
    return download_track_native(&app, &state, &video_id, &title, &artist).await;
}

/// Previous native download path (Windows/Android).
#[cfg(not(target_os = "linux"))]
async fn download_track_native(
    app: &AppHandle,
    state: &AppState,
    video_id: &str,
    title: &str,
    artist: &str,
) -> Result<String, String> {
    let video_id = video_id.to_string();
    let title = title.to_string();
    let artist = artist.to_string();
    let audio = youtube::resolve_audio(state, &video_id).await?;
    let dir = resolve_downloads_dir(app, state).await?;
    let filename = format!(
        "{} [{}].{}",
        safe_filename_base(&artist, &title),
        video_id,
        audio.extension
    );
    let final_path = dir.join(&filename);
    let part_path = dir.join(format!("{filename}.part"));

    let total = audio.content_length.unwrap_or(0);
    let emit = |downloaded: u64, total: u64| {
        let _ = app.emit(
            "download-progress",
            DownloadProgress {
                video_id: video_id.clone(),
                downloaded,
                total,
            },
        );
    };
    emit(0, total);

    let mut result = download_to_file(state, &audio, &part_path, total, &emit).await;
    if result.is_err() {
        // One full retry with a fresh resolve: stale googlevideo URLs
        // and dropped chunk reads both present as decode errors.
        eprintln!("[unwalled download] {video_id} first attempt failed, re-resolving");
        youtube::invalidate_resolved(state, &video_id).await;
        if let Ok(fresh) = youtube::resolve_audio(state, &video_id).await {
            result = download_to_file(state, &fresh, &part_path, total, &emit).await;
        }
    }
    let downloaded = match result {
        Ok(n) => n,
        Err(e) => {
            let _ = tokio::fs::remove_file(&part_path).await;
            youtube::invalidate_resolved(state, &video_id).await;
            return Err(e);
        }
    };
    if total > 0 && downloaded != total {
        let _ = tokio::fs::remove_file(&part_path).await;
        return Err(format!(
            "download incomplete ({downloaded} of {total} bytes)"
        ));
    }
    tokio::fs::rename(&part_path, &final_path)
        .await
        .map_err(|e| format!("could not save the download: {e}"))?;
    emit(downloaded, if total > 0 { total } else { downloaded });
    Ok(final_path.to_string_lossy().into_owned())
}

/// Linux download: queue it in Shellbeats (yt-dlp -x --audio-format
/// mp3 into ~/Music/shellbeats) and wait for its worker. Progress is
/// indeterminate (Shellbeats exposes queue state, not bytes), so the
/// frontend sees 0 until the finished file's real size arrives.
#[cfg(target_os = "linux")]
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

#[cfg(not(target_os = "linux"))]
async fn download_to_file(
    state: &AppState,
    audio: &youtube::ResolvedAudio,
    part_path: &Path,
    mut total: u64,
    emit: &(dyn Fn(u64, u64) + Send + Sync),
) -> Result<u64, String> {
    let mut file = tokio::fs::File::create(part_path)
        .await
        .map_err(|e| format!("could not create the download file: {e}"))?;
    let mut offset: u64 = 0;
    loop {
        if total > 0 && offset >= total {
            break;
        }
        let end = offset + CHUNK_BYTES - 1;
        let (bytes, chunk_total, status) = youtube::fetch_chunk(state, audio, offset, end).await?;
        if let Some(t) = chunk_total {
            if total == 0 {
                total = t;
            }
        }
        if status == 416 {
            break;
        }
        if status != 206 && !(status == 200 && offset == 0) {
            return Err(format!("audio upstream returned {status} during download"));
        }
        if bytes.is_empty() {
            break;
        }
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("could not write the download: {e}"))?;
        offset += bytes.len() as u64;
        emit(offset, total);
        if (bytes.len() as u64) < CHUNK_BYTES && total == 0 {
            break;
        }
    }
    file.flush()
        .await
        .map_err(|e| format!("could not finish the download: {e}"))?;
    Ok(offset)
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
        let lower = name.to_lowercase();
        if !(lower.ends_with(".m4a")
            || lower.ends_with(".webm")
            || lower.ends_with(".mp3")
            || lower.ends_with(".ogg"))
        {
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
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("could not open the downloads folder: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("could not open the downloads folder: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("could not open the downloads folder: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "android")]
    {
        let _ = &dir;
        Err(format!(
            "opening a file manager isn't supported on Android yet; downloads are in {}",
            dir.display()
        ))
    }
    #[cfg(not(any(
        target_os = "linux",
        target_os = "macos",
        target_os = "windows",
        target_os = "android"
    )))]
    {
        let _ = &dir;
        Err("opening the downloads folder isn't supported on this platform".to_string())
    }
}

/// Base URL of the localhost stream server
/// (`http://127.0.0.1:<port>/<token>`), or null if it failed to
/// start and the frontend should fall back to the custom protocol.
#[tauri::command]
pub async fn stream_base_url(state: State<'_, AppState>) -> Result<Option<String>, String> {
    #[cfg(target_os = "linux")]
    {
        let _ = &state;
        Ok(None)
    }
    #[cfg(not(target_os = "linux"))]
    {
        Ok(state.stream_base.lock().await.clone())
    }
}

// --- Shellbeats playback commands (Linux engine) ---------------------------
// Thin forwards to the daemon; on other platforms the daemon client
// returns an error and the frontend never calls these.

#[tauri::command]
pub async fn sb_play(
    state: State<'_, AppState>,
    video_id: String,
    title: String,
    playlist: Option<String>,
) -> Result<Value, String> {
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
