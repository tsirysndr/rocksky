//! ListenBrainz mirror — poll each user after 30s and a shared rate-limit slot.
//!
//! ListenBrainz tokens are sent as `Authorization: Token <token>`. We page
//! with `min_ts` (exclusive lower bound) so the watermark trims the response
//! server-side.

use rocksky_db::Backend;
use std::{env, time::Duration};

use anyhow::Error;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use reqwest::Client;
use serde::Deserialize;
use tokio::{sync::Mutex, time::Instant};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

use crate::{
    crypto,
    db::{self, MirrorSourceRow},
    dedup,
    enrich::Enricher,
    rocksky,
    track::{normalize_text, NormalizedTrack},
    Provider,
};

pub const DEFAULT_API_URL: &str = "https://api.listenbrainz.org";

const POLL_INTERVAL: Duration = Duration::from_secs(30);
const REQUEST_SPACING: Duration = Duration::from_millis(500);

// One FIFO across all users in this process, including retries. Each poll
// sends one ListenBrainz request. Never hold the lock during network I/O.
static REQUESTS: RequestPacer = RequestPacer::new();

struct RequestPacer {
    next: Mutex<Option<Instant>>,
}

impl RequestPacer {
    const fn new() -> Self {
        Self {
            next: Mutex::const_new(None),
        }
    }

    async fn wait(&self) {
        let mut next = self.next.lock().await;
        if let Some(deadline) = *next {
            tokio::time::sleep_until(deadline).await;
        }
        // Anchor to actual admission so late wakeups never cause catch-up bursts.
        // Cancelling a waiter before this point leaves its slot available.
        *next = Some(Instant::now() + REQUEST_SPACING);
    }
}

// Hard ceiling on a single `poll_once`. Normal runs finish in under a second;
// reqwest's per-request timeout is 30s, so 90s comfortably absorbs even a
// large backfill batch while still recovering from a wedged DB/HTTP await.
const POLL_TIMEOUT: Duration = Duration::from_secs(90);
const RECENT_LIMIT: u32 = 50;
// Defensive backfill if the column is somehow NULL — the API normally seeds
// it on enable, but if it isn't we still want a sensible window instead of
// "now" (which would skip every listen that happened before this task booted).
const BACKFILL_HOURS: i64 = 24;

/// ListenBrainz API root; point LISTENBRAINZ_API_URL at the listenbrainz-proxy
/// Worker (apps/listenbrainz-proxy) to route calls through it.
fn api_url() -> String {
    env::var("LISTENBRAINZ_API_URL")
        .ok()
        .map(|url| url.trim().trim_end_matches('/').to_string())
        .filter(|url| !url.is_empty())
        .unwrap_or_else(|| DEFAULT_API_URL.to_string())
}

pub async fn run_user(
    pool: Backend,
    http: Client,
    enricher: Enricher,
    row: MirrorSourceRow,
    cancel: CancellationToken,
) -> Result<(), Error> {
    // Token is optional for the read endpoint — public listens work without
    // one — but we keep it for higher rate limits and parity with Last.fm.
    let token = match row.encrypted_api_key.as_deref() {
        Some(enc) => Some(crypto::decrypt(enc)?),
        None => None,
    };
    let Some(username) = row.external_username.clone() else {
        warn!(user_id = %row.user_id, "ListenBrainz: no external username, exiting task");
        return Ok(());
    };

    info!(
        user_id = %row.user_id,
        did = %row.did,
        username = %username,
        interval_secs = POLL_INTERVAL.as_secs(),
        "ListenBrainz: starting poll loop"
    );

    let mut watermark = row
        .last_scrobble_seen_at_utc()
        .unwrap_or_else(|| Utc::now() - ChronoDuration::hours(BACKFILL_HOURS));

    loop {
        tokio::select! {
            _ = cancel.cancelled() => {
                info!(user_id = %row.user_id, "ListenBrainz: cancelled");
                return Ok(());
            }
            // Queue time must not consume the poll timeout or inflate latency metrics.
            _ = async {
                tokio::time::sleep(POLL_INTERVAL).await;
                REQUESTS.wait().await;
            } => {}
        }

        let started = std::time::Instant::now();
        let poll = tokio::time::timeout(
            POLL_TIMEOUT,
            poll_once(
                &pool,
                &http,
                &enricher,
                &row,
                token.as_deref(),
                &username,
                watermark,
            ),
        );
        tokio::select! {
            _ = cancel.cancelled() => {
                info!(user_id = %row.user_id, "ListenBrainz: cancelled mid-poll");
                return Ok(());
            }
            result = poll => {
                // Timeouts count separately from errors: a provider that has
                // started hanging looks nothing like one returning 500s, and
                // averaging them into one failure rate hides that.
                let outcome = match &result {
                    Ok(Ok(_)) => "ok",
                    Ok(Err(_)) => "error",
                    Err(_) => "timeout",
                };
                rocksky_telemetry::metrics::record_work(
                    "mirror.poll",
                    outcome,
                    started.elapsed().as_secs_f64(),
                );
                match result {
                    Ok(Ok(new_watermark)) => watermark = new_watermark,
                    Ok(Err(e)) => {
                        error!(user_id = %row.user_id, error = %e, "ListenBrainz: poll failed");
                    }
                    Err(_) => {
                        error!(
                            user_id = %row.user_id,
                            timeout_secs = POLL_TIMEOUT.as_secs(),
                            "ListenBrainz: poll_once timed out, will retry next interval"
                        );
                    }
                }
            }
        }
    }
}

