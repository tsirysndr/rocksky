//! Last.fm mirror — `user.getRecentTracks` polled every 30 seconds per user.
//!
//! Last.fm returns the currently-playing track at the top of the response with
//! `@attr.nowplaying = "true"`; those have no `date` and we skip them. Only
//! items with `date.uts` strictly newer than the watermark are mirrored.

use rocksky_db::Backend;
use std::time::Duration;

use anyhow::Error;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use reqwest::Client;
use serde::Deserialize;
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

const ENDPOINT: &str = "https://ws.audioscrobbler.com/2.0/";
const POLL_INTERVAL: Duration = Duration::from_secs(30);
// Hard ceiling on a single `poll_once`. Normal runs finish in under a second;
// reqwest's per-request timeout is 30s, so 90s comfortably absorbs even a
// large backfill batch while still recovering from a wedged DB/HTTP await.
const POLL_TIMEOUT: Duration = Duration::from_secs(90);
const RECENT_LIMIT: u32 = 50;
// `from` selects everything newer than the watermark, but a page holds only
// the newest RECENT_LIMIT of it. After an outage a listener can be hundreds
// of plays past the watermark, so pages are walked until one comes back
// short; advancing the watermark off page 1 alone would skip the rest for
// good. Ten pages is 500 plays per poll, enough for days of listening.
const MAX_PAGES: u32 = 10;
// Defensive backfill if the column is somehow NULL — the API normally seeds
// it on enable, but if it isn't we still want a sensible window instead of
// "now" (which would skip every scrobble that happened before this task booted).
const BACKFILL_HOURS: i64 = 24;

pub async fn run_user(
    pool: Backend,
    http: Client,
    enricher: Enricher,
    row: MirrorSourceRow,
    cancel: CancellationToken,
) -> Result<(), Error> {
    let api_key = match row.encrypted_api_key.as_deref() {
        Some(enc) => crypto::decrypt(enc)?,
        None => {
            warn!(user_id = %row.user_id, "Last.fm: no API key, exiting task");
            return Ok(());
        }
    };
    let Some(username) = row.external_username.clone() else {
        warn!(user_id = %row.user_id, "Last.fm: no external username, exiting task");
        return Ok(());
    };

    info!(
        user_id = %row.user_id,
        did = %row.did,
        username = %username,
        interval_secs = POLL_INTERVAL.as_secs(),
        "Last.fm: starting poll loop"
    );

    let mut watermark = row
        .last_scrobble_seen_at_utc()
        .unwrap_or_else(|| Utc::now() - ChronoDuration::hours(BACKFILL_HOURS));

    loop {
        tokio::select! {
            _ = cancel.cancelled() => {
                info!(user_id = %row.user_id, "Last.fm: cancelled");
                return Ok(());
            }
            _ = tokio::time::sleep(POLL_INTERVAL) => {}
        }

        let started = std::time::Instant::now();
        let poll = tokio::time::timeout(
            POLL_TIMEOUT,
            poll_once(
                &pool, &http, &enricher, &row, &api_key, &username, watermark,
            ),
        );
        tokio::select! {
            _ = cancel.cancelled() => {
                info!(user_id = %row.user_id, "Last.fm: cancelled mid-poll");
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
                        error!(user_id = %row.user_id, error = %e, "Last.fm: poll failed");
                    }
                    Err(_) => {
                        error!(
                            user_id = %row.user_id,
                            timeout_secs = POLL_TIMEOUT.as_secs(),
                            "Last.fm: poll_once timed out, will retry next interval"
                        );
                    }
                }
            }
        }
    }
}

