//! Innertube (YouTube internal API) client, raw reqwest only.
//!
//! This replicates what youtubei.js does for the VISIONOS client, which
//! is what the web build uses server-side (api/lib/youtube.ts). Smoke
//! tested with raw fetch on 2026-12-17 (residential IP): sw.js_data
//! visitor data + clean VISIONOS context -> playability OK, itag 140
//! audio/mp4 URL, ranged probe bytes=2000000-2001023 -> 206. Search
//! (WEB context, videoRenderer) and LRCLIB also verified raw.
//!
//! On a user device the request comes from a residential/mobile IP, so
//! no BotGuard PO token is needed (that was only for Vercel's
//! datacenter IPs). If playability comes back LOGIN_REQUIRED we
//! refresh the visitor data once and retry with the full
//! session-shaped context youtubei.js sends verbatim.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;

pub const UA_DESKTOP: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
pub const UA_VISIONOS: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";

const VISIONOS_VERSION: &str = "1.02";
const RESOLVED_TTL: Duration = Duration::from_secs(30 * 60);
const SESSION_TTL: Duration = Duration::from_secs(6 * 60 * 60);
/// Upstream googlevideo reads are always ranged. 256 KiB chunks:
/// on the Pi a 1 MiB chunk body read failed repeatedly with reqwest
/// "error decoding response body" (connection drop/reset or the old
/// 60 s total-request timeout on a slow link), and smaller ranges
/// plus partial-progress resume (fetch_chunk) make progress
/// monotonic instead of restarting the same range forever.
pub const CHUNK_BYTES: u64 = 256 * 1024;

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

#[derive(Clone)]
pub struct ResolvedAudio {
    pub url: String,
    pub mime_type: String,
    pub extension: String,
    #[allow(dead_code)] // kept for diagnostics
    pub itag: u64,
    pub content_length: Option<u64>,
}

struct Session {
    visitor_data: String,
    web_version: String,
    /// Raw device_info array from sw.js_data, for the fallback
    /// session-shaped context.
    device_info: Value,
    fetched_at: Instant,
}

/// Shared app state. Cheap to clone (Arcs + reqwest client).
#[derive(Clone)]
pub struct AppState {
    pub http: reqwest::Client,
    session: Arc<Mutex<Option<Session>>>,
    resolved: Arc<Mutex<HashMap<String, (ResolvedAudio, Instant)>>>,
    pub downloads_dir: Arc<Mutex<Option<std::path::PathBuf>>>,
    /// Base URL of the localhost stream server, set at startup.
    pub stream_base: Arc<Mutex<Option<String>>>,
    /// Shellbeats daemon client (Linux engine; unused elsewhere).
    pub shellbeats: crate::shellbeats::Daemon,
}

impl AppState {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            // No total-request timeout: it covered the whole body
            // read, so a slow googlevideo chunk on the Pi died as
            // "error decoding response body". read_timeout only
            // fires when the body actually stalls.
            .read_timeout(Duration::from_secs(30))
            // No http2 feature in Cargo.toml, so this client is
            // HTTP/1.1-only already; each chunk gets its own
            // connection from the pool.
            .build()
            .expect("failed to build HTTP client");
        Self {
            http,
            session: Arc::new(Mutex::new(None)),
            resolved: Arc::new(Mutex::new(HashMap::new())),
            downloads_dir: Arc::new(Mutex::new(None)),
            stream_base: Arc::new(Mutex::new(None)),
            shellbeats: crate::shellbeats::Daemon::default(),
        }
    }
}

/// Custom-protocol URL the webview should load for a track.
/// Windows/Android webviews expose custom schemes as
/// http://<scheme>.localhost/...; everywhere else unwalled:// works.
pub fn stream_url(video_id: &str) -> String {
    if cfg!(any(target_os = "windows", target_os = "android")) {
        format!("http://unwalled.localhost/stream/{video_id}")
    } else {
        format!("unwalled://stream/{video_id}")
    }
}

fn to_track(
    video_id: &str,
    title: String,
    artist: String,
    duration: u64,
    thumbnail: String,
    views: u64,
) -> Track {
    Track {
        id: format!("yt_{video_id}"),
        title,
        artist,
        album: "youtube".to_string(),
        duration,
        thumbnail: if thumbnail.is_empty() {
            format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg")
        } else {
            thumbnail
        },
        source: "youtube".to_string(),
        source_id: video_id.to_string(),
        stream_url: stream_url(video_id),
        bitrate: "m4a audio".to_string(),
        play_count: views,
    }
}

