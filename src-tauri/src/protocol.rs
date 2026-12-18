//! Audio streaming transport for the Tauri app.
//!
//! Primary path: a tiny HTTP server on 127.0.0.1 (random port, random
//! token in the path) serving `/<token>/stream/<videoId>` with Range
//! passthrough and CORS headers. This replaced the `unwalled://`
//! custom URI scheme as the playback transport after real Raspberry Pi
//! hardware testing (2026-12-17): WebKitGTK's handling of custom
//! schemes for HTML5 media is fragile (the web process died on play
//! in the AppImage; the .deb surfaced a generic stream error with no
//! backend activity), while plain HTTP on localhost is the most
//! battle-tested media path in every webview (WebKitGTK, WebView2,
//! Android WebView). The custom protocol handler is kept registered
//! as a fallback only.
//!
//! Each response is capped at MAX_RESPONSE_BYTES and the webview
//! issues follow-up Range requests (standard media behaviour).
//! Upstream fetches are 1 MiB ranged chunks because googlevideo
//! refuses plain full-file GETs.
//!
//! CORS is load-bearing: the audio element uses crossOrigin=anonymous
//! so the WebAudio EQ/analyser can touch the stream, which requires
//! Access-Control-Allow-Origin on every response, including errors
//! and OPTIONS preflight.

use crate::youtube::{self, AppState, ResolvedAudio, CHUNK_BYTES};
use tauri::Manager;

const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;

pub struct StreamResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

fn cors_headers() -> Vec<(String, String)> {
    vec![
        ("Access-Control-Allow-Origin".into(), "*".into()),
        (
            "Access-Control-Expose-Headers".into(),
            "Content-Length, Content-Range, Accept-Ranges".into(),
        ),
        (
            "Access-Control-Allow-Methods".into(),
            "GET, HEAD, OPTIONS".into(),
        ),
        ("Access-Control-Allow-Headers".into(), "Range".into()),
    ]
}

fn error_response(status: u16, message: &str) -> StreamResponse {
    let mut headers = cors_headers();
    headers.push(("Content-Type".into(), "text/plain; charset=utf-8".into()));
    eprintln!("[unwalled stream] error {status}: {message}");
    StreamResponse {
        status,
        headers,
        body: message.as_bytes().to_vec(),
    }
}

struct ByteRange {
    start: u64,
    end: Option<u64>, // inclusive
}

/// Parse `Range: bytes=start-end`, `bytes=start-`, `bytes=-suffix`.
fn parse_range(header_value: &str, total: Option<u64>) -> Option<ByteRange> {
    let spec = header_value.trim().strip_prefix("bytes=")?;
    let spec = spec.split(',').next()?.trim();
    let (start_s, end_s) = spec.split_once('-')?;
    if start_s.is_empty() {
        // Suffix range: last N bytes.
        let suffix: u64 = end_s.parse().ok()?;
        let total = total?;
        if suffix == 0 || total == 0 {
            return None;
        }
        return Some(ByteRange {
            start: total.saturating_sub(suffix),
            end: Some(total - 1),
        });
    }
    let start: u64 = start_s.parse().ok()?;
    let end = if end_s.is_empty() {
        None
    } else {
        Some(end_s.parse::<u64>().ok()?)
    };
    Some(ByteRange { start, end })
}

/// Serve one stream request. `path` is `/stream/<videoId>` (the token
/// prefix is stripped by the HTTP server before calling this).
pub async fn serve(
    state: AppState,
    method: &str,
    path: &str,
    range_header: Option<String>,
) -> StreamResponse {
    eprintln!(
        "[unwalled stream] {method} {path} range={}",
        range_header.as_deref().unwrap_or("-")
    );
    if method == "OPTIONS" {
        return StreamResponse {
            status: 204,
            headers: cors_headers(),
            body: Vec::new(),
        };
    }
    if method != "GET" && method != "HEAD" {
        return error_response(405, "method not allowed");
    }
    let video_id = match path
        .strip_prefix("/stream/")
        .map(|rest| rest.trim_end_matches('/'))
    {
        Some(id) if !id.is_empty() && !id.contains('/') => id.to_string(),
        _ => return error_response(404, "not found"),
    };

    // Resolve, and on an upstream auth/expiry failure re-resolve once.
    for attempt in 0..2 {
        let audio = match youtube::resolve_audio(&state, &video_id).await {
            Ok(a) => a,
            Err(e) => return error_response(502, &e),
        };
        match serve_audio(&state, &audio, method, range_header.as_deref()).await {
            ServeResult::Response(resp) => {
                eprintln!(
                    "[unwalled stream] {video_id} -> {} ({} bytes)",
                    resp.status,
                    resp.body.len()
                );
                return resp;
            }
            ServeResult::StaleUrl => {
                eprintln!("[unwalled stream] {video_id} stale URL, re-resolving");
                youtube::invalidate_resolved(&state, &video_id).await;
                if attempt == 1 {
                    return error_response(
                        502,
                        "audio stream expired and could not be refreshed",
                    );
                }
            }
            ServeResult::Error(message) => return error_response(502, &message),
        }
    }
    error_response(502, "stream failed")
}

