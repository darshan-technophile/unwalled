//! Unwalled desktop/Android app (Tauri 2).
//! Music without paywalls, by Darshan (@darsh.ml).
//!
//! Linux/Raspberry Pi: Unwalled is a GUI around Shellbeats
//! (lalo-space/shellbeats, GPL-3.0, bundled source in `shellbeats/`).
//! The app spawns `shellbeats --daemon` and drives search, playback
//! (mpv), downloads (yt-dlp) and playlists over its control socket.
//! Windows/Android keep the previous native engine for now; Windows
//! has no Shellbeats build (Linux/macOS only) and Android is planned
//! around youtubedl-android + libmpv (see shellbeats-android-plan.md
//! in the project notes).

mod commands;
#[cfg(not(target_os = "linux"))]
mod protocol;
pub mod shellbeats;
pub mod youtube;

use youtube::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(AppState::new())
        .setup(|app| {
            use tauri::Manager;
            let state = app.state::<AppState>().inner().clone();
            state.shellbeats.set_app(app.handle().clone());
            #[cfg(not(target_os = "linux"))]
            match protocol::start_server(state.clone()) {
                Ok(base) => {
                    let stream_base = state.stream_base.clone();
                    tauri::async_runtime::spawn(async move {
                        *stream_base.lock().await = Some(base);
                    });
                }
                Err(e) => eprintln!("[unwalled stream] {e}; falling back to custom protocol"),
            }
            Ok(())
        });
    #[cfg(not(target_os = "linux"))]
    let builder =
        builder.register_asynchronous_uri_scheme_protocol("unwalled", protocol::handle);
    builder
        .invoke_handler(tauri::generate_handler![
            commands::search_tracks,
            commands::trending_tracks,
            commands::get_lyrics,
            commands::download_track,
            commands::list_downloads,
            commands::delete_download,
            commands::open_downloads_folder,
            commands::downloads_dir,
            commands::stream_base_url,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Unwalled");
}
