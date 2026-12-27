//! MPRIS media controls: Unwalled on the session D-Bus as
//! `org.mpris.MediaPlayer2.unwalled`, so GNOME/KDE's media widget,
//! the notification shade, keyboard media keys and playerctl see it
//! like a browser playing YouTube.
//!
//! Backend: souvlaki with its pure-Rust `use_zbus` feature (no
//! libdbus system dependency at build or runtime, arm64/Pi safe).
//! This module is deliberately Tauri-free so the
//! `examples/mpris_harness.rs` proof binary shares the exact code
//! path; lib.rs owns turning control events into Tauri events.
//!
//! souvlaki 0.9 limits, honestly: no CanGoNext/CanGoPrevious/
//! CanSeek setters, no loop/shuffle state, no track id control
//! (the backend publishes its own). The frontend still sends
//! canNext/canPrevious; they are accepted and stored for when the
//! library grows the API, and next/previous at a queue edge are
//! harmless no-ops in the player store.

use serde::{Deserialize, Serialize};
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition,
    PlatformConfig, SeekDirection,
};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// D-Bus suffix: the full name is org.mpris.MediaPlayer2.unwalled.
pub const DBUS_NAME: &str = "unwalled";
pub const DISPLAY_NAME: &str = "Unwalled";

/// How long to wait before retrying registration after a failure
/// (e.g. no session bus yet). Playback never waits on MPRIS.
const RETRY_AFTER: Duration = Duration::from_secs(10);

/// State pushed from the frontend (`mpris_update` command).
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MprisUpdate {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    /// YouTube thumbnail URL; null for local files (no fake art).
    pub artwork_url: Option<String>,
    #[serde(default)]
    pub duration_seconds: f64,
    #[serde(default)]
    pub position_seconds: f64,
    /// "playing" | "paused" | "stopped"
    pub status: String,
    #[serde(default)]
    pub can_next: bool,
    #[serde(default)]
    pub can_previous: bool,
    /// 0.0..=1.0, echoed to the MPRIS Volume property.
    pub volume: Option<f64>,
}

/// One control coming back from the desktop (media key, shade
/// button, playerctl). Serialized to the frontend as the
/// `mpris-control` Tauri event; `raise` is handled in Rust.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MprisControl {
    /// play|pause|toggle|next|previous|stop|seek|set-position|
    /// volume|raise|quit
    pub action: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offset_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub volume: Option<f64>,
}

impl MprisControl {
    fn simple(action: &'static str) -> Self {
        Self {
            action,
            offset_seconds: None,
            position_seconds: None,
            volume: None,
        }
    }
}

fn map_event(event: MediaControlEvent) -> Option<MprisControl> {
    Some(match event {
        MediaControlEvent::Play => MprisControl::simple("play"),
        MediaControlEvent::Pause => MprisControl::simple("pause"),
        MediaControlEvent::Toggle => MprisControl::simple("toggle"),
        MediaControlEvent::Next => MprisControl::simple("next"),
        MediaControlEvent::Previous => MprisControl::simple("previous"),
        MediaControlEvent::Stop => MprisControl::simple("stop"),
        // Bare Seek has no amount in MPRIS terms via souvlaki;
        // 10s matches the usual media-key convention.
        MediaControlEvent::Seek(dir) => MprisControl {
            offset_seconds: Some(match dir {
                SeekDirection::Forward => 10.0,
                SeekDirection::Backward => -10.0,
            }),
            ..MprisControl::simple("seek")
        },
        MediaControlEvent::SeekBy(dir, amount) => MprisControl {
            offset_seconds: Some(match dir {
                SeekDirection::Forward => amount.as_secs_f64(),
                SeekDirection::Backward => -amount.as_secs_f64(),
            }),
            ..MprisControl::simple("seek")
        },
        MediaControlEvent::SetPosition(pos) => MprisControl {
            position_seconds: Some(pos.0.as_secs_f64()),
            ..MprisControl::simple("set-position")
        },
        MediaControlEvent::SetVolume(volume) => MprisControl {
            volume: Some(volume),
            ..MprisControl::simple("volume")
        },
        MediaControlEvent::Raise => MprisControl::simple("raise"),
        MediaControlEvent::Quit => MprisControl::simple("quit"),
        // OpenUri / SetShuffle (macOS-only in souvlaki) and any
        // future variants: not supported, ignore rather than fake.
        _ => return None,
    })
}

/// A registered MPRIS player. Dropping it unregisters the bus name
/// (souvlaki detaches on drop); nothing daemonizes.
pub struct MprisService {
    controls: MediaControls,
    last_metadata_key: Option<String>,
    last_volume: Option<f64>,
    /// Accepted from the frontend; souvlaki cannot publish them yet.
    pub can_next: bool,
    pub can_previous: bool,
}