fn is_video_id(s: &str) -> bool {
    s.len() == 11
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Extract a video id from a bare id or any YouTube URL shape.
pub fn extract_video_id(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if is_video_id(trimmed) {
        return Some(trimmed.to_string());
    }
    let url = reqwest::Url::parse(trimmed).ok()?;
    let host = url.host_str()?.to_string();
    let host = host
        .strip_prefix("www.")
        .or_else(|| host.strip_prefix("m."))
        .or_else(|| host.strip_prefix("music."))
        .unwrap_or(&host)
        .to_string();
    if host == "youtube.com" {
        for (k, v) in url.query_pairs() {
            if k == "v" && is_video_id(&v) {
                return Some(v.into_owned());
            }
        }
        let parts: Vec<&str> = url
            .path_segments()
            .map(|s| s.filter(|p| !p.is_empty()).collect())
            .unwrap_or_default();
        if parts.len() >= 2
            && matches!(parts[0], "shorts" | "embed" | "live")
            && is_video_id(parts[1])
        {
            return Some(parts[1].to_string());
        }
        return None;
    }
    if host == "youtu.be" {
        let first = url.path_segments()?.next()?;
        if is_video_id(first) {
            return Some(first.to_string());
        }
    }
    None
}

fn random_visitor_id() -> String {
    // xorshift seeded from time + pid; only used as VISITOR_INFO1_LIVE
    // cookie seed for sw.js_data, not security-sensitive.
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9e3779b97f4a7c15);
    let mut state = nanos ^ ((std::process::id() as u64) << 32) | 1;
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    (0..11)
        .map(|_| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            CHARS[(state % CHARS.len() as u64) as usize] as char
        })
        .collect()
}

