use rocksky_matching::client::MatchingClient;
use std::{env, sync::Arc, time::Duration};

use actix_cors::Cors;
use actix_limitation::{Limiter, RateLimiter};
use actix_session::SessionExt;
use actix_web::{
    dev::ServiceRequest,
    web::{self, Data},
    App, HttpServer,
};
use anyhow::Error;
use owo_colors::OwoColorize;

use crate::{cache::Cache, consts::BANNER, events::Events};

pub mod auth;
pub mod cache;
pub mod consts;
pub mod crypto;
pub mod deezer;
pub mod events;
pub mod handlers;
pub mod musicbrainz;
pub mod playing_now;
pub mod repo;
pub mod rocksky;
pub mod scrobbler;
pub mod spotify;
pub mod types;
pub mod xata;

pub async fn start_server() -> Result<(), Error> {
    println!("{}", BANNER.magenta());

    let cache = Cache::new()?;

    let nats_url = env::var("NATS_URL").unwrap_or_else(|_| "nats://localhost:4222".to_string());
    let nc = async_nats::connect(&nats_url).await?;
    let events = Arc::new(Events::new(nc));

    // Postgres when one is configured — keeping the read-only check, since
    // this service writes every scrobble it receives — and otherwise the
    // SQLite file the appview uses.
    let db = rocksky_pgurl::connect_handle("rocksky-webscrobbler", |opts| {
        opts.max_connections(10)
            .min_connections(5)
            .acquire_timeout(Duration::from_secs(10))
            .idle_timeout(Duration::from_secs(300))
            .max_lifetime(Duration::from_secs(1800))
    })
    .await?;
    tracing::info!(database = %db.source(), "webscrobbler database");

    let conn = Arc::new(db.primary().clone());

    let matcher = MatchingClient::from_env()?;
    let matcher = Arc::new(matcher);

    let host = env::var("WEBSCROBBLER_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port = env::var("WEBSCROBBLER_PORT")
        .unwrap_or_else(|_| "7883".to_string())
        .parse::<u16>()
        .unwrap_or(7883);

    tracing::info!(url = %format!("http://{}:{}", host, port).bright_green(), "Starting WebScrobbler server @");

    let limiter = web::Data::new(
        Limiter::builder("redis://127.0.0.1")
            .key_by(|req: &ServiceRequest| {
                req.get_session()
                    .get(&"session-id")
                    .unwrap_or_else(|_| req.cookie(&"rate-api-id").map(|c| c.to_string()))
            })
            .limit(100)
            .period(Duration::from_secs(60)) // 60 minutes
            .build()
            .unwrap(),
    );

    HttpServer::new(move || {
        let cors = Cors::permissive();
        App::new()
            .wrap(RateLimiter::default())
            .wrap(cors)
            // Registered last so it wraps everything else: one span and one
            // metric sample per request, covering every route including the
            // ones the rate limiter rejects.
            .wrap(rocksky_telemetry::middleware::Tracing)
            .app_data(limiter.clone())
            .app_data(Data::new(conn.clone()))
            .app_data(Data::new(cache.clone()))
            .app_data(Data::new(matcher.clone()))
            .app_data(Data::new(events.clone()))
            .service(handlers::index)
            .service(handlers::handle_scrobble)
    })
    .bind((host, port))?
    .run()
    .await?;
    Ok(())
}