impl MprisService {
    pub fn new<H>(handler: H) -> Result<Self, String>
    where
        H: Fn(MprisControl) + Send + 'static,
    {
        let mut controls = MediaControls::new(PlatformConfig {
            dbus_name: DBUS_NAME,
            display_name: DISPLAY_NAME,
            hwnd: None,
        })
        .map_err(|e| format!("could not register mpris player: {e:?}"))?;
        controls
            .attach(move |event| {
                if let Some(control) = map_event(event) {
                    handler(control);
                }
            })
            .map_err(|e| format!("could not attach mpris handler: {e:?}"))?;
        // Start stopped with no metadata: no ghost track in the shade
        // before anything plays.
        let _ = controls.set_playback(MediaPlayback::Stopped);
        Ok(Self {
            controls,
            last_metadata_key: None,
            last_volume: None,
            can_next: false,
            can_previous: false,
        })
    }

    pub fn update(&mut self, update: &MprisUpdate) -> Result<(), String> {
        self.can_next = update.can_next;
        self.can_previous = update.can_previous;
        let title = update
            .title
            .as_deref()
            .map(str::trim)
            .filter(|t| !t.is_empty());
        let stopped = update.status == "stopped" || title.is_none();

        if title.is_none() && self.last_metadata_key.is_some() {
            // Clear the previous track so nothing stale lingers.
            let _ = self.controls.set_metadata(MediaMetadata::default());
            self.last_metadata_key = None;
        }

        if let Some(title) = title {
            let artwork = update
                .artwork_url
                .as_deref()
                .filter(|u| {
                    u.starts_with("https://")
                        || u.starts_with("http://")
                        || u.starts_with("file://")
                });
            let duration = (update.duration_seconds > 0.0)
                .then(|| Duration::from_secs_f64(update.duration_seconds));
            // Metadata only when it actually changes; position rides
            // on set_playback below (frontend throttles to <=1/sec).
            let key = format!(
                "{title}\u{1f}{:?}\u{1f}{:?}\u{1f}{:?}\u{1f}{:?}",
                update.artist, update.album, artwork, duration
            );
            if self.last_metadata_key.as_deref() != Some(key.as_str()) {
                self.controls
                    .set_metadata(MediaMetadata {
                        title: Some(title),
                        artist: update.artist.as_deref().filter(|a| !a.is_empty()),
                        album: update.album.as_deref().filter(|a| !a.is_empty()),
                        cover_url: artwork,
                        duration,
                    })
                    .map_err(|e| format!("mpris set_metadata failed: {e:?}"))?;
                self.last_metadata_key = Some(key);
            }
        }

        let progress = Some(MediaPosition(Duration::from_secs_f64(
            update.position_seconds.max(0.0),
        )));
        let playback = if stopped {
            MediaPlayback::Stopped
        } else if update.status == "playing" {
            MediaPlayback::Playing { progress }
        } else {
            MediaPlayback::Paused { progress }
        };
        self.controls
            .set_playback(playback)
            .map_err(|e| format!("mpris set_playback failed: {e:?}"))?;

        if let Some(volume) = update.volume {
            let volume = volume.clamp(0.0, 1.0);
            if self
                .last_volume
                .map(|last| (last - volume).abs() > 0.001)
                .unwrap_or(true)
            {
                let _ = self.controls.set_volume(volume);
                self.last_volume = Some(volume);
            }
        }
        Ok(())
    }
}

#[derive(Default)]
struct Inner {
    service: Option<MprisService>,
    last_attempt: Option<Instant>,
}

/// Managed Tauri state. Registration failure (no session bus) is
/// logged and retried on later updates; it never crashes the app.
#[derive(Default)]
pub struct MprisShared {
    inner: Mutex<Inner>,
}

impl MprisShared {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Register now (app setup). `make_handler` is only called if a
    /// registration attempt actually happens.
    pub fn start<H>(&self, make_handler: impl FnOnce() -> H)
    where
        H: Fn(MprisControl) + Send + 'static,
    {
        let mut inner = self.lock();
        Self::ensure(&mut inner, make_handler);
    }

    /// Push frontend state, registering first if needed (throttled
    /// retry after a failure, e.g. the session bus appeared late).
    pub fn update<H>(&self, make_handler: impl FnOnce() -> H, update: &MprisUpdate)
    where
        H: Fn(MprisControl) + Send + 'static,
    {
        let mut inner = self.lock();
        Self::ensure(&mut inner, make_handler);
        if let Some(service) = inner.service.as_mut() {
            if let Err(err) = service.update(update) {
                eprintln!("unwalled: {err}");
            }
        }
    }

    fn ensure<H>(inner: &mut Inner, make_handler: impl FnOnce() -> H)
    where
        H: Fn(MprisControl) + Send + 'static,
    {
        if inner.service.is_some() {
            return;
        }
        if let Some(last) = inner.last_attempt {
            if last.elapsed() < RETRY_AFTER {
                return;
            }
        }
        inner.last_attempt = Some(Instant::now());
        match MprisService::new(make_handler()) {
            Ok(service) => inner.service = Some(service),
            Err(err) => eprintln!("unwalled: {err}; media controls unavailable for now"),
        }
    }
}