enum ServeResult {
    Response(StreamResponse),
    StaleUrl,
    Error(String),
}

async fn serve_audio(
    state: &AppState,
    audio: &ResolvedAudio,
    method: &str,
    range_header: Option<&str>,
) -> ServeResult {
    let mut total = audio.content_length;

    // If total is unknown we learn it from the first chunk fetch.
    let requested = range_header.and_then(|h| parse_range(h, total));
    let (start, mut end) = match &requested {
        Some(r) => (r.start, r.end),
        None => (0, None),
    };
    if let Some(t) = total {
        if t > 0 && start >= t {
            let mut headers = cors_headers();
            headers.push(("Content-Range".into(), format!("bytes */{t}")));
            headers.push(("Accept-Ranges".into(), "bytes".into()));
            return ServeResult::Response(StreamResponse {
                status: 416,
                headers,
                body: Vec::new(),
            });
        }
        end = Some(match end {
            Some(e) => e.min(t.saturating_sub(1)),
            None => t.saturating_sub(1),
        });
    }
    // Cap each buffered response; the webview asks for the rest.
    let capped_end = start + MAX_RESPONSE_BYTES - 1;
    end = Some(match end {
        Some(e) => e.min(capped_end),
        None => capped_end,
    });
    let end = end.unwrap();

    if method == "HEAD" {
        let mut headers = cors_headers();
        headers.push(("Content-Type".into(), audio.mime_type.clone()));
        headers.push(("Accept-Ranges".into(), "bytes".into()));
        headers.push(("Cache-Control".into(), "private, max-age=3600".into()));
        if let Some(t) = total {
            headers.push(("Content-Length".into(), t.to_string()));
        }
        return ServeResult::Response(StreamResponse {
            status: 200,
            headers,
            body: Vec::new(),
        });
    }

    // Fetch [start, end] upstream in 1 MiB ranged chunks.
    let mut body: Vec<u8> = Vec::with_capacity((end - start + 1) as usize);
    let mut offset = start;
    while offset <= end {
        let chunk_end = (offset + CHUNK_BYTES - 1).min(end);
        match youtube::fetch_chunk(state, audio, offset, chunk_end).await {
            Ok((bytes, chunk_total, status)) => {
                if chunk_total.is_some() {
                    total = chunk_total;
                }
                if status == 403 || status == 410 {
                    return ServeResult::StaleUrl;
                }
                if status == 416 {
                    break;
                }
                if status != 206 && !(status == 200 && offset == 0) {
                    return ServeResult::Error(format!("audio upstream returned {status}"));
                }
                if bytes.is_empty() {
                    break;
                }
                let got = bytes.len() as u64;
                body.extend_from_slice(&bytes);
                offset += got;
                if let Some(t) = total {
                    if offset >= t {
                        break;
                    }
                }
            }
            Err(e) => return ServeResult::Error(e),
        }
    }

    if body.is_empty() && start > 0 {
        // Asked past the end (total was unknown at parse time).
        if let Some(t) = total {
            let mut headers = cors_headers();
            headers.push(("Content-Range".into(), format!("bytes */{t}")));
            headers.push(("Accept-Ranges".into(), "bytes".into()));
            return ServeResult::Response(StreamResponse {
                status: 416,
                headers,
                body: Vec::new(),
            });
        }
        return ServeResult::Error("audio upstream returned no bytes".to_string());
    }

    let actual_end = start + body.len() as u64 - 1;
    let is_partial = requested.is_some() || total.map(|t| body.len() as u64 != t).unwrap_or(true);
    let mut headers = cors_headers();
    headers.push(("Content-Type".into(), audio.mime_type.clone()));
    headers.push(("Accept-Ranges".into(), "bytes".into()));
    headers.push(("Cache-Control".into(), "private, max-age=3600".into()));
    headers.push(("Content-Length".into(), body.len().to_string()));
    if is_partial {
        let total_s = total
            .map(|t| t.to_string())
            .unwrap_or_else(|| "*".to_string());
        headers.push((
            "Content-Range".into(),
            format!("bytes {start}-{actual_end}/{total_s}"),
        ));
    }
    ServeResult::Response(StreamResponse {
        status: if is_partial { 206 } else { 200 },
        headers,
        body,
    })
}

