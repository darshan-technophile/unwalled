// GUI-backend integration probe: drive the Shellbeats daemon through
// the exact Rust client the Tauri commands use (spawn, search, play,
// seek, pause, EQ, download queue, shutdown).
//   UNWALLED_SHELLBEATS_BIN=$PWD/shellbeats/shellbeats \
//   HOME=/tmp/sbprobe-home cargo run --example sb_probe
use serde_json::json;
use std::time::Duration;
use unwalled_lib::shellbeats::Daemon;

fn main() {
    tauri::async_runtime::block_on(async {
        let daemon = Daemon::default();
        let ping = daemon
            .request("ping", json!({}), Duration::from_secs(15))
            .await
            .expect("ping");
        println!("ping: {ping}");

        let search = daemon
            .request(
                "search",
                json!({ "query": "never gonna give you up rick astley", "limit": 5 }),
                Duration::from_secs(90),
            )
            .await
            .expect("search");
        let first = &search["results"][0];
        let vid = first["video_id"].as_str().unwrap().to_string();
        let title = first["title"].as_str().unwrap().to_string();
        println!("search first: {title} [{vid}]");

        let play = daemon
            .request(
                "play",
                json!({ "video_id": vid, "title": title, "playlist": "" }),
                Duration::from_secs(30),
            )
            .await
            .expect("play");
        println!("play: {play}");

        let mut position = 0.0;
        for _ in 0..30 {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let st = daemon
                .request("status", json!({}), Duration::from_secs(15))
                .await
                .expect("status");
            position = st["position"].as_f64().unwrap_or(0.0);
            if position > 2.0 {
                println!(
                    "status: position={position:.1} duration={} paused={}",
                    st["duration"], st["paused"]
                );
                break;
            }
        }
        assert!(position > 2.0, "playback did not advance");

        daemon
            .request("seek", json!({ "seconds": 60, "absolute": true }), Duration::from_secs(15))
            .await
            .expect("seek");
        tokio::time::sleep(Duration::from_secs(2)).await;
        let st = daemon
            .request("status", json!({}), Duration::from_secs(15))
            .await
            .expect("status after seek");
        println!("after seek60: position={}", st["position"]);
        assert!(st["position"].as_f64().unwrap_or(0.0) > 55.0);

        daemon
            .request("set_eq", json!({ "bands": [6, 4, 1, 0, 0] }), Duration::from_secs(15))
            .await
            .expect("set_eq");
        daemon
            .request("pause", json!({ "paused": true }), Duration::from_secs(15))
            .await
            .expect("pause");

        let queued = daemon
            .request(
                "queue_download",
                json!({ "video_id": vid, "title": title, "playlist": "" }),
                Duration::from_secs(30),
            )
            .await
            .expect("queue_download");
        println!("queue_download: {queued}");
        let mut completed = false;
        for _ in 0..60 {
            tokio::time::sleep(Duration::from_secs(2)).await;
            let st = daemon
                .request("status", json!({}), Duration::from_secs(15))
                .await
                .expect("status downloads");
            if st["downloads"]["completed"].as_u64().unwrap_or(0) >= 1 {
                completed = true;
                break;
            }
            assert_eq!(st["downloads"]["failed"].as_u64().unwrap_or(0), 0);
        }
        assert!(completed, "download did not complete");
        println!("download completed");

        daemon
            .request("shutdown", json!({}), Duration::from_secs(15))
            .await
            .expect("shutdown");
        println!("SB_PROBE_PASS");
    });
}
