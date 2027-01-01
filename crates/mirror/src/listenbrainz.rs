//! ListenBrainz mirror — poll each user after 30s and a shared rate-limit slot.
//!
//! ListenBrainz tokens are sent as `Authorization: Token <token>`. We page
//! with `min_ts` (exclusive lower bound) so the watermark trims the response
//! server-side.

use rocksky_db::Backend;
use std::{env, time::Duration};

use anyhow::{Context, Error};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use reqwest::Client;
use serde::Deserialize;
use serde_json::value::RawValue;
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
                        error!(user_id = %row.user_id, error = %format_args!("{e:#}"), "ListenBrainz: poll failed");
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

    let response = req.send().await?.error_for_status()?;
    let body = response
        .bytes()
        .await
        .context("reading ListenBrainz response")?;
    let (items, skipped_malformed) = decode_listens(&body, |index, error| {
        warn!(
            user_id = %row.user_id,
            index,
            field = %error.path(),
            error = %error.inner(),
            "ListenBrainz: skipping malformed listen"
        );
    })?;
    drop(body);

    info!(
        user_id = %row.user_id,
        fetched = items.len() + skipped_malformed,
        skipped_malformed,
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

// Validate the envelope first, then decode each listen independently. A broken
// response fails the poll, while a single bad record cannot discard its peers.
fn decode_listens(
    body: &[u8],
    mut report: impl FnMut(usize, serde_path_to_error::Error<serde_json::Error>),
) -> Result<(Vec<Listen>, usize), Error> {
    let mut de = serde_json::Deserializer::from_slice(body);
    let response: ListensResponse<'_> =
        serde_path_to_error::deserialize(&mut de).context("decoding ListenBrainz response")?;
    de.end().context("trailing data in ListenBrainz response")?;
    let raw = response.payload.listens.unwrap_or_default();
    let mut items = Vec::with_capacity(raw.len());
    for (index, entry) in raw.iter().enumerate() {
        let mut de = serde_json::Deserializer::from_str(entry.get());
        match serde_path_to_error::deserialize::<_, Listen>(&mut de) {
            Ok(listen) => items.push(listen),
            Err(error) => report(index, error),
        }
    }
    let skipped = raw.len() - items.len();
    Ok((items, skipped))
}

#[derive(Debug, Deserialize)]
struct ListensResponse<'a> {
    #[serde(borrow)]
    payload: ListensPayload<'a>,
}

#[derive(Debug, Deserialize)]
struct ListensPayload<'a> {
    #[serde(borrow)]
    listens: Option<Vec<&'a RawValue>>,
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

    #[test]
    fn bad_records_do_not_discard_neighbors_or_change_order() {
        let body = br#"{"payload":{"listens":[
            {"listened_at":4,"track_metadata":{"track_name":"A","artist_name":"Artist"}},
            {"listened_at":3,"track_metadata":{"track_name":"B","artist_name":"Artist",
                "additional_info":{"discnumber":"invalid"}}},
            null,
            {"listened_at":2},
            {"listened_at":1,"track_metadata":{"track_name":"C","artist_name":"Artist","release_name":null}}
        ]}}"#;
        let mut errors = Vec::new();
        let (items, skipped) = decode_listens(body, |i, e| errors.push((i, e))).unwrap();
        assert_eq!(
            errors.iter().map(|(i, _)| *i).collect::<Vec<_>>(),
            [1, 2, 3]
        );
        assert_eq!(
            errors[0].1.path().to_string(),
            "track_metadata.additional_info.discnumber"
        );
        assert!(errors[0].1.inner().to_string().contains("expected i32"));
        assert_eq!(skipped, 3);
        assert_eq!(
            items.iter().map(|l| l.listened_at).collect::<Vec<_>>(),
            [4, 1]
        );
        assert!(items
            .iter()
            .all(|l| l.track_metadata.release_name.is_none()));
    }

    #[test]
    fn bad_envelope_is_an_error_with_field_and_reason() {
        let err = decode_listens(br#"{"payload":{"listens":false}}"#, |_, _| {}).unwrap_err();
        let message = format!("{err:#}");
        assert!(message.contains("payload.listens"), "{message}");
        assert!(message.contains("invalid type"), "{message}");
        assert!(decode_listens(br#"{"payload":{"listens":["#, |_, _| {}).is_err());
        assert!(decode_listens(br#"{"payload":{}} garbage"#, |_, _| {}).is_err());
    }

    #[test]
    fn empty_batch_is_distinct_from_all_malformed() {
        for body in [
            r#"{"payload":{}}"#,
            r#"{"payload":{"listens":null}}"#,
            r#"{"payload":{"listens":[]}}"#,
        ] {
            let (items, skipped) = decode_listens(body.as_bytes(), |_, _| {}).unwrap();
            assert!(items.is_empty());
            assert_eq!(skipped, 0);
        }
        let (items, skipped) =
            decode_listens(br#"{"payload":{"listens":[{}]}}"#, |_, _| {}).unwrap();
        assert!(items.is_empty());
        assert_eq!(skipped, 1);
    }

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
