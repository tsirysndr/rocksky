//! The admin interface sources and dashboards use: now-playing updates,
//! stats, killing a source, plus the public status page and JSON.

use std::sync::atomic::Ordering;
use std::sync::Arc;

use tokio::net::TcpStream;

use crate::http::{self, html_escape, xml_escape, Request};
use crate::Shared;

pub async fn handle(mut stream: TcpStream, req: Request, shared: &Arc<Shared>) {
    match req.path.as_str() {
        "/admin/metadata" | "/admin/metadata.xsl" => metadata(&mut stream, &req, shared).await,
        "/admin/stats" | "/admin/stats.xml" => {
            if !admin_ok(&req, shared) {
                return http::unauthorized(&mut stream).await;
            }
            let body = stats_xml(shared);
            http::respond(&mut stream, "200 OK", "text/xml", &[], body.as_bytes()).await
        }
        "/admin/killsource" => {
            if !admin_ok(&req, shared) {
                return http::unauthorized(&mut stream).await;
            }
            match req.query.get("mount").and_then(|m| shared.mounts.get(m)) {
                Some(mount) => {
                    mount.kill();
                    xml_message(&mut stream, "Source Removed", 1).await
                }
                None => xml_message(&mut stream, "Source does not exist", 0).await,
            }
        }
        "/status-json.xsl" => {
            let body = status_json(shared).to_string();
            http::respond(
                &mut stream,
                "200 OK",
                "application/json",
                &[],
                body.as_bytes(),
            )
            .await
        }
        "/" | "/status.xsl" | "/index.html" => {
            let body = index_html(shared);
            http::respond(&mut stream, "200 OK", "text/html", &[], body.as_bytes()).await
        }
        _ if req.path.starts_with("/admin/") => {
            if !admin_ok(&req, shared) {
                return http::unauthorized(&mut stream).await;
            }
            http::error(
                &mut stream,
                "404 Not Found",
                "The admin function requested is not available",
            )
            .await
        }
        _ => {
            http::error(
                &mut stream,
                "404 Not Found",
                "The file you requested could not be found",
            )
            .await
        }
    }
}

/// The admin password, when one is set.
fn admin_ok(req: &Request, shared: &Shared) -> bool {
    let admin = &shared.config.admin_password;
    !admin.is_empty() && req.basic_password().as_deref() == Some(admin.as_str())
}

/// Sources update their own mount with the source password; admins any mount.
async fn metadata(stream: &mut TcpStream, req: &Request, shared: &Arc<Shared>) {
    let password = req.basic_password();
    let source_ok = password.as_deref() == Some(shared.config.source_password.as_str());
    if !source_ok && !admin_ok(req, shared) {
        return http::unauthorized(stream).await;
    }
    if req.query.get("mode").map(String::as_str) != Some("updinfo") {
        return xml_message(stream, "No such action", 0).await;
    }
    let Some(mount) = req.query.get("mount").and_then(|m| shared.mounts.get(m)) else {
        return xml_message(stream, "Source does not exist", 0).await;
    };
    if mount.ogg {
        return xml_message(stream, "Mountpoint will not accept URL updates", 0).await;
    }
    let song = match (
        req.query.get("song"),
        req.query.get("artist"),
        req.query.get("title"),
    ) {
        (Some(song), _, _) => song.clone(),
        (None, Some(artist), Some(title)) if !artist.is_empty() => format!("{artist} - {title}"),
        (None, _, Some(title)) => title.clone(),
        (None, Some(artist), None) => artist.clone(),
        (None, None, None) => String::new(),
    };
    tracing::info!(mount = %mount.path, song = %song, "icecast: metadata update");
    mount.set_title(Some(song));
    xml_message(stream, "Metadata update successful", 1).await
}

