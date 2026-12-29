//! One source connection on its own thread: it logs in, encodes the audio
//! it is handed and streams it, pushes now-playing updates, and after a
//! drop reconnects on the profile's schedule. Audio arriving while the
//! connection is down is dropped so the stream resumes live.

use std::sync::mpsc::{sync_channel, Receiver, RecvTimeoutError, SyncSender, TrySendError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::encoder::{self, Encoder};
use crate::profile::{Profile, Status};
use crate::shout::{self, Connection};

/// Blocks of engine audio queued ahead of the encoder; more than this and
/// the network is not keeping up, so the newest block is dropped.
const QUEUE_BLOCKS: usize = 512;

/// A now-playing update as the server takes it.
#[derive(Clone, Debug, PartialEq)]
pub struct Song {
    pub text: String,
    pub artist_title: Option<(String, String)>,
}

enum Msg {
    Audio(Vec<f32>),
    /// A nudge: the song lives in the shared slot, so setting it never blocks.
    Song,
    Stop,
}

#[derive(Default)]
struct Slot {
    generation: u64,
    song: Option<Song>,
}

/// What the connection last reported.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Report {
    pub status: Status,
    pub error: Option<String>,
    pub retries: u32,
}

pub struct Handle {
    profile: Profile,
    tx: SyncSender<Msg>,
    slot: Arc<Mutex<Slot>>,
    report: Arc<Mutex<Report>>,
    thread: Option<JoinHandle<()>>,
    /// Blocks dropped because the queue was full.
    pub dropped: Arc<std::sync::atomic::AtomicU64>,
}

pub type Notify = Arc<dyn Fn() + Send + Sync>;

impl Handle {
    pub fn spawn(profile: Profile, sample_rate: u32, notify: Notify) -> Handle {
        let (tx, rx) = sync_channel(QUEUE_BLOCKS);
        let report = Arc::new(Mutex::new(Report::default()));
        let slot = Arc::new(Mutex::new(Slot::default()));
        let dropped = Arc::new(std::sync::atomic::AtomicU64::new(0));
        let worker = Worker {
            profile: profile.clone(),
            sample_rate,
            rx,
            slot: slot.clone(),
            seen: 0,
            report: report.clone(),
            notify,
            song: None,
            song_sent: None,
        };
        let thread = std::thread::Builder::new()
            .name("dj-broadcast".into())
            .spawn(move || worker.run())
            .ok();
        Handle {
            profile,
            tx,
            slot,
            report,
            thread,
            dropped,
        }
    }

    /// Whether this connection still streams what `profile` describes.
    pub fn profile_matches(&self, profile: &Profile) -> bool {
        &self.profile == profile
    }

    /// Interleaved stereo frames from the audio thread. Never blocks.
    pub fn push_audio(&self, frames: &[f32]) {
        match self.tx.try_send(Msg::Audio(frames.to_vec())) {
            Ok(()) => {}
            Err(TrySendError::Full(_)) => {
                self.dropped
                    .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            }
            Err(TrySendError::Disconnected(_)) => {}
        }
    }

    /// Never blocks: a full queue only delays the update to the next block.
    pub fn set_song(&self, song: Option<Song>) {
        {
            let mut slot = self.slot.lock().unwrap();
            slot.generation += 1;
            slot.song = song;
        }
        let _ = self.tx.try_send(Msg::Song);
    }

    pub fn report(&self) -> Report {
        self.report.lock().unwrap().clone()
    }

    /// Ends the stream and waits for the thread.
    pub fn stop(mut self) {
        let _ = self.tx.send(Msg::Stop);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        let _ = self.tx.try_send(Msg::Stop);
    }
}

struct Worker {
    profile: Profile,
    sample_rate: u32,
    rx: Receiver<Msg>,
    slot: Arc<Mutex<Slot>>,
    seen: u64,
    report: Arc<Mutex<Report>>,
    notify: Notify,
    song: Option<Song>,
    song_sent: Option<Song>,
}

