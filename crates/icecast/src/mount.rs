//! A mount: one source's stream, fanned out to its listeners. Recent audio
//! is kept so a listener starts with a burst instead of waiting for the
//! next chunk, and an Ogg stream's header pages are kept for as long as it
//! lasts so late listeners can decode it.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use bytes::Bytes;
use tokio::sync::{broadcast, Notify};

use crate::ogg::{is_header, Page};

/// Chunks a slow listener may fall behind by before it is dropped.
const QUEUE_CHUNKS: usize = 512;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct StreamInfo {
    pub name: String,
    pub description: String,
    pub genre: String,
    pub url: String,
    pub public: bool,
    pub content_type: String,
    pub bitrate: Option<u32>,
    pub audio_info: String,
}

struct Burst {
    limit: usize,
    headers: Vec<Bytes>,
    collecting_headers: bool,
    chunks: VecDeque<Bytes>,
    size: usize,
}

impl Burst {
    fn push(&mut self, chunk: Bytes) {
        self.size += chunk.len();
        self.chunks.push_back(chunk);
        while self.size > self.limit && self.chunks.len() > 1 {
            if let Some(old) = self.chunks.pop_front() {
                self.size -= old.len();
            }
        }
    }

    fn snapshot(&self) -> Vec<Bytes> {
        self.headers
            .iter()
            .chain(self.chunks.iter())
            .cloned()
            .collect()
    }
}

pub struct Mount {
    pub path: String,
    pub info: StreamInfo,
    pub ogg: bool,
    pub source_addr: String,
    pub started: Instant,
    title: Mutex<Option<String>>,
    tx: broadcast::Sender<Bytes>,
    burst: Mutex<Burst>,
    pub listeners: AtomicUsize,
    pub peak_listeners: AtomicUsize,
    pub bytes_in: AtomicU64,
    closed: AtomicBool,
    kill: Notify,
}

impl Mount {
    pub fn new(
        path: String,
        info: StreamInfo,
        burst_limit: usize,
        source_addr: String,
    ) -> Arc<Mount> {
        let (tx, _) = broadcast::channel(QUEUE_CHUNKS);
        let ogg = crate::ogg::is_ogg(&info.content_type);
        Arc::new(Mount {
            path,
            info,
            ogg,
            source_addr,
            started: Instant::now(),
            title: Mutex::new(None),
            tx,
            burst: Mutex::new(Burst {
                limit: burst_limit,
                headers: Vec::new(),
                collecting_headers: true,
                chunks: VecDeque::new(),
                size: 0,
            }),
            listeners: AtomicUsize::new(0),
            peak_listeners: AtomicUsize::new(0),
            bytes_in: AtomicU64::new(0),
            closed: AtomicBool::new(false),
            kill: Notify::new(),
        })
    }

    /// Raw stream bytes (anything but Ogg).
    pub fn publish(&self, chunk: Bytes) {
        self.bytes_in
            .fetch_add(chunk.len() as u64, Ordering::Relaxed);
        let mut burst = self.burst.lock().unwrap();
        burst.push(chunk.clone());
        let _ = self.tx.send(chunk);
    }

    /// One whole Ogg page. A new beginning-of-stream page starts a new set
    /// of headers (a chained stream, as a metadata update produces).
    pub fn publish_page(&self, page: Page) {
        self.bytes_in
            .fetch_add(page.data.len() as u64, Ordering::Relaxed);
        let mut burst = self.burst.lock().unwrap();
        if page.bos {
            burst.headers.clear();
            burst.chunks.clear();
            burst.size = 0;
            burst.collecting_headers = true;
        }
        if burst.collecting_headers && is_header(&page) {
            burst.headers.push(page.data.clone());
        } else {
            burst.collecting_headers = false;
            burst.push(page.data.clone());
        }
        let _ = self.tx.send(page.data);
    }

    /// What a new listener gets first, and the live feed after it, taken
    /// together so nothing is missed or repeated between the two.
    pub fn subscribe(&self) -> (Vec<Bytes>, broadcast::Receiver<Bytes>) {
        let burst = self.burst.lock().unwrap();
        let rx = self.tx.subscribe();
        (burst.snapshot(), rx)
    }

    pub fn set_title(&self, title: Option<String>) {
        *self.title.lock().unwrap() = title.filter(|t| !t.is_empty());
    }