/// One poll of ListenBrainz for one user — this service's unit of work, so it
/// is also the span. `skip_all` because the arguments are connection pools and
/// credentials; the fields below are what is worth having in a trace.
#[tracing::instrument(
    name = "mirror.poll",
    skip_all,
    fields(
        otel.kind = "client",
        mirror.provider = "listenbrainz",
        mirror.user_id = %row.user_id,
        mirror.username = %username,
    ),
    err,
)]
async fn poll_once(
    pool: &Backend,
    http: &Client,
    enricher: &Enricher,
    row: &MirrorSourceRow,
    token: Option<&str>,
    username: &str,
    watermark: DateTime<Utc>,
) -> Result<DateTime<Utc>, Error> {
    info!(user_id = %row.user_id, "ListenBrainz: polling listens");

    let url = format!("{}/1/user/{username}/listens", api_url());
    let mut req = http.get(&url).query(&[
        ("count", &RECENT_LIMIT.to_string()),
        ("min_ts", &watermark.timestamp().to_string()),
    ]);
    if let Some(t) = token {
        req = req.header("Authorization", format!("Token {t}"));
    }

    let resp: ListensResponse = req.send().await?.error_for_status()?.json().await?;
    let items = resp.payload.listens.unwrap_or_default();

    info!(
        user_id = %row.user_id,
        fetched = items.len(),
        watermark = watermark.to_rfc3339(),
        "ListenBrainz: fetched listens"
    );

    let mut max_seen = watermark;
    let mut mirrored = 0usize;
    let mut skipped_dedup = 0usize;
    let mut skipped_refused = 0usize;

    // ListenBrainz returns newest-first; iterate oldest-first.
    for listen in items.into_iter().rev() {
        let at = DateTime::from_timestamp(listen.listened_at, 0).unwrap_or(watermark);
        if at <= watermark {
            continue;
        }

        let m = &listen.track_metadata;
        let title = normalize_text(&m.track_name);
        let artist = normalize_text(&m.artist_name);
        let album = normalize_text(&m.release_name.clone().unwrap_or_default());
        if title.is_empty() || artist.is_empty() {
            continue;
        }

        let mb_id = m
            .mbid_mapping
            .as_ref()
            .and_then(|m| m.recording_mbid.clone());
        let isrc = m.additional_info.as_ref().and_then(|i| i.isrc.clone());

        if dedup::already_scrobbled(
            pool,
            &row.user_id,
            &title,
            &artist,
            mb_id.as_deref(),
            isrc.as_deref(),
            at,
        )
        .await?
        {
            info!(
                user_id = %row.user_id,
                title = %title,
                artist = %artist,
                at = at.to_rfc3339(),
                "ListenBrainz: skipped (already scrobbled within dedup window)"
            );
            skipped_dedup += 1;
            if at > max_seen {
                max_seen = at;
            }
            continue;
        }

        let info = m.additional_info.as_ref();
        let duration_ms = info
            .and_then(|i| i.duration_ms)
            .or_else(|| info.and_then(|i| i.duration.map(|s| s as i64 * 1000)))
            .unwrap_or(0);

        let mut track = NormalizedTrack {
            title,
            album_artist: artist.clone(),
            artist,
            album,
            duration: duration_ms,
            timestamp: listen.listened_at,
            mb_id: mb_id.clone(),
            isrc: info.and_then(|i| i.isrc.clone()),
            album_art: None,
            spotify_link: info.and_then(|i| i.spotify_id.clone()),
            lastfm_link: None,
            track_number: info.and_then(|i| i.tracknumber),
            disc_number: info.and_then(|i| i.discnumber),
        };

        enricher.enrich(pool, http, &mut track).await;

        info!(
            user_id = %row.user_id,
            title = %track.title,
            artist = %track.artist,
            at = at.to_rfc3339(),
            "ListenBrainz: mirroring"
        );
        match rocksky::create_scrobble(http, &row.did, &track, Provider::Listenbrainz).await {
            Ok(_) => mirrored += 1,
            // A refused payload never becomes valid, so skip the play rather
            // than wedge every later one behind it.
            Err(e) if rocksky::is_refusal(&e) => {
                warn!(
                    user_id = %row.user_id,
                    title = %track.title,
                    artist = %track.artist,
                    error = %e,
                    "ListenBrainz: skipped (submission refused)"
                );
                skipped_refused += 1;
            }
            Err(e) => return Err(e),
        }

        if at > max_seen {
            max_seen = at;
        }
    }

    info!(
        user_id = %row.user_id,
        mirrored,
        skipped_dedup,
        skipped_refused,
        "ListenBrainz: poll complete"
    );

    db::touch_polled(pool, &row.user_id, Provider::Listenbrainz, Some(max_seen)).await?;
    Ok(max_seen)
}