struct Live {
    conn: Connection,
    encoder: Box<dyn Encoder>,
    bytes: Vec<u8>,
}

enum Next {
    Stop,
    Reconnect(String),
}

impl Worker {
    fn set(&self, status: Status, error: Option<String>, retries: u32) {
        {
            let mut r = self.report.lock().unwrap();
            r.status = status;
            r.error = error;
            r.retries = retries;
        }
        (self.notify)();
    }

    fn run(mut self) {
        let live = match self.connect() {
            Ok(live) => live,
            Err(e) => {
                tracing::warn!(connection = %self.profile.name, error = %e, "broadcast connect failed");
                self.set(Status::Failure, Some(e), 0);
                self.idle();
                return;
            }
        };
        let mut live = Some(live);
        loop {
            let Some(current) = live.take() else { break };
            match self.stream(current) {
                Next::Stop => {
                    self.set(Status::Unconnected, None, 0);
                    return;
                }
                Next::Reconnect(error) => {
                    tracing::warn!(connection = %self.profile.name, error = %error, "broadcast dropped");
                    match self.reconnect(error) {
                        Some(again) => live = Some(again),
                        None => {
                            self.idle();
                            return;
                        }
                    }
                }
            }
        }
    }

    /// Logs in and starts a fresh encoder, sending the static metadata if any.
    fn connect(&mut self) -> Result<Live, String> {
        let retries = self.report.lock().unwrap().retries;
        self.set(Status::Connecting, None, retries);
        let encoder = encoder::build(&self.profile, self.sample_rate).map_err(|e| e.to_string())?;
        let conn = Connection::open(&self.profile, self.sample_rate).map_err(|e| e.to_string())?;
        self.set(Status::Connected, None, 0);
        self.song_sent = None;
        self.take_song();
        if self.profile.static_metadata {
            let text = self.profile.static_song();
            if !text.is_empty() {
                let artist_title = shout::wants_artist_title(&self.profile).then(|| {
                    (
                        self.profile.custom_artist.trim().to_string(),
                        self.profile.custom_title.trim().to_string(),
                    )
                });
                self.push_song(&Song { text, artist_title });
            }
        } else if let Some(song) = self.song.clone() {
            self.push_song(&song);
        }
        Ok(Live {
            conn,
            encoder,
            bytes: Vec::with_capacity(16 * 1024),
        })
    }

    /// Picks up a song set since the last look; true when it changed.
    fn take_song(&mut self) -> bool {
        let slot = self.slot.lock().unwrap();
        if slot.generation == self.seen {
            return false;
        }
        self.seen = slot.generation;
        self.song = slot.song.clone();
        true
    }

    fn push_song(&mut self, song: &Song) {
        if self.song_sent.as_ref() == Some(song) {
            return;
        }
        let artist_title = song
            .artist_title
            .as_ref()
            .map(|(a, t)| (a.as_str(), t.as_str()));
        match shout::update_metadata(&self.profile, &song.text, artist_title) {
            Ok(()) => self.song_sent = Some(song.clone()),
            Err(e) => {
                tracing::warn!(connection = %self.profile.name, error = %e, "metadata update failed")
            }
        }
    }

    /// Streams until told to stop or the socket fails.
    fn stream(&mut self, mut live: Live) -> Next {
        loop {
            match self.rx.recv() {
                Ok(Msg::Audio(frames)) => {
                    live.bytes.clear();
                    if let Err(e) = live.encoder.encode(&frames, &mut live.bytes) {
                        return Next::Reconnect(e.to_string());
                    }
                    if let Err(e) = live.conn.send(&live.bytes) {
                        return Next::Reconnect(e.to_string());
                    }
                }
                Ok(Msg::Song) => {
                    if self.take_song() && self.profile.dynamic_metadata() {
                        if let Some(song) = self.song.clone() {
                            self.push_song(&song);
                        }
                    }
                }
                Ok(Msg::Stop) | Err(_) => {
                    live.bytes.clear();
                    live.encoder.finish(&mut live.bytes);
                    let _ = live.conn.send(&live.bytes);
                    live.conn.close();
                    return Next::Stop;
                }
            }
        }
    }