/// Fetch (or reuse) the Innertube session: visitorData + WEB client
/// version from https://www.youtube.com/sw.js_data, exactly like
/// youtubei.js Session.#getSessionData. device_info[13] is the
/// visitor data, device_info[16] the WEB client version.
async fn session(state: &AppState, force_refresh: bool) -> Result<(String, String, Value), String> {
    {
        let guard = state.session.lock().await;
        if let Some(s) = guard.as_ref() {
            if !force_refresh && s.fetched_at.elapsed() < SESSION_TTL {
                return Ok((
                    s.visitor_data.clone(),
                    s.web_version.clone(),
                    s.device_info.clone(),
                ));
            }
        }
    }
    let resp = state
        .http
        .get("https://www.youtube.com/sw.js_data")
        .header("Accept-Language", "en-US")
        .header("User-Agent", UA_DESKTOP)
        .header("Accept", "*/*")
        .header("Referer", "https://www.youtube.com/sw.js")
        .header(
            "Cookie",
            format!("PREF=tz=UTC;VISITOR_INFO1_LIVE={};", random_visitor_id()),
        )
        .send()
        .await
        .map_err(|e| format!("could not reach YouTube: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("YouTube session fetch failed ({})", resp.status()));
    }
    let text = resp
        .text()
        .await
        .map_err(|e| format!("could not read YouTube session: {e}"))?;
    let json_text = text
        .strip_prefix(")]}'")
        .ok_or("unexpected YouTube session response")?
        .trim_start();
    let data: Value =
        serde_json::from_str(json_text).map_err(|e| format!("bad YouTube session data: {e}"))?;
    // data[0][2] = [[device_info, ...], api_key]
    let device_info = data
        .get(0)
        .and_then(|v| v.get(2))
        .and_then(|v| v.get(0))
        .and_then(|v| v.get(0))
        .cloned()
        .ok_or("YouTube session data missing device info")?;
    let visitor_data = device_info
        .get(13)
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let web_version = device_info
        .get(16)
        .and_then(|v| v.as_str())
        .unwrap_or("2.20261216.00.00")
        .to_string();
    let mut guard = state.session.lock().await;
    *guard = Some(Session {
        visitor_data: visitor_data.clone(),
        web_version: web_version.clone(),
        device_info: device_info.clone(),
        fetched_at: Instant::now(),
    });
    Ok((visitor_data, web_version, device_info))
}

fn visionos_context(visitor_data: &str) -> Value {
    json!({
        "client": {
            "hl": "en",
            "gl": "US",
            "visitorData": visitor_data,
            "clientName": "VISIONOS",
            "clientVersion": VISIONOS_VERSION,
            "deviceMake": "Apple",
            "deviceModel": "RealityDevice17,1",
            "osName": "visionOS",
            "osVersion": "26.5.23O471",
            "platform": "MOBILE",
            "userAgent": UA_VISIONOS
        },
        "user": { "enableSafetyMode": false, "lockedSafetyMode": false },
        "request": { "useSsl": true, "internalExperimentFlags": [] }
    })
}

/// The context youtubei.js actually sends for
/// Innertube.create({client_type:'VISIONOS'}) + getBasicInfo():
/// session fields from sw.js_data with clientName/version swapped.
/// Used as a fallback if the clean context is ever rejected.
fn session_context(device_info: &Value, client_name: &str, client_version: &str) -> Value {
    let s = |i: usize| {
        device_info
            .get(i)
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string()
    };
    json!({
        "client": {
            "hl": if s(0).is_empty() { "en".into() } else { s(0) },
            "gl": if s(1).is_empty() { "US".into() } else { s(1) },
            "remoteHost": s(3),
            "screenDensityFloat": 1,
            "screenHeightPoints": 1440,
            "screenPixelDensity": 1,
            "screenWidthPoints": 2560,
            "visitorData": s(13),
            "clientName": client_name,
            "clientVersion": client_version,
            "osName": s(17),
            "osVersion": s(18),
            "userAgent": UA_DESKTOP,
            "platform": "DESKTOP",
            "clientFormFactor": "UNKNOWN_FORM_FACTOR",
            "userInterfaceTheme": "USER_INTERFACE_THEME_LIGHT",
            "timeZone": if s(79).is_empty() { "UTC".into() } else { s(79) },
            "originalUrl": "https://www.youtube.com",
            "deviceMake": s(11),
            "deviceModel": s(12),
            "browserName": s(86),
            "browserVersion": s(87),
            "memoryTotalKbytes": "8000000",
            "mainAppWebInfo": {
                "graftUrl": "https://www.youtube.com",
                "pwaInstallabilityStatus": "PWA_INSTALLABILITY_STATUS_UNKNOWN",
                "webDisplayMode": "WEB_DISPLAY_MODE_BROWSER",
                "isWebNativeShareAvailable": true
            }
        },
        "user": { "enableSafetyMode": false, "lockedSafetyMode": false },
        "request": { "useSsl": true, "internalExperimentFlags": [] }
    })
}

async fn innertube_post(
    state: &AppState,
    endpoint: &str,
    body: Value,
    client_name_id: &str,
    client_version: &str,
    user_agent: &str,
    visitor_data: &str,
) -> Result<Value, String> {
    let resp = state
        .http
        .post(format!(
            "https://www.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false&alt=json"
        ))
        .header("Accept", "*/*")
        .header("Accept-Language", "*")
        .header("X-Goog-Visitor-Id", visitor_data)
        .header("X-Youtube-Client-Version", client_version)
        .header("X-Youtube-Client-Name", client_name_id)
        .header("User-Agent", user_agent)
        .header("Origin", "https://www.youtube.com")
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("could not reach YouTube: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("YouTube request failed ({})", resp.status()));
    }
    resp.json::<Value>()
        .await
        .map_err(|e| format!("bad response from YouTube: {e}"))
}

async fn player_response(
    state: &AppState,
    video_id: &str,
    context: Value,
    user_agent: &str,
    visitor_data: &str,
) -> Result<Value, String> {
    let body = json!({
        "videoId": video_id,
        "racyCheckOk": true,
        "contentCheckOk": true,
        "playbackContext": {
            "contentPlaybackContext": {
                "vis": 0,
                "splay": false,
                "lactMilliseconds": "-1"
            }
        },
        "context": context
    });
    innertube_post(
        state,
        "player",
        body,
        "101",
        VISIONOS_VERSION,
        user_agent,
        visitor_data,
    )
    .await
}

fn extension_for(mime_type: &str) -> &'static str {
    if mime_type.contains("audio/mp4") {
        "m4a"
    } else if mime_type.contains("audio/webm") {
        "webm"
    } else if mime_type.contains("audio/mpeg") {
        "mp3"
    } else if mime_type.contains("audio/ogg") {
        "ogg"
    } else {
        "m4a"
    }
}

/// Ranged probe past the 1 MiB preview wall (some clients/URLs are
/// preview-limited and 403 beyond the first megabyte).
async fn probe_audio_url(state: &AppState, url: &str, content_length: Option<u64>) -> bool {
    let probe_at = match content_length {
        Some(len) if len > 2 * CHUNK_BYTES => len - 1024,
        Some(len) if len > CHUNK_BYTES + 1024 => CHUNK_BYTES,
        Some(len) if len > 2048 => len - 1024,
        Some(_) => return true, // tiny file, nothing to probe past
        None => CHUNK_BYTES,
    };
    match state
        .http
        .get(url)
        .header("Accept", "*/*")
        .header("Range", format!("bytes={probe_at}-{}", probe_at + 1023))
        .send()
        .await
    {
        Ok(resp) => resp.status().as_u16() == 206,
        Err(_) => false,
    }
}

