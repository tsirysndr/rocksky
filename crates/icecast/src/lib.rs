//! A small Icecast-compatible server. Sources (the DJ console's live
//! broadcasting, or any libshout-based client) connect with `SOURCE` or
//! `PUT`; listeners connect with any player that speaks HTTP; the admin
//! and status endpoints answer the way Icecast's do, so now-playing updates
//! and dashboards work unchanged.

mod admin;
mod http;
mod listener;
mod mount;
mod ogg;
mod source;

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Notify;

pub use mount::StreamInfo;

pub const SERVER_HEADER: &str = concat!(
    "Icecast 2.4.4 (rocksky-icecast ",
    env!("CARGO_PKG_VERSION"),
    ")"
);

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(default)]
pub struct Config {
    pub enabled: bool,
    pub bind: String,
    pub port: u16,
    /// What a source must present; empty keeps the server off.
    pub source_password: String,
    /// Unlocks `/admin/stats` and `/admin/killsource`; empty disables them.
    pub admin_password: String,
    /// Listeners across every mount.
    pub max_listeners: usize,
    /// Bytes of recent audio a new listener gets at once.
    pub burst_size: usize,
    /// Bytes between ICY metadata blocks for players that ask for them.
    pub metaint: usize,
    /// Shown on the status page and in `status-json.xsl`.
    pub server_name: String,
    pub location: String,
    pub admin_email: String,
    /// Host name used in listen URLs; empty picks the bind address or the machine's name.
    pub hostname: String,
    /// Where listeners reach the server from outside, e.g. behind a tunnel
    /// or reverse proxy (`https://radio.example.com`); listen URLs are built
    /// on it instead of the host and port.
    pub public_url: String,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            enabled: false,
            bind: "0.0.0.0".into(),
            port: 8000,
            source_password: String::new(),
            admin_password: String::new(),
            max_listeners: 100,
            burst_size: 64 * 1024,
            metaint: 16_000,
            server_name: "Rocksky playerd".into(),
            location: String::new(),
            admin_email: String::new(),
            hostname: String::new(),
            public_url: String::new(),
        }
    }
}

/// What every connection handler shares.
pub struct Shared {
    pub config: Config,
    pub mounts: mount::Mounts,
    port: u16,
}

impl Shared {
    fn host(&self) -> String {
        if !self.config.hostname.is_empty() {
            return self.config.hostname.clone();
        }
        match self.config.bind.as_str() {
            "0.0.0.0" | "::" | "[::]" | "" => "localhost".into(),
            other => other.to_string(),
        }
    }

    fn listen_url(&self, mount: &str) -> String {
        let public = self.config.public_url.trim().trim_end_matches('/');
        if !public.is_empty() {
            return format!("{public}{mount}");
        }
        format!("http://{}:{}{}", self.host(), self.port, mount)
    }
}

/// One mount's figures, for whoever embeds the server.
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MountStats {
    pub mount: String,
    pub url: String,
    pub listeners: usize,
    pub peak_listeners: usize,
    pub name: String,
    pub content_type: String,
    pub bitrate: Option<u32>,
    pub title: Option<String>,
}

pub struct Server {
    shared: Arc<Shared>,
    stop: Arc<Notify>,
}

impl Server {
    /// Binds and starts accepting; the server runs until `stop` or drop.
    pub async fn start(config: Config) -> std::io::Result<Server> {
        if config.source_password.is_empty() {
            return Err(std::io::Error::other(
                "icecast: source_password is required",
            ));
        }
        let listener = TcpListener::bind((config.bind.as_str(), config.port)).await?;
        let port = listener.local_addr()?.port();
        let shared = Arc::new(Shared {
            config,
            mounts: mount::Mounts::default(),
            port,
        });
        let stop = Arc::new(Notify::new());
        tokio::spawn(accept_loop(listener, shared.clone(), stop.clone()));
        Ok(Server { shared, stop })
    }

    pub fn port(&self) -> u16 {
        self.shared.port
    }

    pub fn listen_url(&self, mount: &str) -> String {
        self.shared.listen_url(mount)
    }

    pub fn stats(&self) -> Vec<MountStats> {
        self.shared
            .mounts
            .list()
            .iter()
            .map(|m| MountStats {
                mount: m.path.clone(),
                url: self.shared.listen_url(&m.path),
                listeners: m.listeners.load(std::sync::atomic::Ordering::Relaxed),
                peak_listeners: m.peak_listeners.load(std::sync::atomic::Ordering::Relaxed),
                name: m.info.name.clone(),
                content_type: m.info.content_type.clone(),
                bitrate: m.info.bitrate,
                title: m.title(),
            })
            .collect()
    }

    pub fn status_json(&self) -> serde_json::Value {
        admin::status_json(&self.shared)
    }

    pub fn stop(&self) {
        self.stop.notify_waiters();
        self.stop.notify_one();
        for m in self.shared.mounts.list() {
            m.kill();
        }
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.stop();
    }
}

async fn accept_loop(listener: TcpListener, shared: Arc<Shared>, stop: Arc<Notify>) {
    loop {
        tokio::select! {
            _ = stop.notified() => break,
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) => {
                    let shared = shared.clone();
                    tokio::spawn(async move { connection(stream, shared).await });
                }
                Err(e) => {
                    tracing::warn!(error = %e, "icecast: accept failed");
                    tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                }
            },
        }
    }
}

async fn connection(mut stream: TcpStream, shared: Arc<Shared>) {
    let _ = stream.set_nodelay(true);
    let Some(req) = http::read_request(&mut stream).await else {
        return;
    };
    match req.method.as_str() {
        "SOURCE" | "PUT" => source::handle(stream, req, &shared).await,
        "GET" | "HEAD" => {
            if req.path.starts_with("/admin")
                || req.path == "/"
                || req.path.ends_with(".xsl")
                || req.path == "/index.html"
            {
                admin::handle(stream, req, &shared).await
            } else if let Some(mount) = shared.mounts.get(&req.path) {
                listener::handle(stream, req, &shared, mount).await
            } else {
                http::error(
                    &mut stream,
                    "404 Not Found",
                    "The file you requested could not be found",
                )
                .await
            }
        }
        "OPTIONS" => {
            http::respond(
                &mut stream,
                "200 OK",
                "text/plain",
                &[
                    ("Access-Control-Allow-Methods", "GET, OPTIONS, HEAD"),
                    (
                        "Access-Control-Allow-Headers",
                        "Origin, Accept, X-Requested-With, Content-Type, Icy-MetaData",
                    ),
                ],
                b"",
            )
            .await
        }
        _ => http::error(&mut stream, "405 Method Not Allowed", "Method not allowed").await,
    }
}
