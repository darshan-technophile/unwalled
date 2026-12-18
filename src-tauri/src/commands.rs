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

use crate::youtube::{self, AppState, Lyrics, Track, CHUNK_BYTES};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager, State};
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
    youtube::search_tracks(&state, &query, limit.unwrap_or(25) as usize).await
}

#[tauri::command]
pub async fn trending_tracks(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    youtube::trending_tracks(&state, limit.unwrap_or(24) as usize).await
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
    let audio = youtube::resolve_audio(&state, &video_id).await?;
    let dir = resolve_downloads_dir(&app, &state).await?;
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

    let mut result = download_to_file(&state, &audio, &part_path, total, &emit).await;
    if result.is_err() {
        // One full retry with a fresh resolve: stale googlevideo URLs
        // and dropped chunk reads both present as decode errors.
        eprintln!("[unwalled download] {video_id} first attempt failed, re-resolving");
        youtube::invalidate_resolved(&state, &video_id).await;
        if let Ok(fresh) = youtube::resolve_audio(&state, &video_id).await {
            result = download_to_file(&state, &fresh, &part_path, total, &emit).await;
        }
    }
    let downloaded = match result {
        Ok(n) => n,
        Err(e) => {
            let _ = tokio::fs::remove_file(&part_path).await;
            youtube::invalidate_resolved(&state, &video_id).await;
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

#[tauri::command]
pub async fn list_downloads(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<LocalFile>, String> {
    let dir = resolve_downloads_dir(&app, &state).await?;
    let mut files: Vec<(std::time::SystemTime, LocalFile)> = Vec::new();
    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(_) => return Ok(Vec::new()),
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let lower = name.to_lowercase();
        if !(lower.ends_with(".m4a")
            || lower.ends_with(".webm")
            || lower.ends_with(".mp3")
            || lower.ends_with(".ogg"))
        {
            continue;
        }
        let metadata = match entry.metadata() {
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
    if canonical_target.parent() != Some(canonical_dir.as_path()) {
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
    Ok(state.stream_base.lock().await.clone())
}