async fn pick_audio(
    state: &AppState,
    player: &Value,
    failures: &mut Vec<String>,
    label: &str,
) -> Option<ResolvedAudio> {
    let status = player
        .get("playabilityStatus")
        .and_then(|p| p.get("status"))
        .and_then(|s| s.as_str())
        .unwrap_or("unknown");
    let sd = player.get("streamingData");
    let mut formats: Vec<&Value> = Vec::new();
    if let Some(sd) = sd {
        if let Some(arr) = sd.get("adaptiveFormats").and_then(|v| v.as_array()) {
            formats.extend(arr.iter());
        }
        if let Some(arr) = sd.get("formats").and_then(|v| v.as_array()) {
            formats.extend(arr.iter());
        }
    }
    let is_audio = |f: &Value| {
        f.get("mimeType")
            .and_then(|m| m.as_str())
            .map(|m| m.starts_with("audio/"))
            .unwrap_or(false)
    };
    let itag = |f: &Value| f.get("itag").and_then(|i| i.as_u64()).unwrap_or(0);
    let mut candidates: Vec<&Value> = Vec::new();
    // itag 140 (m4a 128k) first, then any audio/mp4, then any audio.
    for f in formats.iter().filter(|f| is_audio(f) && itag(f) == 140) {
        candidates.push(f);
    }
    for f in formats.iter().filter(|f| {
        is_audio(f)
            && itag(f) != 140
            && f.get("mimeType")
                .and_then(|m| m.as_str())
                .map(|m| m.contains("audio/mp4"))
                .unwrap_or(false)
    }) {
        candidates.push(f);
    }
    for f in formats.iter().filter(|f| is_audio(f) && itag(f) != 140) {
        if !candidates.iter().any(|c| itag(c) == itag(f)) {
            candidates.push(f);
        }
    }
    if candidates.is_empty() {
        eprintln!(
            "[unwalled resolve] {label} playability={status} formats={} audio-candidates=0",
            formats.len()
        );
        failures.push(format!("{label}:{status}/no-formats"));
        return None;
    }
    for picked in candidates {
        // VISIONOS returns direct URLs. Formats with only a
        // signatureCipher would need player JS deciphering; skip them.
        let url = match picked.get("url").and_then(|u| u.as_str()) {
            Some(u) if !u.is_empty() => u.to_string(),
            _ => continue,
        };
        let content_length = picked
            .get("contentLength")
            .and_then(|c| c.as_str())
            .and_then(|c| c.parse::<u64>().ok());
        let probe_ok = probe_audio_url(state, &url, content_length).await;
        eprintln!(
            "[unwalled resolve] {label} playability={status} itag={} mime={} len={:?} probe={}",
            itag(picked),
            picked.get("mimeType").and_then(|m| m.as_str()).unwrap_or("?"),
            content_length,
            if probe_ok { "206" } else { "failed" }
        );
        if !probe_ok {
            failures.push(format!("{label}:itag{}/probe-failed", itag(picked)));
            continue;
        }
        let mime_type = picked
            .get("mimeType")
            .and_then(|m| m.as_str())
            .unwrap_or("audio/mp4")
            .split(';')
            .next()
            .unwrap_or("audio/mp4")
            .trim()
            .to_string();
        return Some(ResolvedAudio {
            url,
            extension: extension_for(&mime_type).to_string(),
            mime_type,
            itag: itag(picked),
            content_length,
        });
    }
    failures.push(format!("{label}:{status}/no-usable-url"));
    None
}

/// Resolve a video id to a playable audio URL (cached ~30 min).
pub async fn resolve_audio(state: &AppState, video_id: &str) -> Result<ResolvedAudio, String> {
    {
        let cache = state.resolved.lock().await;
        if let Some((audio, at)) = cache.get(video_id) {
            if at.elapsed() < RESOLVED_TTL {
                eprintln!("[unwalled resolve] {video_id} cache hit itag={}", audio.itag);
                return Ok(audio.clone());
            }
        }
    }
    eprintln!("[unwalled resolve] {video_id} resolving via VISIONOS");
    let mut failures: Vec<String> = Vec::new();

    // Attempt 1: clean VISIONOS context + visitor data (smoke-verified).
    let (visitor_data, _web_version, device_info) = session(state, false).await?;
    match player_response(
        state,
        video_id,
        visionos_context(&visitor_data),
        UA_VISIONOS,
        &visitor_data,
    )
    .await
    {
        Ok(player) => {
            if let Some(audio) = pick_audio(state, &player, &mut failures, "VISIONOS").await {
                cache_resolved(state, video_id, &audio).await;
                return Ok(audio);
            }
        }
        Err(e) => failures.push(format!("VISIONOS:{e}")),
    }

    // Attempt 2: fresh visitor data + the session-shaped context
    // youtubei.js sends verbatim.
    let (visitor_data, _web_version, device_info) = match session(state, true).await {
        Ok(s) => s,
        Err(_) => (visitor_data, _web_version, device_info),
    };
    let context = session_context(&device_info, "VISIONOS", VISIONOS_VERSION);
    match player_response(state, video_id, context, UA_DESKTOP, &visitor_data).await {
        Ok(player) => {
            if let Some(audio) = pick_audio(state, &player, &mut failures, "VISIONOS-session").await
            {
                cache_resolved(state, video_id, &audio).await;
                return Ok(audio);
            }
        }
        Err(e) => failures.push(format!("VISIONOS-session:{e}")),
    }

    eprintln!(
        "[unwalled resolve] {video_id} FAILED [{}]",
        failures.join(" ")
    );
    Err(format!(
        "could not get playable audio for this track [{}]",
        failures.join(" ")
    ))
}