    pub fn title(&self) -> Option<String> {
        self.title.lock().unwrap().clone()
    }

    pub fn listener_joined(&self) -> usize {
        let n = self.listeners.fetch_add(1, Ordering::Relaxed) + 1;
        self.peak_listeners.fetch_max(n, Ordering::Relaxed);
        n
    }

    pub fn listener_left(&self) {
        self.listeners.fetch_sub(1, Ordering::Relaxed);
    }

    /// Ends the stream: listeners get an empty chunk and hang up.
    pub fn close(&self) {
        if !self.closed.swap(true, Ordering::Relaxed) {
            let _ = self.tx.send(Bytes::new());
        }
    }

    pub fn is_closed(&self) -> bool {
        self.closed.load(Ordering::Relaxed)
    }

    /// Asks the source to hang up (admin `killsource`).
    pub fn kill(&self) {
        self.kill.notify_waiters();
        self.kill.notify_one();
    }

    pub async fn killed(&self) {
        self.kill.notified().await
    }
}

#[derive(Default)]
pub struct Mounts {
    map: Mutex<HashMap<String, Arc<Mount>>>,
}

impl Mounts {
    /// Registers a source's mount; `Err` when another source holds it.
    pub fn add(&self, mount: Arc<Mount>) -> Result<(), ()> {
        let mut map = self.map.lock().unwrap();
        if map.get(&mount.path).is_some_and(|m| !m.is_closed()) {
            return Err(());
        }
        map.insert(mount.path.clone(), mount);
        Ok(())
    }

    pub fn remove(&self, mount: &Mount) {
        let mut map = self.map.lock().unwrap();
        if map
            .get(&mount.path)
            .is_some_and(|m| std::ptr::eq(m.as_ref(), mount))
        {
            map.remove(&mount.path);
        }
    }

    pub fn get(&self, path: &str) -> Option<Arc<Mount>> {
        self.map
            .lock()
            .unwrap()
            .get(path)
            .filter(|m| !m.is_closed())
            .cloned()
    }

    pub fn list(&self) -> Vec<Arc<Mount>> {
        let mut all: Vec<Arc<Mount>> = self
            .map
            .lock()
            .unwrap()
            .values()
            .filter(|m| !m.is_closed())
            .cloned()
            .collect();
        all.sort_by(|a, b| a.path.cmp(&b.path));
        all
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn burst_keeps_the_newest_bytes_within_the_limit() {
        let m = Mount::new("/x".into(), StreamInfo::default(), 10, String::new());
        for i in 0..5u8 {
            m.publish(Bytes::from(vec![i; 4]));
        }
        let (burst, _rx) = m.subscribe();
        let total: usize = burst.iter().map(|b| b.len()).sum();
        assert!(total <= 12 && total >= 8, "{total}");
        assert_eq!(burst.last().unwrap()[0], 4);
    }

    #[test]
    fn ogg_headers_survive_the_burst_window() {
        let info = StreamInfo {
            content_type: "application/ogg".into(),
            ..Default::default()
        };
        let m = Mount::new("/o".into(), info, 8, String::new());
        let page = |bos, granule, body: &[u8]| Page {
            data: Bytes::copy_from_slice(body),
            bos,
            eos: false,
            granule,
        };
        m.publish_page(page(true, 0, b"HEAD"));
        m.publish_page(page(false, 0, b"TAGS"));
        for i in 0..20u8 {
            m.publish_page(page(false, 100 + i as u64, &[i; 6]));
        }
        let (burst, _rx) = m.subscribe();
        assert_eq!(&burst[0][..], b"HEAD");
        assert_eq!(&burst[1][..], b"TAGS");
        assert!(burst.len() <= 4);
        assert_eq!(burst.last().unwrap()[0], 19);
    }

    #[test]
    fn a_closed_mount_frees_its_path() {
        let mounts = Mounts::default();
        let a = Mount::new("/live".into(), StreamInfo::default(), 10, String::new());
        let b = Mount::new("/live".into(), StreamInfo::default(), 10, String::new());
        assert!(mounts.add(a.clone()).is_ok());
        assert!(mounts.add(b.clone()).is_err());
        a.close();
        assert!(mounts.get("/live").is_none());
        assert!(mounts.add(b).is_ok());
        mounts.remove(&a);
        assert!(
            mounts.get("/live").is_some(),
            "removing the old one leaves the new one"
        );
    }
}
