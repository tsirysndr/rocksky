//! Fetching a track for a deck, built for a flaky link: the file is pulled in
//! ranges over several connections at once, every request has connect and
//! read timeouts, and a request that fails for a reason that may pass (the
//! connection dropped, a timeout, a 5xx) is retried with backoff before the
//! load is given up. Servers that ignore `Range` get a single streamed GET
//! with the same retries.

use std::fmt;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use reqwest::{header, Client, StatusCode};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;

pub const CHUNK_BYTES: u64 = 2 * 1024 * 1024;
pub const PARALLEL: usize = 6;
pub const ATTEMPTS: u32 = 6;
const FIRST_BACKOFF: Duration = Duration::from_millis(500);
const MAX_BACKOFF: Duration = Duration::from_secs(8);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const READ_TIMEOUT: Duration = Duration::from_secs(20);

/// Why a fetch failed, and whether another source or a later attempt could
/// still succeed where this one did not.
#[derive(Debug)]
pub struct FetchError {
    pub transient: bool,
    pub error: anyhow::Error,
}

impl fmt::Display for FetchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:#}", self.error)
    }
}

impl std::error::Error for FetchError {}

impl FetchError {
    fn fatal(error: anyhow::Error) -> Self {
        FetchError {
            transient: false,
            error,
        }
    }

    fn transient(error: anyhow::Error) -> Self {
        FetchError {
            transient: true,
            error,
        }
    }

    fn from_status(status: StatusCode) -> Self {
        let transient = status.is_server_error()
            || status == StatusCode::REQUEST_TIMEOUT
            || status == StatusCode::TOO_MANY_REQUESTS;
        FetchError {
            transient,
            error: anyhow!("fetching audio: HTTP {status}"),
        }
    }
}

impl From<reqwest::Error> for FetchError {
    fn from(e: reqwest::Error) -> Self {
        FetchError {
            transient: !e.is_builder(),
            error: anyhow::Error::new(e).context("fetching audio"),
        }
    }
}

#[derive(Clone)]
pub struct Downloader {
    http: Client,
    max_bytes: usize,
    chunk: u64,
    parallel: usize,
    attempts: u32,
    backoff: Duration,
}

/// With the default budget a link may stay down for about fifteen seconds
/// of pauses plus the read timeouts and the range still arrives.
#[cfg(test)]
fn retry_budget(attempts: u32, backoff: Duration) -> Duration {
    (1..attempts)
        .map(|a| (backoff * 2u32.pow(a - 1)).min(MAX_BACKOFF))
        .sum()
}

struct Piece {
    status: StatusCode,
    total: Option<u64>,
    bytes: bytes::Bytes,
}

impl Downloader {
    pub fn new(max_bytes: usize) -> Result<Self> {
        // HTTP/1.1 only: over h2 every range would share one connection and
        // its congestion window, which is exactly what parallel ranges avoid.
        let http = Client::builder()
            .http1_only()
            .pool_max_idle_per_host(PARALLEL)
            .tcp_keepalive(Duration::from_secs(30))
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
            .build()?;
        Ok(Downloader {
            http,
            max_bytes,
            chunk: CHUNK_BYTES,
            parallel: PARALLEL,
            attempts: ATTEMPTS,
            backoff: FIRST_BACKOFF,
        })
    }

    pub async fn fetch(&self, uri: &str) -> Result<Vec<u8>, FetchError> {
        if let Some(path) = uri.strip_prefix("file://") {
            return std::fs::read(path)
                .with_context(|| format!("reading {path}"))
                .map_err(FetchError::fatal);
        }
        if !(uri.starts_with("http://") || uri.starts_with("https://")) {
            return std::fs::read(uri)
                .with_context(|| format!("reading {uri}"))
                .map_err(FetchError::fatal);
        }
        let first = self.piece_with_retries(uri, 0, self.chunk - 1).await?;
        if first.status != StatusCode::PARTIAL_CONTENT {
            // The server sent the whole file in one go.
            return self.whole(first.bytes);
        }
        let Some(total) = first.total else {
            return Err(FetchError::fatal(anyhow!(
                "fetching audio: partial response without a total length"
            )));
        };
        if total as usize > self.max_bytes {
            return Err(FetchError::fatal(anyhow!("track too large")));
        }
        let head = first.bytes.len() as u64;
        if head > total || (head < total && head < self.chunk) {
            return Err(FetchError::transient(anyhow!(
                "fetching audio: short range response ({head} of {} bytes)",
                self.chunk.min(total)
            )));
        }
        let mut buf = vec![0u8; total as usize];
        buf[..head as usize].copy_from_slice(&first.bytes);
        if head == total {
            return Ok(buf);
        }
        let gate = Arc::new(Semaphore::new(self.parallel));
        let mut tasks = JoinSet::new();
        let mut offset = head;
        while offset < total {
            let end = (offset + self.chunk - 1).min(total - 1);
            let gate = gate.clone();
            let this = self.clone();
            let uri = uri.to_string();
            tasks.spawn(async move {
                let _slot = gate
                    .acquire_owned()
                    .await
                    .map_err(|_| FetchError::fatal(anyhow!("fetching audio: downloader closed")))?;
                let piece = this.piece_with_retries(&uri, offset, end).await?;
                let want = end - offset + 1;
                if piece.status != StatusCode::PARTIAL_CONTENT || piece.bytes.len() as u64 != want {
                    return Err(FetchError::transient(anyhow!(
                        "fetching audio: range {offset}-{end} answered with {} bytes (HTTP {})",
                        piece.bytes.len(),
                        piece.status
                    )));
                }
                Ok::<_, FetchError>((offset, piece.bytes))
            });
            offset = end + 1;
        }
        while let Some(joined) = tasks.join_next().await {
            let (at, bytes) = match joined {
                Ok(Ok(part)) => part,
                Ok(Err(e)) => {
                    tasks.abort_all();
                    return Err(e);
                }
                Err(e) => {
                    tasks.abort_all();
                    return Err(FetchError::transient(anyhow!("fetching audio: {e}")));
                }
            };
            let at = at as usize;
            buf[at..at + bytes.len()].copy_from_slice(&bytes);
        }
        Ok(buf)
    }