pub(crate) async fn cache_resolved(state: &AppState, video_id: &str, audio: &ResolvedAudio) {
    let mut cache = state.resolved.lock().await;
    cache.insert(video_id.to_string(), (audio.clone(), Instant::now()));
}

pub async fn invalidate_resolved(state: &AppState, video_id: &str) {
    let mut cache = state.resolved.lock().await;
    cache.remove(video_id);
}

/// Fetch one ranged chunk from googlevideo. No spoofed User-Agent: a
/// mismatched UA makes googlevideo 403 ranged reads past the first
/// chunk (verified in the web build). Returns (bytes, total, status).
///
/// Body reads are streamed and partial progress is kept: if the
/// connection drops/resets mid-body (reqwest "error decoding
/// response body", seen deterministically on the Pi for one track
/// while another streamed fine through this same code), the retry
/// resumes the range at start+got instead of restarting it. If
/// attempts run out with partial bytes, those are returned and the
/// caller advances its offset, so progress is monotonic.
pub async fn fetch_chunk(
    state: &AppState,
    audio: &ResolvedAudio,
    start: u64,
    end_inclusive: u64,
) -> Result<(Vec<u8>, Option<u64>, u16), String> {
    // Clamp to the known file size so the final chunk is not
    // mistaken for a short body and retried past EOF.
    let end_inclusive = match audio.content_length {
        Some(t) if t > 0 => end_inclusive.min(t - 1),
        _ => end_inclusive,
    };
    let want = (end_inclusive - start + 1) as usize;
    let mut got: Vec<u8> = Vec::with_capacity(want);
    let mut total: Option<u64> = audio.content_length;
    let mut last_err = String::new();
    for attempt in 0..6 {
        let resume = start + got.len() as u64;
        match fetch_chunk_once(state, audio, resume, end_inclusive, &mut got).await {
            Ok((chunk_total, status)) => {
                if chunk_total.is_some() {
                    total = chunk_total;
                }
                if status != 206 && status != 200 {
                    return Ok((got, total, status));
                }
                if got.len() >= want {
                    got.truncate(want);
                    return Ok((got, total, status));
                }
                // Short body without an error (upstream closed
                // early): resume the remainder.
                last_err = format!(
                    "short body: {} of {want} bytes for {start}-{end_inclusive}",
                    got.len()
                );
                eprintln!(
                    "[unwalled fetch] chunk {start}-{end_inclusive} attempt {} {last_err}, resuming",
                    attempt + 1
                );
            }
            Err(e) => {
                eprintln!(
                    "[unwalled fetch] chunk {start}-{end_inclusive} attempt {} failed after {} bytes: {e}",
                    attempt + 1,
                    got.len()
                );
                last_err = e;
            }
        }
        tokio::time::sleep(Duration::from_millis(300 * (attempt + 1))).await;
    }
    if !got.is_empty() {
        eprintln!(
            "[unwalled fetch] chunk {start}-{end_inclusive} returning {} partial bytes",
            got.len()
        );
        return Ok((got, total, 206));
    }
    Err(last_err)
}

fn error_chain(e: &reqwest::Error) -> String {
    use std::error::Error as _;
    let mut out = format!("{e}");
    let mut src = e.source();
    while let Some(s) = src {
        out.push_str(&format!(" <- {s}"));
        src = s.source();
    }
    out
}

/// One ranged GET, streaming the body into `got` (append). Partial
/// bytes stay in `got` even when this returns Err.
async fn fetch_chunk_once(
    state: &AppState,
    audio: &ResolvedAudio,
    start: u64,
    end_inclusive: u64,
    got: &mut Vec<u8>,
) -> Result<(Option<u64>, u16), String> {
    let mut resp = state
        .http
        .get(&audio.url)
        .header("Accept", "*/*")
        .header("Accept-Encoding", "identity")
        .header("Range", format!("bytes={start}-{end_inclusive}"))
        .send()
        .await
        .map_err(|e| format!("audio fetch failed: {}", error_chain(&e)))?;
    let status = resp.status().as_u16();
    let total = resp
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.rsplit('/').next())
        .and_then(|v| v.parse::<u64>().ok())
        .or(audio.content_length);
    if status != 206 && status != 200 {
        return Ok((total, status));
    }
    if status == 200 && start > 0 {
        // Upstream ignored Range and sent from byte 0; unusable
        // for a resumed/offset chunk.
        return Err("audio upstream ignored Range header".to_string());
    }
    let encoding = resp
        .headers()
        .get(reqwest::header::CONTENT_ENCODING)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("identity")
        .to_string();
    if encoding != "identity" {
        eprintln!("[unwalled fetch] unexpected content-encoding: {encoding}");
    }
    loop {
        match resp.chunk().await {
            Ok(Some(bytes)) => got.extend_from_slice(&bytes),
            Ok(None) => break,
            Err(e) => {
                return Err(format!("audio read failed: {}", error_chain(&e)));
            }
        }
    }
    Ok((total, status))
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