/// One poll of Last.fm for one user — this service's unit of work, so it is
/// also the span. `skip_all` because the arguments are connection pools and
/// credentials; the fields below are what is worth having in a trace.
#[tracing::instrument(
    name = "mirror.poll",
    skip_all,
    fields(
        otel.kind = "client",
        mirror.provider = "lastfm",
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
    api_key: &str,
    username: &str,
    watermark: DateTime<Utc>,
) -> Result<DateTime<Utc>, Error> {
    info!(user_id = %row.user_id, "Last.fm: polling getRecentTracks");

    // Pages come newest-first and so does each page, so `items` ends up
    // newest-first overall; the loop below walks it from the other end.
    let mut items: Vec<TrackItem> = Vec::new();
    for page in 1..=MAX_PAGES {
        let resp: RecentTracksResponse = http
            .get(ENDPOINT)
            .query(&[
                ("method", "user.getrecenttracks"),
                ("user", username),
                ("api_key", api_key),
                ("format", "json"),
                ("limit", &RECENT_LIMIT.to_string()),
                ("page", &page.to_string()),
                ("from", &(watermark.timestamp() + 1).to_string()),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let batch = resp.recenttracks.track.unwrap_or_default();
        let full = batch.len() as u32 >= RECENT_LIMIT;
        items.extend(batch);
        if !full {
            break;
        }
    }
    info!(
        user_id = %row.user_id,
        fetched = items.len(),
        watermark = watermark.to_rfc3339(),
        "Last.fm: fetched recent tracks"
    );

    let mut max_seen = watermark;
    let mut mirrored = 0usize;
    let mut skipped_nowplaying = 0usize;
    let mut skipped_dedup = 0usize;
    let mut skipped_refused = 0usize;

    // Last.fm returns newest-first; iterate oldest-first so the watermark
    // moves monotonically.
    for item in items.into_iter().rev() {
        if item.attr.as_ref().and_then(|a| a.nowplaying.as_deref()) == Some("true") {
            skipped_nowplaying += 1;
            continue;
        }
        let Some(date) = item.date else { continue };
        let Ok(uts) = date.uts.parse::<i64>() else {
            continue;
        };
        let at = DateTime::from_timestamp(uts, 0).unwrap_or(watermark);
        if at <= watermark {
            continue;
        }

        let title = normalize_text(&item.name);
        let artist = normalize_text(&item.artist.text.unwrap_or_default());
        let album = normalize_text(&item.album.and_then(|a| a.text).unwrap_or_default());
        let mb_id = nonempty(item.mbid.clone());

        if title.is_empty() || artist.is_empty() {
            continue;
        }

        if dedup::already_scrobbled(
            pool,
            &row.user_id,
            &title,
            &artist,
            mb_id.as_deref(),
            None,
            at,
        )
        .await?
        {
            info!(
                user_id = %row.user_id,
                title = %title,
                artist = %artist,
                at = at.to_rfc3339(),
                "Last.fm: skipped (already scrobbled within dedup window)"
            );
            skipped_dedup += 1;
            if at > max_seen {
                max_seen = at;
            }
            continue;
        }

        let mut track = NormalizedTrack {
            title,
            album_artist: artist.clone(),
            artist,
            album,
            duration: 0, // user.getrecenttracks doesn't include duration
            timestamp: uts,
            mb_id,
            isrc: None,
            album_art: largest_image(&item.image),
            spotify_link: None,
            lastfm_link: nonempty(item.url),
            // user.getRecentTracks doesn't expose track/disc number; the
            // Spotify enricher fills them in.
            track_number: None,
            disc_number: None,
        };

        enricher.enrich(pool, http, &mut track).await;

        info!(
            user_id = %row.user_id,
            title = %track.title,
            artist = %track.artist,
            at = at.to_rfc3339(),
            "Last.fm: mirroring"
        );
        match rocksky::create_scrobble(http, &row.did, &track, Provider::Lastfm).await {
            Ok(_) => mirrored += 1,
            // A refused payload never becomes valid, so skip the play rather
            // than wedge every later one behind it.
            Err(e) if rocksky::is_refusal(&e) => {
                warn!(
                    user_id = %row.user_id,
                    title = %track.title,
                    artist = %track.artist,
                    error = %e,
                    "Last.fm: skipped (submission refused)"
                );
                skipped_refused += 1;
            }
            // Do not advance past a submission the durable queue did not accept.
            // Re-fetching prior successes is safe: their timestamped keys dedup.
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
        skipped_nowplaying,
        skipped_refused,
        "Last.fm: poll complete"
    );

    db::touch_polled(pool, &row.user_id, Provider::Lastfm, Some(max_seen)).await?;
    Ok(max_seen)
}

fn nonempty(s: Option<String>) -> Option<String> {
    s.filter(|v| !v.trim().is_empty())
}

fn largest_image(images: &Option<Vec<Image>>) -> Option<String> {
    images
        .as_ref()?
        .iter()
        .rev()
        .find(|i| i.text.as_deref().is_some_and(|t| !t.trim().is_empty()))
        .and_then(|i| i.text.clone())
}

#[derive(Debug, Deserialize)]
struct RecentTracksResponse {
    recenttracks: RecentTracks,
}

#[derive(Debug, Deserialize)]
struct RecentTracks {
    track: Option<Vec<TrackItem>>,
}

#[derive(Debug, Deserialize)]
struct TrackItem {
    name: String,
    artist: TextField,
    album: Option<TextField>,
    url: Option<String>,
    mbid: Option<String>,
    image: Option<Vec<Image>>,
    date: Option<DateField>,
    #[serde(rename = "@attr")]
    attr: Option<Attr>,
}

#[derive(Debug, Deserialize)]
struct TextField {
    #[serde(rename = "#text")]
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DateField {
    uts: String,
}

#[derive(Debug, Deserialize)]
struct Image {
    #[serde(rename = "#text")]
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Attr {
    nowplaying: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_null_album_does_not_break_recent_tracks() {
        let response: RecentTracksResponse = serde_json::from_str(
            r##"{
            "recenttracks":{"track":[
                {"name":"A","artist":{"#text":"Artist"}},
                {"name":"B","artist":{"#text":"Artist"},"album":null},
                {"name":"C","artist":{"#text":"Artist"},"album":{"#text":"Release"}}
            ]}
        }"##,
        )
        .unwrap();
        let albums: Vec<_> = response
            .recenttracks
            .track
            .unwrap()
            .into_iter()
            .map(|item| item.album.and_then(|a| a.text))
            .collect();
        assert_eq!(albums, [None, None, Some("Release".into())]);
    }
}
