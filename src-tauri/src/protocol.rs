//! `unwalled://stream/<videoId>` custom protocol: resolves the track
//! and proxies googlevideo bytes with Range passthrough.
//!
//! Tauri URI scheme handlers must return a fully-buffered Vec<u8>, so
//! each response is capped at MAX_RESPONSE_BYTES and the webview
//! issues follow-up Range requests (standard media behaviour).
//! Upstream fetches are 1 MiB ranged chunks because googlevideo
//! refuses plain full-file GETs.
//!
//! CORS is load-bearing: the audio element uses crossOrigin=anonymous
//! so the WebAudio EQ/analyser can touch the stream, which requires
//! Access-Control-Allow-Origin on every response, including errors
//! and OPTIONS preflight.

use crate::youtube::{self, AppState, ResolvedAudio, CHUNK_BYTES};
use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::Manager;

const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;

pub fn handle(
    ctx: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let state = ctx.app_handle().state::<AppState>().inner().clone();
    let method = request.method().clone();
    let path = request.uri().path().to_string();
    let range_header = request
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    tauri::async_runtime::spawn(async move {
        let response = serve(state, method, path, range_header).await;
        responder.respond(response);
    });
}

fn cors_headers(builder: tauri::http::response::Builder) -> tauri::http::response::Builder {
    builder
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Content-Length, Content-Range, Accept-Ranges",
        )
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range")
}

fn error_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    cors_headers(Response::builder().status(status))
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(message.as_bytes().to_vec())
        .unwrap_or_else(|_| Response::new(Vec::new()))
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

async fn serve(
    state: AppState,
    method: Method,
    path: String,
    range_header: Option<String>,
) -> Response<Vec<u8>> {
    if method == Method::OPTIONS {
        return cors_headers(Response::builder().status(StatusCode::NO_CONTENT))
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }
    if method != Method::GET && method != Method::HEAD {
        return error_response(StatusCode::METHOD_NOT_ALLOWED, "method not allowed");
    }
    // Path is /stream/<videoId> on every platform (on Windows/Android
    // the URL is http://unwalled.localhost/stream/<videoId>).
    let video_id = match path
        .strip_prefix("/stream/")
        .map(|rest| rest.trim_end_matches('/'))
    {
        Some(id) if !id.is_empty() && !id.contains('/') => id.to_string(),
        _ => return error_response(StatusCode::NOT_FOUND, "not found"),
    };

    // Resolve, and on an upstream auth/expiry failure re-resolve once.
    for attempt in 0..2 {
        let audio = match youtube::resolve_audio(&state, &video_id).await {
            Ok(a) => a,
            Err(e) => return error_response(StatusCode::BAD_GATEWAY, &e),
        };
        match serve_audio(&state, &audio, &method, range_header.as_deref()).await {
            ServeResult::Response(resp) => return resp,
            ServeResult::StaleUrl => {
                youtube::invalidate_resolved(&state, &video_id).await;
                if attempt == 1 {
                    return error_response(
                        StatusCode::BAD_GATEWAY,
                        "audio stream expired and could not be refreshed",
                    );
                }
            }
            ServeResult::Error(message) => {
                return error_response(StatusCode::BAD_GATEWAY, &message)
            }
        }
    }
    error_response(StatusCode::BAD_GATEWAY, "stream failed")
}

enum ServeResult {
    Response(Response<Vec<u8>>),
    StaleUrl,
    Error(String),
}

async fn serve_audio(
    state: &AppState,
    audio: &ResolvedAudio,
    method: &Method,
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
            let resp = cors_headers(Response::builder().status(StatusCode::RANGE_NOT_SATISFIABLE))
                .header(header::CONTENT_RANGE, format!("bytes */{t}"))
                .header(header::ACCEPT_RANGES, "bytes")
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new()));
            return ServeResult::Response(resp);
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

    if *method == Method::HEAD {
        let mut builder = cors_headers(Response::builder().status(StatusCode::OK))
            .header(header::CONTENT_TYPE, &audio.mime_type)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CACHE_CONTROL, "private, no-store");
        if let Some(t) = total {
            builder = builder.header(header::CONTENT_LENGTH, t.to_string());
        }
        return ServeResult::Response(
            builder
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new())),
        );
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
            let resp = cors_headers(Response::builder().status(StatusCode::RANGE_NOT_SATISFIABLE))
                .header(header::CONTENT_RANGE, format!("bytes */{t}"))
                .header(header::ACCEPT_RANGES, "bytes")
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new()));
            return ServeResult::Response(resp);
        }
        return ServeResult::Error("audio upstream returned no bytes".to_string());
    }

    let actual_end = start + body.len() as u64 - 1;
    let is_partial = requested.is_some() || total.map(|t| body.len() as u64 != t).unwrap_or(true);
    let mut builder = cors_headers(Response::builder().status(if is_partial {
        StatusCode::PARTIAL_CONTENT
    } else {
        StatusCode::OK
    }))
    .header(header::CONTENT_TYPE, &audio.mime_type)
    .header(header::ACCEPT_RANGES, "bytes")
    .header(header::CACHE_CONTROL, "private, no-store")
    .header(header::CONTENT_LENGTH, body.len().to_string());
    if is_partial {
        let total_s = total
            .map(|t| t.to_string())
            .unwrap_or_else(|| "*".to_string());
        builder = builder.header(
            header::CONTENT_RANGE,
            format!("bytes {start}-{actual_end}/{total_s}"),
        );
    }
    ServeResult::Response(
        builder
            .body(body)
            .unwrap_or_else(|_| Response::new(Vec::new())),
    )
}