fn runs_text(value: Option<&Value>) -> String {
    let Some(value) = value else {
        return String::new();
    };
    if let Some(s) = value.get("simpleText").and_then(|v| v.as_str()) {
        return s.to_string();
    }
    value
        .get("runs")
        .and_then(|r| r.as_array())
        .map(|runs| {
            runs.iter()
                .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default()
}

fn parse_duration_text(text: &str) -> u64 {
    let mut secs: u64 = 0;
    for part in text.trim().split(':') {
        match part.parse::<u64>() {
            Ok(n) => secs = secs * 60 + n,
            Err(_) => return 0,
        }
    }
    secs
}

fn parse_view_count(text: &str) -> u64 {
    let digits: String = text.chars().filter(|c| c.is_ascii_digit()).collect();
    digits.parse().unwrap_or(0)
}

fn collect_video_renderers<'a>(value: &'a Value, out: &mut Vec<&'a Value>) {
    match value {
        Value::Object(map) => {
            if let Some(vr) = map.get("videoRenderer") {
                out.push(vr);
            }
            for v in map.values() {
                collect_video_renderers(v, out);
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_video_renderers(v, out);
            }
        }
        _ => {}
    }
}

pub async fn search_tracks(
    state: &AppState,
    query: &str,
    limit: usize,
) -> Result<Vec<Track>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    // Pasted YouTube link / bare id: single track from player metadata.
    let looks_like_link = query.contains("youtube.com") || query.contains("youtu.be");
    if looks_like_link || is_video_id(query) {
        if let Some(video_id) = extract_video_id(query) {
            return Ok(vec![track_meta(state, &video_id).await?]);
        }
    }
    search_inner(state, query, limit).await
}

pub async fn trending_tracks(state: &AppState, limit: usize) -> Result<Vec<Track>, String> {
    search_inner(state, "trending music", limit).await
}

async fn search_inner(state: &AppState, query: &str, limit: usize) -> Result<Vec<Track>, String> {
    let limit = limit.clamp(1, 50);
    let (visitor_data, web_version, device_info) = session(state, false).await?;
    let context = session_context(&device_info, "WEB", &web_version);
    let body = json!({
        "query": query,
        // Type=video filter, exactly as smoke-tested.
        "params": "EgIQAQ%3D%3D",
        "context": context
    });
    let resp = innertube_post(
        state,
        "search",
        body,
        "1",
        &web_version,
        UA_DESKTOP,
        &visitor_data,
    )
    .await?;
    let mut renderers = Vec::new();
    collect_video_renderers(&resp, &mut renderers);
    let mut tracks = Vec::new();
    for vr in renderers {
        if tracks.len() >= limit {
            break;
        }
        let video_id = match vr.get("videoId").and_then(|v| v.as_str()) {
            Some(id) if is_video_id(id) => id.to_string(),
            _ => continue,
        };
        let duration = parse_duration_text(&runs_text(vr.get("lengthText")));
        if duration == 0 {
            continue; // live stream or premiere, matches web behaviour
        }
        let title = runs_text(vr.get("title"));
        let artist = {
            let owner = runs_text(vr.get("ownerText"));
            if !owner.is_empty() {
                owner
            } else {
                let byline = runs_text(vr.get("longBylineText"));
                if byline.is_empty() {
                    "youtube creator".to_string()
                } else {
                    byline
                }
            }
        };
        let thumbnail = vr
            .get("thumbnail")
            .and_then(|t| t.get("thumbnails"))
            .and_then(|t| t.as_array())
            .and_then(|arr| arr.last())
            .and_then(|t| t.get("url"))
            .and_then(|u| u.as_str())
            .unwrap_or_default()
            .to_string();
        let views = parse_view_count(&runs_text(vr.get("viewCountText")));
        tracks.push(to_track(
            &video_id, title, artist, duration, thumbnail, views,
        ));
    }
    Ok(tracks)
}

