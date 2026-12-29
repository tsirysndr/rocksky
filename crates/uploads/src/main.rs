use anyhow::{Context, Result};
use rocksky_uploads::catalogue::ApiCatalogue;
use rocksky_uploads::config::Config;
use rocksky_uploads::state::AppState;
use rocksky_uploads::storage::S3Objects;
use rocksky_uploads::store::PgStore;
use rocksky_uploads::tokens::RedisTokens;
use rocksky_uploads::typesense::TypesenseIndex;
use std::sync::Arc;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info,tower_http=warn")),
        )
        .init();

    let config = Config::from_env()?;
    let http = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .build()?;

    let state = AppState {
        store: Arc::new(PgStore::connect(&config.database_url)?),
        objects: Arc::new(S3Objects::new(
            config.s3.clone(),
            config.storage_encryption_key.clone(),
        )),
        catalogue: Arc::new(ApiCatalogue::new(http.clone(), &config.api_url)),
        tokens: Arc::new(
            RedisTokens::connect(&config.redis_url)
                .await
                .context("redis")?,
        ),
        index: Arc::new(TypesenseIndex::new(http.clone(), config.typesense.clone())),
        http,
        config: Arc::new(config.clone()),
    };

    let listener = tokio::net::TcpListener::bind(config.bind).await?;
    tracing::info!(bind = %config.bind, api = %config.api_url, "rocksky-uploads listening");
    axum::serve(listener, rocksky_uploads::router(state).await?)
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

async fn shutdown() {
    use tokio::signal::unix::{signal, SignalKind};
    let mut term = signal(SignalKind::terminate()).expect("SIGTERM handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = term.recv() => {}
    }
    tracing::info!("shutting down");
}
