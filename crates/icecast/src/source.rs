//! A source connection: `SOURCE /mount HTTP/1.0` as older libshout sends,
//! or `PUT /mount HTTP/1.1` with `Expect: 100-continue` and chunked transfer
//! as newer ones do. The stream runs until the source hangs up or an admin
//! kills it.

use std::sync::Arc;

use bytes::Bytes;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::http::{self, Request};
use crate::mount::{Mount, StreamInfo};
use crate::ogg::Splitter;
use crate::Shared;

const READ: usize = 8 * 1024;

pub async fn handle(mut stream: TcpStream, req: Request, shared: &Arc<Shared>) {
    let config = &shared.config;
    if req.basic_password().as_deref() != Some(config.source_password.as_str()) {
        tracing::warn!(path = %req.path, "icecast: source login refused");
        http::unauthorized(&mut stream).await;
        return;
    }
    if !req.path.starts_with('/') || req.path.len() < 2 || req.path.starts_with("/admin") {
        http::error(&mut stream, "400 Bad Request", "Invalid mountpoint").await;
        return;
    }
    let info = stream_info(&req);
    let addr = stream
        .peer_addr()
        .map(|a| a.to_string())
        .unwrap_or_default();
    let mount = Mount::new(req.path.clone(), info, config.burst_size, addr);
    if shared.mounts.add(mount.clone()).is_err() {
        http::error(&mut stream, "403 Forbidden", "Mountpoint in use").await;
        return;
    }
    let put = req.method == "PUT";
    let expect_continue = req
        .header("expect")
        .is_some_and(|e| e.eq_ignore_ascii_case("100-continue"));
    let greeting: &[u8] = if put && expect_continue {
        b"HTTP/1.1 100 Continue\r\n\r\n"
    } else {
        b"HTTP/1.0 200 OK\r\n\r\n"
    };
    if stream.write_all(greeting).await.is_err() {
        shared.mounts.remove(&mount);
        return;
    }
    tracing::info!(mount = %mount.path, content_type = %mount.info.content_type, "icecast: source connected");
    let mut chunked = req
        .header("transfer-encoding")
        .is_some_and(|t| t.to_ascii_lowercase().contains("chunked"))
        .then(Chunked::default);
    let mut splitter = mount.ogg.then(Splitter::default);
    let mut feed = |mount: &Mount, bytes: &[u8]| {
        let payload: Vec<u8> = match chunked.as_mut() {
            Some(c) => c.push(bytes),
            None => bytes.to_vec(),
        };
        if payload.is_empty() {
            return;
        }
        match splitter.as_mut() {
            Some(s) => {
                for page in s.push(&payload) {
                    mount.publish_page(page);
                }
            }
            None => mount.publish(Bytes::from(payload)),
        }
    };
    if !req.rest.is_empty() {
        feed(&mount, &req.rest);
    }
    let mut buf = vec![0u8; READ];
    loop {
        tokio::select! {
            read = stream.read(&mut buf) => match read {
                Ok(0) | Err(_) => break,
                Ok(n) => feed(&mount, &buf[..n]),
            },
            _ = mount.killed() => {
                let _ = stream.write_all(b"HTTP/1.0 200 OK\r\n\r\n").await;
                break;
            }
        }
    }
    tracing::info!(mount = %mount.path, bytes = mount.bytes_in.load(std::sync::atomic::Ordering::Relaxed), "icecast: source left");
    mount.close();
    shared.mounts.remove(&mount);
}

/// The stream's description from the `ice-*` headers (`icy-*` accepted too).
fn stream_info(req: &Request) -> StreamInfo {
    let get = |a: &str, b: &str| {
        req.header(a)
            .or_else(|| req.header(b))
            .unwrap_or("")
            .to_string()
    };
    let audio_info = get("ice-audio-info", "icy-audio-info");
    let mut bitrate = get("ice-bitrate", "icy-br").parse::<u32>().ok();
    if bitrate.is_none() {
        bitrate = audio_info
            .split(';')
            .filter_map(|kv| kv.split_once('='))
            .find(|(k, _)| k.trim() == "ice-bitrate" || k.trim() == "bitrate")
            .and_then(|(_, v)| v.trim().parse().ok());
    }
    StreamInfo {
        name: get("ice-name", "icy-name"),
        description: get("ice-description", "icy-description"),
        genre: get("ice-genre", "icy-genre"),
        url: get("ice-url", "icy-url"),
        public: matches!(get("ice-public", "icy-pub").as_str(), "1" | "true"),
        content_type: req
            .header("content-type")
            .map(|c| c.split(';').next().unwrap_or(c).trim().to_string())
            .filter(|c| !c.is_empty())
            .unwrap_or_else(|| "audio/mpeg".into()),
        bitrate,
        audio_info,
    }
}

/// HTTP/1.1 chunked transfer decoding, fed in arbitrary pieces.
#[derive(Default)]
struct Chunked {
    line: Vec<u8>,
    remaining: usize,
    /// After a chunk's data, its trailing CRLF.
    skip: usize,
    done: bool,
}

impl Chunked {
    fn push(&mut self, mut bytes: &[u8]) -> Vec<u8> {
        let mut out = Vec::with_capacity(bytes.len());
        while !bytes.is_empty() && !self.done {
            if self.skip > 0 {
                let n = self.skip.min(bytes.len());
                self.skip -= n;
                bytes = &bytes[n..];
                continue;
            }
            if self.remaining > 0 {
                let n = self.remaining.min(bytes.len());
                out.extend_from_slice(&bytes[..n]);
                self.remaining -= n;
                bytes = &bytes[n..];
                if self.remaining == 0 {
                    self.skip = 2;
                }
                continue;
            }
            match bytes.iter().position(|&b| b == b'\n') {
                None => {
                    self.line.extend_from_slice(bytes);
                    bytes = &[];
                }
                Some(pos) => {
                    self.line.extend_from_slice(&bytes[..pos]);
                    bytes = &bytes[pos + 1..];
                    let text = String::from_utf8_lossy(&self.line).trim().to_string();
                    self.line.clear();
                    if text.is_empty() {
                        continue;
                    }
                    let size = text.split(';').next().unwrap_or("");
                    match usize::from_str_radix(size.trim(), 16) {
                        Ok(0) => self.done = true,
                        Ok(n) => self.remaining = n,
                        Err(_) => self.done = true,
                    }
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunked_decoding_survives_split_boundaries() {
        let wire = b"4\r\nWiki\r\n5\r\npedia\r\nE\r\n in\r\n\r\nchunks.\r\n0\r\n\r\n";
        let mut c = Chunked::default();
        let mut out = Vec::new();
        for piece in wire.chunks(3) {
            out.extend(c.push(piece));
        }
        assert_eq!(
            String::from_utf8(out).unwrap(),
            "Wikipedia in\r\n\r\nchunks."
        );
        assert!(c.done);
    }
}
