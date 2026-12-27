//! D-Bus proof harness for lane E (MPRIS), no GUI needed.
//!
//! Uses the exact same `unwalled_lib::mpris` code path as the app.
//! Registers org.mpris.MediaPlayer2.unwalled, publishes a test
//! track as Playing, ticks the position once a second, and prints
//! every control event it receives (media keys / shade buttons /
//! playerctl / busctl method calls).
//!
//! stdin commands: play | pause | stop | next-track | quit
//! EOF on stdin keeps it running until killed.
//!
//! try:  cargo run --example mpris_harness
//!       busctl --user list | grep -i mpris
//!       busctl --user introspect org.mpris.MediaPlayer2.unwalled \
//!         /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player
//!       busctl --user call org.mpris.MediaPlayer2.unwalled \
//!         /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player PlayPause

use std::io::{BufRead, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use unwalled_lib::mpris::{MprisService, MprisUpdate};

fn test_track(title: &str, position: f64, status: &str) -> MprisUpdate {
    MprisUpdate {
        title: Some(title.to_string()),
        artist: Some("Test Artist".to_string()),
        album: Some("Test Album".to_string()),
        artwork_url: Some(
            "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg".to_string(),
        ),
        duration_seconds: 212.0,
        position_seconds: position,
        status: status.to_string(),
        can_next: true,
        can_previous: true,
        volume: Some(0.85),
    }
}

fn main() {
    let service = MprisService::new(|control| {
        println!(
            "event: action={} offset={:?} position={:?} volume={:?}",
            control.action, control.offset_seconds, control.position_seconds,
            control.volume
        );
        let _ = std::io::stdout().flush();
    })
    .expect("mpris registration failed (is there a session bus?)");
    let service = Arc::new(Mutex::new(service));
    let state = Arc::new(Mutex::new(test_track("Test Song", 42.0, "playing")));

    let push = |service: &Arc<Mutex<MprisService>>, state: &Arc<Mutex<MprisUpdate>>| {
        let update = state.lock().unwrap().clone();
        if let Err(err) = service.lock().unwrap().update(&update) {
            eprintln!("harness: {err}");
        }
    };
    push(&service, &state);
    println!("ready: org.mpris.MediaPlayer2.unwalled playing 'Test Song'");
    let _ = std::io::stdout().flush();

    // Position ticker, like the app's throttled <=1/sec pushes.
    {
        let service = Arc::clone(&service);
        let state = Arc::clone(&state);
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(1));
            {
                let mut current = state.lock().unwrap();
                if current.status == "playing" {
                    current.position_seconds =
                        (current.position_seconds + 1.0).min(current.duration_seconds);
                }
            }
            push(&service, &state);
        });
    }

    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        match line.trim() {
            "play" => state.lock().unwrap().status = "playing".to_string(),
            "pause" => state.lock().unwrap().status = "paused".to_string(),
            "stop" => {
                let mut current = state.lock().unwrap();
                current.status = "stopped".to_string();
                current.position_seconds = 0.0;
            }
            "next-track" => {
                *state.lock().unwrap() = test_track("Second Song", 0.0, "playing");
            }
            "quit" => {
                println!("harness: quitting, bus name unregisters on drop");
                return;
            }
            "" => continue,
            other => {
                println!("harness: unknown command '{other}'");
                continue;
            }
        }
        push(&service, &state);
        println!("harness: applied '{}'", line.trim());
        let _ = std::io::stdout().flush();
    }
    // stdin closed: stay registered until killed.
    println!("harness: stdin closed, running until killed");
    let _ = std::io::stdout().flush();
    loop {
        std::thread::sleep(Duration::from_secs(3600));
    }
}