async fn xml_message(stream: &mut TcpStream, message: &str, ret: u8) {
    let body = format!(
        "<?xml version=\"1.0\"?>\n<iceresponse><message>{}</message><return>{ret}</return></iceresponse>\n",
        xml_escape(message)
    );
    http::respond(stream, "200 OK", "text/xml", &[], body.as_bytes()).await;
}

fn stats_xml(shared: &Shared) -> String {
    let mut xml = format!(
        "<?xml version=\"1.0\"?>\n<icestats><server_id>{}</server_id><location>{}</location><admin>{}</admin>",
        xml_escape(crate::SERVER_HEADER),
        xml_escape(&shared.config.location),
        xml_escape(&shared.config.admin_email),
    );
    for m in shared.mounts.list() {
        xml.push_str(&format!(
            "<source mount=\"{}\"><listeners>{}</listeners><listener_peak>{}</listener_peak><server_name>{}</server_name><server_description>{}</server_description><genre>{}</genre><server_url>{}</server_url><server_type>{}</server_type><public>{}</public><title>{}</title><bitrate>{}</bitrate><total_bytes_read>{}</total_bytes_read></source>",
            xml_escape(&m.path),
            m.listeners.load(Ordering::Relaxed),
            m.peak_listeners.load(Ordering::Relaxed),
            xml_escape(&m.info.name),
            xml_escape(&m.info.description),
            xml_escape(&m.info.genre),
            xml_escape(&m.info.url),
            xml_escape(&m.info.content_type),
            u8::from(m.info.public),
            xml_escape(m.title().as_deref().unwrap_or("")),
            m.info.bitrate.unwrap_or(0),
            m.bytes_in.load(Ordering::Relaxed),
        ));
    }
    xml.push_str("</icestats>\n");
    xml
}

/// Icecast's `status-json.xsl` shape, as dashboards and apps read it.
pub fn status_json(shared: &Shared) -> serde_json::Value {
    let sources: Vec<serde_json::Value> = shared
        .mounts
        .list()
        .iter()
        .map(|m| {
            serde_json::json!({
                "listenurl": shared.listen_url(&m.path),
                "mount": m.path,
                "listeners": m.listeners.load(Ordering::Relaxed),
                "listener_peak": m.peak_listeners.load(Ordering::Relaxed),
                "server_name": m.info.name,
                "server_description": m.info.description,
                "genre": m.info.genre,
                "server_url": m.info.url,
                "server_type": m.info.content_type,
                "bitrate": m.info.bitrate,
                "audio_info": m.info.audio_info,
                "public": m.info.public,
                "title": m.title(),
                "stream_start_seconds": m.started.elapsed().as_secs(),
                "total_bytes_read": m.bytes_in.load(Ordering::Relaxed),
            })
        })
        .collect();
    serde_json::json!({
        "icestats": {
            "server_id": crate::SERVER_HEADER,
            "host": shared.host(),
            "location": shared.config.location,
            "admin": shared.config.admin_email,
            "source": sources,
        }
    })
}

fn index_html(shared: &Shared) -> String {
    let mut rows = String::new();
    for m in shared.mounts.list() {
        let url = shared.listen_url(&m.path);
        rows.push_str(&format!(
            "<li><a href=\"{url}\"><b>{}</b> {}</a> — {} · {} listener(s){}</li>",
            html_escape(&m.path),
            html_escape(&m.info.name),
            html_escape(&m.info.content_type),
            m.listeners.load(Ordering::Relaxed),
            m.title()
                .map(|t| format!(" · now playing: {}", html_escape(&t)))
                .unwrap_or_default(),
        ));
    }
    if rows.is_empty() {
        rows.push_str("<li>No stream is on air right now.</li>");
    }
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{}</title></head><body style=\"font-family:sans-serif;max-width:40em;margin:3em auto\"><h1>{}</h1><ul>{rows}</ul><p><a href=\"/status-json.xsl\">status-json.xsl</a></p></body></html>",
        html_escape(&shared.config.server_name),
        html_escape(&shared.config.server_name),
    )
}
