//! A listener: `GET /mount`, answered with the stream's headers, a burst of
//! recent audio and then the live feed. Players that ask for ICY metadata
//! get the title spliced in every `metaint` bytes.

use std::sync::Arc;
use std::time::Duration;

use tokio::io::AsyncWriteExt;
use tokio::net::TcpStream;
use tokio::sync::broadcast::error::RecvError;

use crate::http::{self, Request};
use crate::mount::Mount;
use crate::Shared;

const WRITE_TIMEOUT: Duration = Duration::from_secs(15);

pub async fn handle(mut stream: TcpStream, req: Request, shared: &Arc<Shared>, mount: Arc<Mount>) {
    let total: usize = shared
        .mounts
        .list()
        .iter()
        .map(|m| m.listeners.load(std::sync::atomic::Ordering::Relaxed))
        .sum();
    if total >= shared.config.max_listeners {
        http::error(&mut stream, "503 Service Unavailable", "Server is full").await;
        return;
    }
    let icy = !mount.ogg && req.header("icy-metadata").is_some_and(|v| v.trim() == "1");
    let metaint = shared.config.metaint.max(16);
    let mut head = format!(
        "HTTP/1.0 200 OK\r\n\
         Server: {}\r\n\
         Connection: Close\r\n\
         Content-Type: {}\r\n\
         Cache-Control: no-cache, no-store\r\n\
         Pragma: no-cache\r\n\
         Expires: Mon, 26 Jul 1997 05:00:00 GMT\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Headers: Origin, Accept, X-Requested-With, Content-Type, Icy-MetaData\r\n\
         Access-Control-Allow-Methods: GET, OPTIONS, HEAD\r\n\
         Access-Control-Expose-Headers: Icy-MetaInt\r\n\
         icy-name: {}\r\n\
         icy-genre: {}\r\n\
         icy-description: {}\r\n\
         icy-url: {}\r\n\
         icy-pub: {}\r\n",
        crate::SERVER_HEADER,
        mount.info.content_type,
        header_safe(&mount.info.name),
        header_safe(&mount.info.genre),
        header_safe(&mount.info.description),
        header_safe(&mount.info.url),
        u8::from(mount.info.public),
    );
    if let Some(b) = mount.info.bitrate {
        head.push_str(&format!("icy-br: {b}\r\n"));
    }
    if !mount.info.audio_info.is_empty() {
        head.push_str(&format!(
            "ice-audio-info: {}\r\n",
            header_safe(&mount.info.audio_info)
        ));
    }
    if icy {
        head.push_str(&format!("icy-metaint: {metaint}\r\n"));
    }
    head.push_str("\r\n");
    if stream.write_all(head.as_bytes()).await.is_err() || req.method == "HEAD" {
        return;
    }
    let (burst, mut rx) = mount.subscribe();
    mount.listener_joined();
    tracing::debug!(mount = %mount.path, "icecast: listener joined");
    let mut meta = icy.then(|| Icy {
        metaint,
        since: 0,
        last: None,
    });
    let mut out = Vec::with_capacity(16 * 1024);
    let mut alive = true;
    for chunk in burst {
        out.clear();
        frame(&mut out, &chunk, &mut meta, &mount);
        if write(&mut stream, &out).await.is_err() {
            alive = false;
            break;
        }
    }
    while alive {
        match rx.recv().await {
            Ok(chunk) if chunk.is_empty() => break,
            Ok(chunk) => {
                out.clear();
                frame(&mut out, &chunk, &mut meta, &mount);
                if write(&mut stream, &out).await.is_err() {
                    break;
                }
            }
            Err(RecvError::Lagged(n)) => {
                tracing::debug!(mount = %mount.path, dropped = n, "icecast: listener too slow");
                break;
            }
            Err(RecvError::Closed) => break,
        }
    }
    mount.listener_left();
    let _ = stream.shutdown().await;
}

async fn write(stream: &mut TcpStream, bytes: &[u8]) -> Result<(), ()> {
    match tokio::time::timeout(WRITE_TIMEOUT, stream.write_all(bytes)).await {
        Ok(Ok(())) => Ok(()),
        _ => Err(()),
    }
}

fn frame(out: &mut Vec<u8>, chunk: &[u8], meta: &mut Option<Icy>, mount: &Mount) {
    match meta {
        None => out.extend_from_slice(chunk),
        Some(icy) => icy.splice(out, chunk, mount.title()),
    }
}

/// ICY metadata interleaving: after every `metaint` audio bytes one block,
/// `StreamTitle='…';` when the title changed and an empty one otherwise.
struct Icy {
    metaint: usize,
    since: usize,
    last: Option<String>,
}

impl Icy {
    fn splice(&mut self, out: &mut Vec<u8>, mut chunk: &[u8], title: Option<String>) {
        while !chunk.is_empty() {
            let room = self.metaint - self.since;
            let n = room.min(chunk.len());
            out.extend_from_slice(&chunk[..n]);
            chunk = &chunk[n..];
            self.since += n;
            if self.since == self.metaint {
                self.since = 0;
                if title != self.last {
                    self.last = title.clone();
                    let text = format!(
                        "StreamTitle='{}';",
                        title.as_deref().unwrap_or("").replace('\'', "’")
                    );
                    let mut block = text.into_bytes();
                    block.truncate(255 * 16);
                    let padded = block.len().div_ceil(16);
                    block.resize(padded * 16, 0);
                    out.push(padded as u8);
                    out.extend_from_slice(&block);
                } else {
                    out.push(0);
                }
            }
        }
    }
}

fn header_safe(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn metadata_blocks_land_every_metaint_bytes() {
        let mut icy = Icy {
            metaint: 10,
            since: 0,
            last: None,
        };
        let mut out = Vec::new();
        icy.splice(&mut out, &[1u8; 25], Some("A - B".into()));
        // 10 audio, block, 10 audio, empty block, 5 audio.
        assert_eq!(&out[..10], &[1u8; 10]);
        let len = out[10] as usize;
        assert_eq!(len, 2, "20 bytes of title pad to two 16-byte units");
        assert!(out[11..43].starts_with(b"StreamTitle='A - B';"));
        assert_eq!(&out[31..43], &[0u8; 12]);
        let after = 11 + 32;
        assert_eq!(&out[after..after + 10], &[1u8; 10]);
        assert_eq!(out[after + 10], 0);
        assert_eq!(out.len(), after + 11 + 5);
        let mut more = Vec::new();
        icy.splice(&mut more, &[2u8; 5], Some("A - B".into()));
        assert_eq!(more[5], 0, "same title: empty block");
    }
}
