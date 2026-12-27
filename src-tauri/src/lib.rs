//! Unwalled (Tauri 2), Linux/Raspberry Pi only.
//! Music without paywalls, by Darshan (@darsh.ml).
//!
//! Unwalled is a GUI around Shellbeats (lalo-space/shellbeats,
//! GPL-3.0, bundled source in `shellbeats/`). The app spawns
//! `shellbeats --daemon` and drives search, playback (mpv),
//! downloads (yt-dlp) and playlists over its control socket.

mod commands;
mod lyrics;
pub mod mpris;
pub mod shellbeats;
mod state;

use state::AppState;
use tauri::{Emitter, Manager};

/// MPRIS control handler: Raise focuses the main window here in
/// Rust; everything else goes to the frontend as `mpris-control`,
/// where audioEngine drives the player store (daemon or embed).
pub(crate) fn mpris_handler(
    app: tauri::AppHandle,
) -> impl Fn(mpris::MprisControl) + Send + 'static {
    move |control| {
        if control.action == "raise" {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            return;
        }
        let _ = app.emit("mpris-control", &control);
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .manage(AppState::new())
        .on_window_event(|window, event| {
            // Closing the window must stop the music: the daemon/mpv
            // are child processes that would otherwise keep playing
            // with no UI. shutdown_blocking is idempotent, so the
            // exit handler below can call it again safely.
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                window
                    .app_handle()
                    .state::<AppState>()
                    .shellbeats
                    .shutdown_blocking();
            }
        })
        .manage(mpris::MprisShared::default())
        .setup(|app| {
            let state = app.state::<AppState>().inner().clone();
            state.shellbeats.set_app(app.handle().clone());
            // Register the MPRIS player (org.mpris.MediaPlayer2.
            // unwalled). Failure (no session bus) is logged inside
            // and retried on later mpris_update calls, never fatal.
            let handle = app.handle().clone();
            app.state::<mpris::MprisShared>()
                .start(move || mpris_handler(handle));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::search_tracks,
            commands::trending_tracks,
            commands::get_lyrics,
            commands::download_track,
            commands::list_downloads,
            commands::delete_download,
            commands::open_downloads_folder,
            commands::downloads_dir,
            commands::sb_play,
            commands::sb_pause,
            commands::sb_resume,
            commands::sb_stop,
            commands::sb_seek,
            commands::sb_volume,
            commands::sb_mute,
            commands::sb_set_eq,
            commands::sb_status,
            commands::sb_playlists,
            commands::sb_playlist_songs,
            commands::sb_playlist_add,
            commands::sb_play_local,
            commands::search_suggestions,
            commands::fetch_url_text,
            commands::scan_folder,
            commands::set_mini_window,
            commands::open_external,
            commands::mpris_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Unwalled");
    app.run(|app_handle, event| {
        // Belt and braces for exits that skip window close (e.g.
        // quit from the dock): stop playback / shut down our daemon.
        if matches!(
            event,
            tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
        ) {
            app_handle
                .state::<AppState>()
                .shellbeats
                .shutdown_blocking();
        }
    });
}