/* ------------------------------------------------------------------ */
/* Localhost HTTP server (primary transport)                           */
/* ------------------------------------------------------------------ */

fn random_token() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9e3779b97f4a7c15);
    let mut state = nanos ^ ((std::process::id() as u64) << 32) | 1;
    let mut out = String::with_capacity(32);
    for _ in 0..4 {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        out.push_str(&format!("{state:08x}"));
    }
    out
}

/// Start the localhost stream server. Returns the base URL the
/// frontend prepends to `/stream/<videoId>`, e.g.
/// `http://127.0.0.1:54321/<token>`. The token keeps other local
/// processes/pages from using the resolver as an open proxy.
pub fn start_server(state: AppState) -> Result<String, String> {
    let server = tiny_http::Server::http("127.0.0.1:0")
        .map_err(|e| format!("could not start stream server: {e}"))?;
    let addr = server
        .server_addr()
        .to_ip()
        .ok_or("stream server has no IP address")?;
    let token = random_token();
    let base = format!("http://127.0.0.1:{}/{token}", addr.port());
    eprintln!("[unwalled stream] localhost server on port {}", addr.port());

    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            let state = state.clone();
            let token = token.clone();
            std::thread::spawn(move || {
                let method = request.method().as_str().to_string();
                let url = request.url().to_string();
                let range = request
                    .headers()
                    .iter()
                    .find(|h| h.field.equiv("Range"))
                    .map(|h| h.value.as_str().to_string());
                let path = url.split('?').next().unwrap_or("").to_string();
                let stripped = match path.strip_prefix(&format!("/{token}")) {
                    Some(rest) => rest.to_string(),
                    None => {
                        let resp = error_response(404, "not found");
                        respond(request, resp);
                        return;
                    }
                };
                let response = tauri::async_runtime::block_on(serve(
                    state,
                    &method,
                    &stripped,
                    range,
                ));
                respond(request, response);
            });
        }
    });
    Ok(base)
}

fn respond(request: tiny_http::Request, resp: StreamResponse) {
    // Build the tiny_http response with an explicit content_length
    // and do NOT also add a Content-Length header: the duplicate
    // made WebKitGTK treat the stream as unknown-length /
    // non-seekable (Pi hardware: play worked, seek did nothing, no
    // Range request ever arrived). HEAD: empty body, length = total.
    let declared_len = resp
        .headers
        .iter()
        .find(|(k, _)| k == "Content-Length")
        .and_then(|(_, v)| v.parse::<usize>().ok());
    let content_length = if resp.body.is_empty() {
        declared_len
    } else {
        Some(resp.body.len())
    };
    let headers: Vec<tiny_http::Header> = resp
        .headers
        .iter()
        .filter(|(k, _)| k != "Content-Length")
        .filter_map(|(k, v)| tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()).ok())
        .collect();
    let response = tiny_http::Response::new(
        tiny_http::StatusCode(resp.status),
        headers,
        std::io::Cursor::new(resp.body),
        content_length,
        None,
    );
    if let Err(e) = request.respond(response) {
        eprintln!("[unwalled stream] failed to write response: {e}");
    }
}

/* ------------------------------------------------------------------ */
/* Custom protocol (fallback transport)                                */
/* ------------------------------------------------------------------ */

