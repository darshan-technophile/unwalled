//! Synced lyrics from LRCLIB (free, no key). Title/artist are cleaned
//! of YouTube clutter and candidates are duration-matched; a no-match
//! is reported honestly as None.

use crate::state::{AppState, Lyrics};
use serde_json::Value;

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
