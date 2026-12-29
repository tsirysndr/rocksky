//! The DJ console's own broadcaster as a source: what ON AIR does against
//! the built-in server, heard by a listener.

use std::sync::Arc;
use std::time::Duration;

use rocksky_dj_broadcast::connection::{Handle, Song};
use rocksky_dj_broadcast::{Profile, Status};
use rocksky_icecast::{Config, Server};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_dj_broadcaster_streams_mp3_into_the_built_in_server() {
    let server = Server::start(Config {
        enabled: true,
        bind: "127.0.0.1".into(),
        port: 0,
        source_password: "hackme".into(),
        metaint: 256,
        ..Default::default()
    })
    .await
    .unwrap();
    let profile = Profile {
        name: "This playerd".into(),
        enabled: true,
        host: "127.0.0.1".into(),
        port: server.port(),
        mount: "/live".into(),
        password: "hackme".into(),
        stream_name: "Rocksky DJ".into(),
        ..Default::default()
    };
    let handle = Handle::spawn(profile, 44100, Arc::new(|| {}));
    for _ in 0..200 {
        if handle.report().status == Status::Connected {
            break;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    assert_eq!(
        handle.report().status,
        Status::Connected,
        "{:?}",
        handle.report()
    );
    assert_eq!(server.stats()[0].name, "Rocksky DJ");

    handle.set_song(Some(Song {
        text: "Daft Punk - Da Funk".into(),
        artist_title: None,
    }));
    let feeder = {
        let handle = Arc::new(handle);
        let h = handle.clone();
        tokio::spawn(async move {
            let block: Vec<f32> = (0..4096)
                .map(|i| ((i / 2) as f32 * 0.05).sin() * 0.3)
                .collect();
            for _ in 0..200 {
                h.push_audio(&block);
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        });
        handle
    };

    let mut l = TcpStream::connect(("127.0.0.1", server.port()))
        .await
        .unwrap();
    l.write_all(b"GET /live HTTP/1.0\r\nIcy-MetaData: 1\r\n\r\n")
        .await
        .unwrap();
    let mut got = Vec::new();
    let mut chunk = [0u8; 4096];
    while got.len() < 20_000 {
        let n = tokio::time::timeout(Duration::from_secs(10), l.read(&mut chunk))
            .await
            .expect("audio keeps coming")
            .unwrap();
        assert!(n > 0);
        got.extend_from_slice(&chunk[..n]);
    }
    let text = String::from_utf8_lossy(&got);
    assert!(text.starts_with("HTTP/1.0 200 OK"));
    assert!(text.contains("Content-Type: audio/mpeg"));
    assert!(text.contains("icy-metaint: 256"));
    assert!(
        got.windows(2)
            .any(|w| w[0] == 0xFF && (w[1] & 0xE0) == 0xE0),
        "MPEG frames"
    );
    for _ in 0..100 {
        if server.stats()[0].title.is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    assert_eq!(
        server.stats()[0].title.as_deref(),
        Some("Daft Punk - Da Funk")
    );
    assert!(
        text.contains("StreamTitle='Daft Punk - Da Funk';"),
        "title spliced into the stream"
    );
    assert_eq!(server.stats()[0].listeners, 1);
    drop(l);
    drop(feeder);
}