pub fn handle(
    ctx: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: tauri::http::Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let state = ctx.app_handle().state::<AppState>().inner().clone();
    let method = request.method().as_str().to_string();
    let path = request.uri().path().to_string();
    let range_header = request
        .headers()
        .get(tauri::http::header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    tauri::async_runtime::spawn(async move {
        let resp = serve(state, &method, &path, range_header).await;
        let mut builder = tauri::http::Response::builder().status(resp.status);
        for (name, value) in resp.headers {
            builder = builder.header(name, value);
        }
        let response = builder
            .body(resp.body)
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()));
        responder.respond(response);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[test]
    fn parse_ranges() {
        let r = parse_range("bytes=0-1023", Some(5000)).unwrap();
        assert_eq!((r.start, r.end), (0, Some(1023)));
        let r = parse_range("bytes=2000-", Some(5000)).unwrap();
        assert_eq!((r.start, r.end), (2000, None));
        let r = parse_range("bytes=-500", Some(5000)).unwrap();
        assert_eq!((r.start, r.end), (4500, Some(4999)));
        assert!(parse_range("nonsense", Some(5000)).is_none());
    }

    /// Mock googlevideo: serves a 3 MiB body with Range support.
    fn mock_upstream() -> (String, Vec<u8>) { mock_upstream_sized(3 * 1024 * 1024) }
    fn mock_upstream_sized(size: usize) -> (String, Vec<u8>) {
        let body: Vec<u8> = (0..size as u32).map(|i| (i % 251) as u8).collect();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let served = body.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let served = served.clone();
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
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: audio/mp4\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nAccept-Ranges: bytes\r\nConnection: close\r\n\r\n",
                        slice.len(),
                        start,
                        end,
                        served.len()
                    );
                    let _ = stream.write_all(head.as_bytes());
                    let _ = stream.write_all(slice);
                });
            }
        });
        (format!("http://127.0.0.1:{port}/audio"), body)
    }

    #[test]
    fn serve_range_against_mock_upstream() {
        let (url, body) = mock_upstream();
        let state = AppState::new();
        let audio = ResolvedAudio {
            url,
            mime_type: "audio/mp4".into(),
            extension: "m4a".into(),
            itag: 140,
            content_length: Some(body.len() as u64),
        };
        tauri::async_runtime::block_on(async {
            youtube::cache_resolved(&state, "testvideo01", &audio).await;
            // Mid-file range, like a seek / follow-up media request.
            let resp = serve(
                state.clone(),
                "GET",
                "/stream/testvideo01",
                Some("bytes=2000000-2001023".into()),
            )
            .await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body.len(), 1024);
            assert_eq!(resp.body, body[2000000..2001024]);
            assert!(resp
                .headers
                .iter()
                .any(|(k, v)| k == "Content-Range"
                    && v == &format!("bytes 2000000-2001023/{}", body.len())));
            assert!(resp
                .headers
                .iter()
                .any(|(k, v)| k == "Access-Control-Allow-Origin" && v == "*"));
            // Open-ended range from 0 is capped, still 206.
            let resp = serve(
                state.clone(),
                "GET",
                "/stream/testvideo01",
                Some("bytes=0-".into()),
            )
            .await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body.len(), body.len());
            // Initial no-Range GET: 200, Accept-Ranges, full length.
            let resp = serve(state.clone(), "GET", "/stream/testvideo01", None).await;
            assert_eq!(resp.status, 200);
            assert_eq!(resp.body.len(), body.len());
            assert!(resp.headers.iter().any(|(k, v)| k == "Accept-Ranges" && v == "bytes"));
            assert!(resp.headers.iter().any(|(k, v)| k == "Content-Length" && v == &body.len().to_string()));
            // Suffix range (moov fetch / seek near EOF).
            let resp = serve(state.clone(), "GET", "/stream/testvideo01", Some("bytes=-1024".into())).await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body, body[body.len() - 1024..]);
            assert!(resp.headers.iter().any(|(k, v)| k == "Content-Range"
                && v == &format!("bytes {}-{}/{}", body.len() - 1024, body.len() - 1, body.len())));
            // Seek range near EOF.
            let near = body.len() - 2048;
            let resp = serve(state.clone(), "GET", "/stream/testvideo01",
                Some(format!("bytes={near}-"))).await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body, body[near..]);
            // HEAD carries total length, no body.
            let resp = serve(state.clone(), "HEAD", "/stream/testvideo01", None).await;
            assert_eq!(resp.status, 200);
            assert!(resp.body.is_empty());
            assert!(resp
                .headers
                .iter()
                .any(|(k, v)| k == "Content-Length" && v == &body.len().to_string()));
        });
        // File larger than the 4 MiB response cap: initial GET is a
        // capped 206 with correct Content-Range, seek past cap works.
        let (url, big) = mock_upstream_sized(6 * 1024 * 1024);
        let state = AppState::new();
        let audio = ResolvedAudio {
            url,
            mime_type: "audio/mp4".into(),
            extension: "m4a".into(),
            itag: 140,
            content_length: Some(big.len() as u64),
        };
        tauri::async_runtime::block_on(async {
            youtube::cache_resolved(&state, "bigvideo001", &audio).await;
            let resp = serve(state.clone(), "GET", "/stream/bigvideo001", None).await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body.len(), MAX_RESPONSE_BYTES as usize);
            assert!(resp.headers.iter().any(|(k, v)| k == "Content-Range"
                && v == &format!("bytes 0-{}/{}", MAX_RESPONSE_BYTES - 1, big.len())));
            assert!(resp.headers.iter().any(|(k, v)| k == "Accept-Ranges" && v == "bytes"));
            let start = 5 * 1024 * 1024usize;
            let resp = serve(state.clone(), "GET", "/stream/bigvideo001",
                Some(format!("bytes={start}-"))).await;
            assert_eq!(resp.status, 206);
            assert_eq!(resp.body, big[start..]);
        });
    }
}
