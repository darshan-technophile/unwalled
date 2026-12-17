//! Unwalled desktop/Android app (Tauri 2).
//! Music without paywalls, by Darshan (@darsh.ml).

mod commands;
mod protocol;
mod youtube;

use youtube::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .setup(|app| {
            use tauri::Manager;
            let state = app.state::<AppState>().inner().clone();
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
        })
        .register_asynchronous_uri_scheme_protocol("unwalled", protocol::handle)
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Unwalled");
}
