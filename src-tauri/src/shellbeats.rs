//! Shellbeats daemon client (Linux / Raspberry Pi engine).
//!
//! Unwalled is a GUI around Shellbeats (lalo-space/shellbeats, GPL-3.0,
//! source in `shellbeats/` at the repo root). On Linux the app spawns
//! `shellbeats --daemon --socket <path>` and drives it over a Unix
//! socket with newline-delimited JSON: search, play/pause/seek/volume,
//! EQ (mpv af filters), download queue, playlists, status. Shellbeats
//! itself drives yt-dlp and mpv; state is `~/.shellbeats/`, downloads
//! land in `~/Music/shellbeats/` as `Title_[videoid].mp3`.
//!
//! Daemon events (track-ended, downloads, status ticks) are re-emitted
//! to the frontend as `shellbeats-event` Tauri events.
//!
//! Binary lookup: `$UNWALLED_SHELLBEATS_BIN`, next to the app binary,
//! the Tauri resource dir, then `shellbeats` on PATH. Socket:
//! `$UNWALLED_SHELLBEATS_SOCKET`, else
//! `$XDG_RUNTIME_DIR/unwalled-shellbeats.sock`, else `/tmp/...`.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{oneshot, Mutex};

#[cfg(unix)]
struct Conn {
    writer: std::os::unix::net::UnixStream,
    pending: Arc<StdMutex<HashMap<u64, oneshot::Sender<Value>>>>,
    #[allow(dead_code)] // kept alive for the connection's lifetime
    child: Option<std::process::Child>,
}

#[derive(Clone, Default)]
pub struct Daemon {
    #[cfg(unix)]
    conn: Arc<Mutex<Option<Conn>>>,
    app: Arc<OnceLock<AppHandle>>,
    next_id: Arc<AtomicU64>,
}

impl Daemon {
    pub fn set_app(&self, app: AppHandle) {
        let _ = self.app.set(app);
    }