async fn track_meta(state: &AppState, video_id: &str) -> Result<Track, String> {
    let (visitor_data, _web_version, _device_info) = session(state, false).await?;
    let player = player_response(
        state,
        video_id,
        visionos_context(&visitor_data),
        UA_VISIONOS,
        &visitor_data,
    )
    .await?;
    let vd = player
        .get("videoDetails")
        .ok_or("could not read that video's details")?;
    let title = vd
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("youtube track")
        .to_string();
    let artist = vd
        .get("author")
        .and_then(|v| v.as_str())
        .unwrap_or("youtube creator")
        .to_string();
    let duration = vd
        .get("lengthSeconds")
        .and_then(|v| v.as_str())
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    let views = vd
        .get("viewCount")
        .and_then(|v| v.as_str())
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    let thumbnail = vd
        .get("thumbnail")
        .and_then(|t| t.get("thumbnails"))
        .and_then(|t| t.as_array())
        .and_then(|arr| arr.last())
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or_default()
        .to_string();
    Ok(to_track(
        video_id, title, artist, duration, thumbnail, views,
    ))
}

/* ------------------------------------------------------------------ */
/* Lyrics via LRCLIB (ported from api/lib/youtube.ts)                  */
/* ------------------------------------------------------------------ */

fn clean_track_title(title: &str) -> String {
    use std::sync::OnceLock;
    static RES: OnceLock<Vec<regex::Regex>> = OnceLock::new();
    let res = RES.get_or_init(|| {
        vec![
            regex::Regex::new(
                r"(?i)\((?:official|lyric|audio|video|visualizer|hd|4k|remaster(?:ed)?)[^)]*\)",
            )
            .unwrap(),
            regex::Regex::new(
                r"(?i)\[(?:official|lyric|audio|video|visualizer|hd|4k|remaster(?:ed)?)[^\]]*\]",
            )
            .unwrap(),
            regex::Regex::new(
                r"(?i)\b(?:official\s+(?:music\s+)?(?:video|audio)|lyric\s+video|audio\s+only)\b",
            )
            .unwrap(),
            regex::Regex::new(r"(?i)\s+(?:feat\.?|ft\.?|featuring)\s+.+$").unwrap(),
            regex::Regex::new(r"(?i)\s*[-|]\s*(?:official.*|lyrics?)$").unwrap(),
            regex::Regex::new(r"\s+").unwrap(),
        ]
    });
    let mut out = title.to_string();
    for re in res.iter() {
        out = re.replace_all(&out, " ").into_owned();
    }
    out.trim().to_string()
}

fn clean_artist_name(artist: &str) -> String {
    use std::sync::OnceLock;
    static RES: OnceLock<Vec<regex::Regex>> = OnceLock::new();
    let res = RES.get_or_init(|| {
        vec![
            regex::Regex::new(r"(?i)\s*-\s*topic$").unwrap(),
            regex::Regex::new(r"(?i)vevo$").unwrap(),
            regex::Regex::new(r"(?i)\s+(?:feat\.?|ft\.?|featuring)\s+.+$").unwrap(),
            regex::Regex::new(r"\s+").unwrap(),
        ]
    });
    let mut out = artist.to_string();
    for re in res.iter() {
        out = re.replace_all(&out, " ").into_owned();
    }
    out.trim().to_string()
}

async fn lrclib_search(
    state: &AppState,
    track_name: &str,
    artist_name: &str,
) -> Result<Vec<Value>, String> {
    let mut params = vec![("track_name", track_name)];
    if !artist_name.is_empty() {
        params.push(("artist_name", artist_name));
    }
    let resp = state
        .http
        .get("https://lrclib.net/api/search")
        .query(&params)
        .header("User-Agent", "Unwalled/1.0 (https://unwalled.vercel.app)")
        .send()
        .await
        .map_err(|e| format!("lyrics lookup failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("lyrics lookup failed ({})", resp.status()));
    }
    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("bad lyrics response: {e}"))?;
    Ok(data.as_array().cloned().unwrap_or_default())
}

fn pick_lyrics(candidates: &[Value], duration: Option<f64>) -> Option<Value> {
    let mut best: Option<(i64, &Value)> = None;
    for c in candidates {
        let has_synced = c
            .get("syncedLyrics")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);
        let has_plain = c
            .get("plainLyrics")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);
        let instrumental = c
            .get("instrumental")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if (!has_synced && !has_plain) || instrumental {
            continue;
        }
        let mut score: i64 = 0;
        if has_synced {
            score += 4;
        }
        if let (Some(d), Some(cd)) = (duration, c.get("duration").and_then(|v| v.as_f64())) {
            let diff = (cd - d).abs();
            if diff <= 2.0 {
                score += 4;
            } else if diff <= 5.0 {
                score += 3;
            } else if diff <= 10.0 {
                score += 1;
            } else if diff > 20.0 {
                score -= 4;
            }
        }
        if best.map(|(s, _)| score > s).unwrap_or(true) {
            best = Some((score, c));
        }
    }
    match best {
        Some((score, c)) if score >= 0 => Some(c.clone()),
        _ => None,
    }
}