    /// Retries on the profile's schedule; `None` when it gives up or is stopped.
    fn reconnect(&mut self, first_error: String) -> Option<Live> {
        let mut retries = 0u32;
        let limit = if self.profile.reconnect {
            self.profile
                .limit_reconnects
                .then_some(self.profile.maximum_retries)
        } else {
            Some(0)
        };
        let mut last_error = first_error.clone();
        loop {
            if limit.is_some_and(|max| retries >= max) {
                let error = if retries > 0 {
                    format!(
                        "Lost connection to streaming server and {retries} attempts to reconnect have failed. {last_error}"
                    )
                } else {
                    format!("Lost connection to streaming server. {first_error}")
                };
                self.set(Status::Failure, Some(error), retries);
                return None;
            }
            retries += 1;
            self.set(Status::Failure, Some(last_error.clone()), retries);
            let delay = if retries == 1 {
                self.profile.reconnect_first_delay
            } else {
                self.profile.reconnect_period
            };
            if !self.wait(Duration::from_secs_f32(delay.max(0.0))) {
                return None;
            }
            match self.connect() {
                Ok(live) => return Some(live),
                Err(e) => {
                    tracing::warn!(connection = %self.profile.name, error = %e, retries, "broadcast reconnect failed");
                    last_error = e;
                }
            }
        }
    }