#[derive(Debug, Deserialize)]
struct ListensResponse {
    payload: ListensPayload,
}

#[derive(Debug, Deserialize)]
struct ListensPayload {
    listens: Option<Vec<Listen>>,
}

#[derive(Debug, Deserialize)]
struct Listen {
    listened_at: i64,
    track_metadata: TrackMetadata,
}

#[derive(Debug, Deserialize)]
struct TrackMetadata {
    track_name: String,
    artist_name: String,
    release_name: Option<String>,
    additional_info: Option<AdditionalInfo>,
    mbid_mapping: Option<MbidMapping>,
}

#[derive(Debug, Deserialize)]
struct AdditionalInfo {
    duration_ms: Option<i64>,
    duration: Option<i32>,
    spotify_id: Option<String>,
    isrc: Option<String>,
    tracknumber: Option<i32>,
    discnumber: Option<i32>,
}

#[derive(Debug, Deserialize)]
struct MbidMapping {
    recording_mbid: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::time::advance;

    #[tokio::test(start_paused = true)]
    async fn concurrent_users_share_two_starts_per_second() {
        let pacer = RequestPacer::new();
        let start = Instant::now();
        let poll = || async {
            pacer.wait().await;
            start.elapsed().as_millis()
        };
        let mut starts = futures_util::future::join_all((0..6).map(|_| poll())).await;
        starts.sort_unstable();
        assert_eq!(starts, [0, 500, 1000, 1500, 2000, 2500]);
    }

    #[tokio::test(start_paused = true)]
    async fn cancelled_waiter_does_not_consume_a_slot() {
        let pacer = RequestPacer::new();
        let start = Instant::now();
        pacer.wait().await;
        assert!(
            tokio::time::timeout(Duration::from_millis(100), pacer.wait())
                .await
                .is_err()
        );
        pacer.wait().await;
        assert_eq!(start.elapsed(), Duration::from_millis(500));
    }

    #[tokio::test(start_paused = true)]
    async fn idle_time_does_not_accumulate_credits() {
        let pacer = RequestPacer::new();
        pacer.wait().await;
        advance(Duration::from_secs(60)).await;
        let start = Instant::now();
        pacer.wait().await;
        assert_eq!(start.elapsed(), Duration::ZERO);
        pacer.wait().await;
        assert_eq!(start.elapsed(), Duration::from_millis(500));
    }
}