pub async fn fetch_lyrics(
    state: &AppState,
    raw_title: &str,
    raw_artist: &str,
    duration: Option<f64>,
) -> Result<Option<Lyrics>, String> {
    let title = clean_track_title(raw_title);
    let artist = clean_artist_name(raw_artist);

    // "Artist - Title" is the common YouTube shape; split it when the
    // channel name does not already carry the artist.
    let mut search_title = title.clone();
    let mut search_artist = artist.clone();
    if let Some((left, right)) = title.split_once(" - ") {
        let left = left.trim();
        let right = right.trim();
        if left.len() >= 2
            && left.len() <= 60
            && right.len() >= 2
            && right.len() <= 80
            && (artist.is_empty() || title.to_lowercase().starts_with(&artist.to_lowercase()))
        {
            search_artist = clean_artist_name(left);
            search_title = clean_track_title(right);
        }
    }

    let attempts: Vec<(String, String)> = vec![
        (search_title.clone(), search_artist.clone()),
        (title.clone(), artist.clone()),
        (search_title, String::new()),
    ];
    let mut seen: Vec<String> = Vec::new();
    for (t, a) in attempts {
        if t.is_empty() {
            continue;
        }
        let key = format!("{t}::{a}");
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        let candidates = lrclib_search(state, &t, &a).await?;
        if let Some(picked) = pick_lyrics(&candidates, duration) {
            let str_field = |name: &str| {
                picked
                    .get(name)
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string())
            };
            return Ok(Some(Lyrics {
                plain_lyrics: str_field("plainLyrics"),
                synced_lyrics: str_field("syncedLyrics"),
                track_name: str_field("trackName").unwrap_or(t),
                artist_name: str_field("artistName").unwrap_or(a),
            }));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// Mock googlevideo that drops the connection mid-body on the
    /// first request (declared Content-Length larger than bytes
    /// sent), then serves ranges normally. fetch_chunk must resume
    /// from the partial offset and return the exact bytes.
    #[test]
    fn fetch_chunk_resumes_after_mid_body_drop() {
        let body: Vec<u8> = (0..600_000u32).map(|i| (i % 251) as u8).collect();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let served = body.clone();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits2 = hits.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let served = served.clone();
                let hit = hits2.fetch_add(1, Ordering::SeqCst);
                std::thread::spawn(move || {
                    let mut buf = [0u8; 4096];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let range = req
                        .lines()
                        .find(|l| l.to_lowercase().starts_with("range:"))
                        .and_then(|l| l.split('=').nth(1))
                        .unwrap_or("0-")
                        .trim()
                        .to_string();
                    let (start_s, end_s) = range.split_once('-').unwrap();
                    let start: usize = start_s.parse().unwrap_or(0);
                    let end: usize = end_s
                        .parse()
                        .unwrap_or(served.len() - 1)
                        .min(served.len() - 1);
                    let slice = &served[start..=end];
                    let head = format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: audio/mp4\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nConnection: close\r\n\r\n",
                        slice.len(),
                        start,
                        end,
                        served.len()
                    );
                    let _ = stream.write_all(head.as_bytes());
                    if hit == 0 {
                        // Drop after 100_000 bytes of a 256 KiB chunk.
                        let _ = stream.write_all(&slice[..100_000]);
                        let _ = stream.flush();
                        return; // socket closes mid-body
                    }
                    let _ = stream.write_all(slice);
                });
            }
        });
        let state = AppState::new();
        let audio = ResolvedAudio {
            url: format!("http://127.0.0.1:{port}/audio"),
            mime_type: "audio/mp4".into(),
            extension: "m4a".into(),
            itag: 140,
            content_length: Some(body.len() as u64),
        };
        tauri::async_runtime::block_on(async {
            let (bytes, total, status) =
                fetch_chunk(&state, &audio, 0, CHUNK_BYTES - 1).await.unwrap();
            assert_eq!(status, 206);
            assert_eq!(total, Some(body.len() as u64));
            assert_eq!(bytes, body[..CHUNK_BYTES as usize]);
            assert!(hits.load(Ordering::SeqCst) >= 2, "must have resumed");
            // Final partial chunk at EOF returns exact remainder.
            let start = body.len() as u64 - 1000;
            let (bytes, _, status) = fetch_chunk(&state, &audio, start, start + CHUNK_BYTES)
                .await
                .unwrap();
            assert_eq!(status, 206);
            assert_eq!(bytes, body[start as usize..]);
        });
    }
}
