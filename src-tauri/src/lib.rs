//! Unwalled (Tauri 2), Linux/Raspberry Pi only.
//! Music without paywalls, by Darshan (@darsh.ml).
//!
//! Unwalled is a GUI around Shellbeats (lalo-space/shellbeats,
//! GPL-3.0, bundled source in `shellbeats/`). The app spawns
//! `shellbeats --daemon` and drives search, playback (mpv),
//! downloads (yt-dlp) and playlists over its control socket.

mod commands;
mod lyrics;
pub mod shellbeats;
mod state;

use state::AppState;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .setup(|app| {
            let state = app.state::<AppState>().inner().clone();
            state.shellbeats.set_app(app.handle().clone());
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Unwalled");
}