    /// Sleeps while dropping audio; false when told to stop meanwhile.
    fn wait(&mut self, delay: Duration) -> bool {
        let until = Instant::now() + delay;
        loop {
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return true;
            }
            match self.rx.recv_timeout(left) {
                Ok(Msg::Audio(_)) => {}
                Ok(Msg::Song) => {
                    self.take_song();
                }
                Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => return false,
                Err(RecvTimeoutError::Timeout) => return true,
            }
        }
    }

    /// A failed connection stays reported until the DJ toggles it; audio is
    /// discarded meanwhile.
    fn idle(&mut self) {
        loop {
            match self.rx.recv() {
                Ok(Msg::Audio(_)) => {}
                Ok(Msg::Song) => {
                    self.take_song();
                }
                Ok(Msg::Stop) | Err(_) => return,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::mpsc;

    /// An Icecast that takes `accept` connections, each on its own thread:
    /// a source gets its body recorded (dropped after `drop_after` bytes,
    /// 0 for never), a metadata request gets its request line recorded.
    fn icecast(
        drop_after: usize,
        accept: usize,
    ) -> (u16, Arc<AtomicUsize>, mpsc::Receiver<Vec<u8>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let logins = Arc::new(AtomicUsize::new(0));
        let (tx, rx) = mpsc::channel();
        let counter = logins.clone();
        std::thread::spawn(move || {
            for _ in 0..accept {
                let (mut sock, _) = listener.accept().unwrap();
                let tx = tx.clone();
                let counter = counter.clone();
                std::thread::spawn(move || {
                    let mut buf = vec![0u8; 4096];
                    let mut head = Vec::new();
                    loop {
                        let n = sock.read(&mut buf).unwrap_or(0);
                        head.extend_from_slice(&buf[..n]);
                        if n == 0 || head.windows(4).any(|w| w == b"\r\n\r\n") {
                            break;
                        }
                    }
                    if head.starts_with(b"GET /admin/metadata") {
                        sock.write_all(b"HTTP/1.0 200 OK\r\n\r\n").unwrap();
                        let _ = tx.send(head);
                        return;
                    }
                    counter.fetch_add(1, Ordering::SeqCst);
                    sock.write_all(b"HTTP/1.0 200 OK\r\n\r\n").unwrap();
                    let mut body = Vec::new();
                    loop {
                        match sock.read(&mut buf) {
                            Ok(0) | Err(_) => break,
                            Ok(n) => {
                                body.extend_from_slice(&buf[..n]);
                                if drop_after > 0 && body.len() >= drop_after {
                                    break;
                                }
                            }
                        }
                    }
                    drop(sock);
                    let _ = tx.send(body);
                });
            }
        });
        (port, logins, rx)
    }

    fn profile(port: u16) -> Profile {
        Profile {
            host: "127.0.0.1".into(),
            port,
            mount: "live".into(),
            password: "x".into(),
            reconnect_first_delay: 0.0,
            reconnect_period: 0.05,
            maximum_retries: 3,
            ..Default::default()
        }
    }

    fn settle(handle: &Handle, status: Status) -> Report {
        for _ in 0..200 {
            let r = handle.report();
            if r.status == status {
                return r;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        panic!("never reached {status:?}: {:?}", handle.report());
    }

    #[test]
    fn streams_mp3_and_ends_cleanly_on_stop() {
        let (port, _logins, rx) = icecast(0, 1);
        let changes = Arc::new(AtomicUsize::new(0));
        let c = changes.clone();
        let handle = Handle::spawn(
            profile(port),
            44100,
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
            }),
        );
        settle(&handle, Status::Connected);
        let block = vec![0.1f32; 512];
        for _ in 0..200 {
            handle.push_audio(&block);
        }
        handle.stop();
        let body = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(body.len() > 1000, "{}", body.len());
        assert!(body
            .windows(2)
            .any(|w| w[0] == 0xFF && (w[1] & 0xE0) == 0xE0));
        assert!(changes.load(Ordering::SeqCst) >= 3);
    }

    #[test]
    fn first_failure_is_reported_and_not_retried() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let handle = Handle::spawn(profile(port), 44100, Arc::new(|| {}));
        let r = settle(&handle, Status::Failure);
        assert!(r.error.as_deref().unwrap_or("").contains("cannot connect"));
        assert_eq!(r.retries, 0);
        handle.push_audio(&[0.0; 64]);
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(handle.report().status, Status::Failure);
        handle.stop();
    }

    #[test]
    fn a_drop_is_followed_by_a_reconnect() {
        let (port, logins, _rx) = icecast(2000, 3);
        let handle = Handle::spawn(profile(port), 44100, Arc::new(|| {}));
        settle(&handle, Status::Connected);
        let block = vec![0.2f32; 2048];
        for _ in 0..400 {
            handle.push_audio(&block);
            std::thread::sleep(Duration::from_millis(2));
            if logins.load(Ordering::SeqCst) >= 2 && handle.report().status == Status::Connected {
                break;
            }
        }
        assert!(logins.load(Ordering::SeqCst) >= 2, "reconnected");
        handle.stop();
    }

    #[test]
    fn gives_up_after_the_retry_limit() {
        let (port, logins, _rx) = icecast(2000, 1);
        let handle = Handle::spawn(profile(port), 44100, Arc::new(|| {}));
        settle(&handle, Status::Connected);
        let block = vec![0.2f32; 2048];
        let mut report = handle.report();
        for _ in 0..600 {
            handle.push_audio(&block);
            std::thread::sleep(Duration::from_millis(5));
            report = handle.report();
            if report.status == Status::Failure
                && report.error.as_deref().unwrap_or("").contains("attempts")
            {
                break;
            }
        }
        assert_eq!(logins.load(Ordering::SeqCst), 1);
        assert_eq!(report.retries, 3, "{report:?}");
        assert!(report.error.unwrap().contains("3 attempts"));
        handle.stop();
    }

    #[test]
    fn now_playing_goes_through_the_admin_interface_once_per_song() {
        let (port, _logins, rx) = icecast(0, 3);
        let handle = Handle::spawn(profile(port), 44100, Arc::new(|| {}));
        settle(&handle, Status::Connected);
        let song = Song {
            text: "A - B".into(),
            artist_title: None,
        };
        handle.set_song(Some(song.clone()));
        handle.set_song(Some(song));
        let req = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(req.starts_with(
            b"GET /admin/metadata?mode=updinfo&mount=%2Flive&charset=UTF-8&song=A+-+B "
        ));
        handle.stop();
        let next = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(!next.starts_with(b"GET"), "the repeat was not sent");
    }
}