    fn whole(&self, bytes: bytes::Bytes) -> Result<Vec<u8>, FetchError> {
        if bytes.len() > self.max_bytes {
            return Err(FetchError::fatal(anyhow!("track too large")));
        }
        Ok(bytes.to_vec())
    }

    async fn piece_with_retries(
        &self,
        uri: &str,
        start: u64,
        end: u64,
    ) -> Result<Piece, FetchError> {
        let mut attempt = 1;
        loop {
            match self.piece(uri, start, end).await {
                Ok(piece) => return Ok(piece),
                Err(e) if e.transient && attempt < self.attempts => {
                    let wait = (self.backoff * 2u32.pow(attempt - 1)).min(MAX_BACKOFF);
                    tracing::info!(
                        error = %e,
                        attempt,
                        range = %format!("{start}-{end}"),
                        "dj fetch retrying in {} ms",
                        wait.as_millis()
                    );
                    tokio::time::sleep(wait).await;
                    attempt += 1;
                }
                Err(e) => return Err(e),
            }
        }
    }

    async fn piece(&self, uri: &str, start: u64, end: u64) -> Result<Piece, FetchError> {
        let response = self
            .http
            .get(uri)
            .header(header::RANGE, format!("bytes={start}-{end}"))
            .send()
            .await?;
        let status = response.status();
        if !status.is_success() {
            return Err(FetchError::from_status(status));
        }
        let total = if status == StatusCode::PARTIAL_CONTENT {
            response
                .headers()
                .get(header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(content_range_total)
        } else {
            response.content_length()
        };
        if let Some(total) = total {
            if total as usize > self.max_bytes {
                return Err(FetchError::fatal(anyhow!("track too large")));
            }
        }
        let bytes = response.bytes().await?;
        if bytes.len() > self.max_bytes {
            return Err(FetchError::fatal(anyhow!("track too large")));
        }
        Ok(Piece {
            status,
            total,
            bytes,
        })
    }
}

/// The total out of `bytes 0-1023/4096`; `None` for `*` or anything odd.
fn content_range_total(value: &str) -> Option<u64> {
    value
        .trim()
        .strip_prefix("bytes ")
        .and_then(|rest| rest.rsplit_once('/'))
        .and_then(|(_, total)| total.trim().parse().ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::collections::HashMap;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;

    use axum::body::Body;
    use axum::extract::State;
    use axum::http::{HeaderMap, Response};
    use axum::routing::get;
    use axum::Router;

    struct Server {
        body: Vec<u8>,
        ranges: bool,
        /// Each distinct range fails this many times with 503 before serving.
        fail_first: u32,
        status: Option<u16>,
        hits: Mutex<HashMap<String, u32>>,
        in_flight: AtomicUsize,
        max_in_flight: AtomicUsize,
    }

    impl Server {
        fn new(len: usize) -> Self {
            let body = (0..len).map(|i| (i * 7 + i / 251) as u8).collect();
            Server {
                body,
                ranges: true,
                fail_first: 0,
                status: None,
                hits: Mutex::new(HashMap::new()),
                in_flight: AtomicUsize::new(0),
                max_in_flight: AtomicUsize::new(0),
            }
        }

        fn requests(&self) -> u32 {
            self.hits.lock().unwrap().values().sum()
        }
    }

    async fn serve(State(s): State<Arc<Server>>, headers: HeaderMap) -> Response<Body> {
        let range = headers
            .get(header::RANGE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string();
        let seen = {
            let mut hits = s.hits.lock().unwrap();
            let n = hits.entry(range.clone()).or_insert(0);
            *n += 1;
            *n
        };
        let now = s.in_flight.fetch_add(1, Ordering::SeqCst) + 1;
        s.max_in_flight.fetch_max(now, Ordering::SeqCst);
        tokio::time::sleep(Duration::from_millis(30)).await;
        s.in_flight.fetch_sub(1, Ordering::SeqCst);
        if let Some(code) = s.status {
            return Response::builder()
                .status(code)
                .body(Body::empty())
                .unwrap();
        }
        if seen <= s.fail_first {
            return Response::builder().status(503).body(Body::empty()).unwrap();
        }
        let total = s.body.len() as u64;
        let parsed = range
            .strip_prefix("bytes=")
            .and_then(|r| r.split_once('-'))
            .and_then(|(a, b)| Some((a.parse::<u64>().ok()?, b.parse::<u64>().ok()?)));
        match parsed {
            Some((start, end)) if s.ranges => {
                let end = end.min(total - 1);
                Response::builder()
                    .status(206)
                    .header(
                        header::CONTENT_RANGE,
                        format!("bytes {start}-{end}/{total}"),
                    )
                    .body(Body::from(s.body[start as usize..=end as usize].to_vec()))
                    .unwrap()
            }
            _ => Response::builder()
                .status(200)
                .header(header::CONTENT_LENGTH, total)
                .body(Body::from(s.body.clone()))
                .unwrap(),
        }
    }

    async fn start(server: Arc<Server>) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = Router::new().route("/t.wav", get(serve)).with_state(server);
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        format!("http://{addr}/t.wav")
    }

    fn downloader() -> Downloader {
        Downloader {
            chunk: 64 * 1024,
            parallel: 4,
            backoff: Duration::from_millis(5),
            ..Downloader::new(1024 * 1024).unwrap()
        }
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn pulls_ranges_in_parallel_and_reassembles_them() {
        let server = Arc::new(Server::new(300 * 1024 + 123));
        let url = start(server.clone()).await;
        let bytes = downloader().fetch(&url).await.unwrap();
        assert_eq!(bytes, server.body);
        assert_eq!(server.requests(), 5);
        assert!(server.max_in_flight.load(Ordering::SeqCst) > 1);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn retries_a_range_that_fails_for_a_while() {
        let mut server = Server::new(200 * 1024);
        server.fail_first = 2;
        let server = Arc::new(server);
        let url = start(server.clone()).await;
        let bytes = downloader().fetch(&url).await.unwrap();
        assert_eq!(bytes, server.body);
        assert_eq!(server.requests(), 4 * 3);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn gives_up_after_the_last_attempt() {
        let mut server = Server::new(10 * 1024);
        server.fail_first = 10;
        let server = Arc::new(server);
        let url = start(server.clone()).await;
        let err = downloader().fetch(&url).await.unwrap_err();
        assert!(err.transient);
        assert_eq!(server.requests(), ATTEMPTS);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_missing_track_is_not_retried() {
        let mut server = Server::new(1024);
        server.status = Some(404);
        let server = Arc::new(server);
        let url = start(server.clone()).await;
        let err = downloader().fetch(&url).await.unwrap_err();
        assert!(!err.transient);
        assert_eq!(server.requests(), 1);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_server_without_ranges_sends_the_whole_file_once() {
        let mut server = Server::new(150 * 1024);
        server.ranges = false;
        let server = Arc::new(server);
        let url = start(server.clone()).await;
        let bytes = downloader().fetch(&url).await.unwrap();
        assert_eq!(bytes, server.body);
        assert_eq!(server.requests(), 1);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_file_over_the_limit_is_refused_after_the_first_piece() {
        let server = Arc::new(Server::new(2 * 1024 * 1024));
        let url = start(server.clone()).await;
        let err = downloader().fetch(&url).await.unwrap_err();
        assert!(!err.transient);
        assert_eq!(server.requests(), 1);
    }

    #[test]
    fn the_default_budget_outlasts_a_long_dropout() {
        let budget = retry_budget(ATTEMPTS, FIRST_BACKOFF);
        assert!(budget >= Duration::from_secs(15), "{budget:?}");
        assert!(budget <= Duration::from_secs(40), "{budget:?}");
    }

    #[test]
    fn reads_the_total_from_a_content_range() {
        assert_eq!(content_range_total("bytes 0-1023/4096"), Some(4096));
        assert_eq!(content_range_total("bytes 0-1023/*"), None);
        assert_eq!(content_range_total("nonsense"), None);
    }
}