    /// Stop playback and, if this app instance spawned the daemon,
    /// shut it down so no orphan daemon/mpv keeps playing after the
    /// window closes. Synchronous and bounded (called from Tauri
    /// close/exit handlers): never hangs exit if the daemon is dead.
    /// A pre-existing daemon (reused socket, e.g. the user's own
    /// Shellbeats) only gets `stop`, never `shutdown`. Idempotent:
    /// the connection is taken, later calls are no-ops.
    pub fn shutdown_blocking(&self) {
        #[cfg(unix)]
        {
            use std::io::Write;
            // A request may briefly hold the lock; wait a little, then
            // give up rather than hang exit.
            let mut guard = None;
            for _ in 0..50 {
                match self.conn.try_lock() {
                    Ok(g) => {
                        guard = Some(g);
                        break;
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(10)),
                }
            }
            let Some(mut guard) = guard else { return };
            let Some(mut conn) = guard.take() else { return };
            drop(guard);

            let spawned = conn.child.is_some();
            let _ = conn
                .writer
                .set_write_timeout(Some(Duration::from_millis(500)));
            let stop_id = self.next_id.fetch_add(1, Ordering::SeqCst) + 1;
            let _ = writeln!(conn.writer, "{}", json!({"id": stop_id, "cmd": "stop"}));
            if spawned {
                let shutdown_id = self.next_id.fetch_add(1, Ordering::SeqCst) + 1;
                let _ = writeln!(
                    conn.writer,
                    "{}",
                    json!({"id": shutdown_id, "cmd": "shutdown"})
                );
            }
            let _ = conn.writer.flush();
            drop(conn.writer);

            if let Some(mut child) = conn.child.take() {
                // Daemon exits its loop and quits mpv on `shutdown`;
                // give it a moment, then make sure it is gone.
                for _ in 0..40 {
                    match child.try_wait() {
                        Ok(Some(_)) => return,
                        Ok(None) => std::thread::sleep(Duration::from_millis(50)),
                        Err(_) => return,
                    }
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }

    fn socket_path(&self) -> std::path::PathBuf {
        if let Ok(p) = std::env::var("UNWALLED_SHELLBEATS_SOCKET") {
            if !p.is_empty() {
                return p.into();
            }
        }
        if let Ok(dir) = std::env::var("XDG_RUNTIME_DIR") {
            if !dir.is_empty() {
                return std::path::Path::new(&dir).join("unwalled-shellbeats.sock");
            }
        }
        std::path::PathBuf::from("/tmp/unwalled-shellbeats.sock")
    }

    #[cfg(unix)]
    fn binary_candidates(&self) -> Vec<std::path::PathBuf> {
        let mut out = Vec::new();
        if let Ok(p) = std::env::var("UNWALLED_SHELLBEATS_BIN") {
            if !p.is_empty() {
                out.push(p.into());
            }
        }
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                out.push(dir.join("shellbeats"));
                out.push(dir.join("../resources/shellbeats"));
                out.push(dir.join("resources/shellbeats"));
            }
        }
        if let Some(app) = self.app.get() {
            if let Ok(dir) = app.path().resource_dir() {
                out.push(dir.join("shellbeats"));
            }
        }
        out.push("shellbeats".into());
        out
    }

    /// Send one command and await its response. Spawns/connects the
    /// daemon on first use; a dead connection is dropped so the next
    /// call reconnects (and respawns) cleanly.
    pub async fn request(
        &self,
        cmd: &str,
        args: Value,
        timeout: Duration,
    ) -> Result<Value, String> {
        #[cfg(not(unix))]
        {
            let _ = (cmd, args, timeout);
            Err("the shellbeats engine is only available on Linux for now".to_string())
        }
        #[cfg(unix)]
        {
            let id = self.next_id.fetch_add(1, Ordering::SeqCst) + 1;
            let (tx, rx) = oneshot::channel::<Value>();
            {
                let mut guard = self.conn.lock().await;
                if guard.is_none() {
                    *guard = Some(self.connect().await?);
                }
                let conn = guard.as_mut().unwrap();
                conn.pending.lock().unwrap().insert(id, tx);
                let mut req = json!({ "id": id, "cmd": cmd });
                if let (Some(dst), Some(src)) = (req.as_object_mut(), args.as_object()) {
                    for (k, v) in src {
                        dst.insert(k.clone(), v.clone());
                    }
                }
                use std::io::Write;
                let line = format!("{req}\n");
                if let Err(e) = conn.writer.write_all(line.as_bytes()) {
                    conn.pending.lock().unwrap().remove(&id);
                    *guard = None;
                    return Err(format!("shellbeats daemon connection lost: {e}"));
                }
            }
            match tokio::time::timeout(timeout, rx).await {
                Ok(Ok(resp)) => {
                    if resp.get("ok").and_then(Value::as_bool) == Some(true) {
                        Ok(resp)
                    } else {
                        Err(resp
                            .get("error")
                            .and_then(Value::as_str)
                            .unwrap_or("shellbeats daemon returned an error")
                            .to_string())
                    }
                }
                _ => {
                    let guard = self.conn.lock().await;
                    if let Some(conn) = guard.as_ref() {
                        conn.pending.lock().unwrap().remove(&id);
                    }
                    Err(format!("shellbeats daemon timed out on '{cmd}'"))
                }
            }
        }
    }

    #[cfg(unix)]
    async fn connect(&self) -> Result<Conn, String> {
        use std::io::{BufRead, BufReader};
        use std::os::unix::net::UnixStream;

        let socket_path = self.socket_path();
        // Reuse a daemon that is already listening (e.g. started by a
        // previous app run); otherwise spawn our own.
        let (stream, child) = match UnixStream::connect(&socket_path) {
            Ok(s) => (s, None),
            Err(_) => {
                let mut last_err = String::new();
                let mut spawned = None;
                for candidate in self.binary_candidates() {
                    match std::process::Command::new(&candidate)
                        .args(["--daemon", "--socket"])
                        .arg(&socket_path)
                        .arg("-log")
                        .stdin(std::process::Stdio::null())
                        .stdout(std::process::Stdio::piped())
                        .stderr(std::process::Stdio::piped())
                        .spawn()
                    {
                        Ok(mut child) => {
                            // Drain stdout/stderr so the daemon never
                            // blocks on a full pipe; surface its logs.
                            if let Some(out) = child.stdout.take() {
                                std::thread::spawn(move || {
                                    for line in BufReader::new(out).lines().map_while(Result::ok) {
                                        eprintln!("[shellbeats] {line}");
                                    }
                                });
                            }
                            if let Some(err) = child.stderr.take() {
                                std::thread::spawn(move || {
                                    for line in BufReader::new(err).lines().map_while(Result::ok) {
                                        eprintln!("[shellbeats] {line}");
                                    }
                                });
                            }
                            spawned = Some(child);
                            break;
                        }
                        Err(e) => last_err = format!("{}: {e}", candidate.display()),
                    }
                }
                let child = spawned.ok_or_else(|| {
                    format!(
                        "could not start shellbeats ({last_err}). Install it or set \
                         UNWALLED_SHELLBEATS_BIN; on Raspberry Pi OS: \
                         sudo apt install mpv ffmpeg curl libncursesw6 libcurl4 libcjson1"
                    )
                })?;
                let mut stream = None;
                for _ in 0..100 {
                    if let Ok(s) = UnixStream::connect(&socket_path) {
                        stream = Some(s);
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(50)).await;
                }
                let stream = stream.ok_or_else(|| {
                    "shellbeats daemon did not open its control socket".to_string()
                })?;
                (stream, Some(child))
            }
        };

        let pending: Arc<StdMutex<HashMap<u64, oneshot::Sender<Value>>>> =
            Arc::new(StdMutex::new(HashMap::new()));
        let reader = stream
            .try_clone()
            .map_err(|e| format!("shellbeats socket clone failed: {e}"))?;
        let writer = stream;
        let pending_reader = pending.clone();
        let app = self.app.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(reader).lines() {
                let Ok(line) = line else { break };
                let Ok(msg) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if let Some(id) = msg.get("id").and_then(Value::as_u64) {
                    if let Some(tx) = pending_reader.lock().unwrap().remove(&id) {
                        let _ = tx.send(msg);
                        continue;
                    }
                }
                // Unsolicited event: forward to the frontend.
                if let Some(handle) = app.get() {
                    let _ = handle.emit("shellbeats-event", msg);
                }
            }
            // Connection closed: fail everything still waiting.
            pending_reader.lock().unwrap().clear();
        });

        Ok(Conn {
            writer,
            pending,
            child,
        })
    }
}
