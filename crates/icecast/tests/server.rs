use std::time::Duration;

use rocksky_icecast::{Config, Server};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

async fn server() -> Server {
    Server::start(Config {
        enabled: true,
        bind: "127.0.0.1".into(),
        port: 0,
        source_password: "hackme".into(),
        admin_password: "admin".into(),
        max_listeners: 2,
        burst_size: 1024,
        metaint: 64,
        ..Default::default()
    })
    .await
    .unwrap()
}

async fn connect(server: &Server) -> TcpStream {
    TcpStream::connect(("127.0.0.1", server.port()))
        .await
        .unwrap()
}

/// Reads until the head's blank line; returns (head, bytes after it).
async fn read_head(stream: &mut TcpStream) -> (String, Vec<u8>) {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 1024];
    loop {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut chunk))
            .await
            .expect("response in time")
            .unwrap();
        assert!(n > 0, "connection closed before a response");
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            let rest = buf.split_off(pos + 4);
            return (String::from_utf8_lossy(&buf).into_owned(), rest);
        }
    }
}

async fn read_some(stream: &mut TcpStream, at_least: usize) -> Vec<u8> {
    let mut out = Vec::new();
    let mut chunk = [0u8; 4096];
    while out.len() < at_least {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut chunk))
            .await
            .expect("stream data in time")
            .unwrap();
        if n == 0 {
            break;
        }
        out.extend_from_slice(&chunk[..n]);
    }
    out
}

async fn source(server: &Server, mount: &str, password: &str) -> TcpStream {
    let mut s = connect(server).await;
    let auth = base64_encode(&format!("source:{password}"));
    s.write_all(
        format!(
            "SOURCE {mount} HTTP/1.0\r\nAuthorization: Basic {auth}\r\nContent-Type: audio/mpeg\r\nice-name: Test Radio\r\nice-genre: Live Mix\r\nice-public: 0\r\nice-audio-info: ice-bitrate=128;ice-channels=2\r\n\r\n"
        )
        .as_bytes(),
    )
    .await
    .unwrap();
    s
}

fn base64_encode(s: &str) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let b = s.as_bytes();
    let mut out = String::new();
    for c in b.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 {
            T[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        out.push(if c.len() > 2 {
            T[n as usize & 63] as char
        } else {
            '='
        });
    }
    out
}

#[tokio::test]
async fn a_listener_hears_the_source_with_a_burst_of_what_came_before() {
    let server = server().await;
    let mut src = source(&server, "/live", "hackme").await;
    let (head, _) = read_head(&mut src).await;
    assert!(head.starts_with("HTTP/1.0 200 OK"), "{head}");
    src.write_all(&[1u8; 600]).await.unwrap();
    tokio::time::sleep(Duration::from_millis(50)).await;

    let mut l = connect(&server).await;
    l.write_all(b"GET /live HTTP/1.1\r\nHost: x\r\n\r\n")
        .await
        .unwrap();
    let (head, rest) = read_head(&mut l).await;
    assert!(head.starts_with("HTTP/1.0 200 OK"), "{head}");
    assert!(head.contains("Content-Type: audio/mpeg"));
    assert!(head.contains("icy-name: Test Radio"));
    assert!(head.contains("icy-br: 128"));
    assert!(!head.contains("icy-metaint"), "not asked for");
    src.write_all(&[2u8; 300]).await.unwrap();
    let mut data = rest;
    data.extend(read_some(&mut l, 900 - data.len()).await);
    assert_eq!(data.iter().filter(|&&b| b == 1).count(), 600, "the burst");
    assert_eq!(
        data.iter().filter(|&&b| b == 2).count(),
        300,
        "the live feed"
    );

    let stats = server.stats();
    assert_eq!(stats.len(), 1);
    assert_eq!(stats[0].listeners, 1);
    assert_eq!(stats[0].mount, "/live");

    drop(src);
    let tail = read_some(&mut l, 1 << 20).await;
    assert!(tail.is_empty() || tail.iter().all(|&b| b == 2));
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert!(
        server.stats().is_empty(),
        "the mount is gone with its source"
    );
}

#[tokio::test]
async fn icy_metadata_is_spliced_in_for_players_that_ask() {
    let server = server().await;
    let mut src = source(&server, "/live", "hackme").await;
    read_head(&mut src).await;

    let mut admin = connect(&server).await;
    let auth = base64_encode("source:hackme");
    admin
        .write_all(format!("GET /admin/metadata?mode=updinfo&mount=%2Flive&song=Daft+Punk+-+Around+the+World HTTP/1.0\r\nAuthorization: Basic {auth}\r\n\r\n").as_bytes())
        .await
        .unwrap();
    let (head, body) = read_head(&mut admin).await;
    assert!(head.starts_with("HTTP/1.0 200 OK"), "{head}");
    let body = String::from_utf8_lossy(&body);
    assert!(body.contains("Metadata update successful"), "{body}");

    let mut l = connect(&server).await;
    l.write_all(b"GET /live HTTP/1.0\r\nIcy-MetaData: 1\r\n\r\n")
        .await
        .unwrap();
    let (head, rest) = read_head(&mut l).await;
    assert!(head.contains("icy-metaint: 64"), "{head}");
    src.write_all(&[9u8; 200]).await.unwrap();
    let mut data = rest;
    data.extend(read_some(&mut l, 64 + 1 + 48).await);
    assert_eq!(&data[..64], &[9u8; 64]);
    let len = data[64] as usize * 16;
    let block = String::from_utf8_lossy(&data[65..65 + len]).into_owned();
    assert!(
        block.starts_with("StreamTitle='Daft Punk - Around the World';"),
        "{block}"
    );
    assert!(server.stats()[0].title.as_deref() == Some("Daft Punk - Around the World"));
}

#[tokio::test]
async fn put_with_expect_and_chunked_transfer_streams_too() {
    let server = server().await;
    let mut src = connect(&server).await;
    let auth = base64_encode("source:hackme");
    src.write_all(format!("PUT /put HTTP/1.1\r\nHost: x\r\nAuthorization: Basic {auth}\r\nContent-Type: audio/aac\r\nExpect: 100-continue\r\nTransfer-Encoding: chunked\r\n\r\n").as_bytes())
        .await
        .unwrap();
    let (head, _) = read_head(&mut src).await;
    assert!(head.starts_with("HTTP/1.1 100 Continue"), "{head}");
    src.write_all(b"5\r\nhello\r\n").await.unwrap();
    tokio::time::sleep(Duration::from_millis(30)).await;
    let mut l = connect(&server).await;
    l.write_all(b"GET /put HTTP/1.0\r\n\r\n").await.unwrap();
    let (head, rest) = read_head(&mut l).await;
    assert!(head.contains("Content-Type: audio/aac"), "{head}");
    src.write_all(b"6\r\n world\r\n").await.unwrap();
    let mut data = rest;
    data.extend(read_some(&mut l, 11 - data.len()).await);
    assert_eq!(&data[..], b"hello world");
}

#[tokio::test]
async fn refusals_look_like_icecast() {
    let server = server().await;
    let mut bad = source(&server, "/live", "wrong").await;
    let (head, _) = read_head(&mut bad).await;
    assert!(head.starts_with("HTTP/1.0 401"), "{head}");

    let mut src = source(&server, "/live", "hackme").await;
    read_head(&mut src).await;
    let mut dup = source(&server, "/live", "hackme").await;
    let (head, body) = read_head(&mut dup).await;
    assert!(head.starts_with("HTTP/1.0 403"), "{head}");
    assert!(String::from_utf8_lossy(&body).contains("Mountpoint in use"));

    let mut l = connect(&server).await;
    l.write_all(b"GET /nothing HTTP/1.0\r\n\r\n").await.unwrap();
    let (head, _) = read_head(&mut l).await;
    assert!(head.starts_with("HTTP/1.0 404"), "{head}");

    let mut stats = connect(&server).await;
    stats
        .write_all(b"GET /admin/stats HTTP/1.0\r\n\r\n")
        .await
        .unwrap();
    let (head, _) = read_head(&mut stats).await;
    assert!(head.starts_with("HTTP/1.0 401"), "{head}");

    let mut l1 = connect(&server).await;
    l1.write_all(b"GET /live HTTP/1.0\r\n\r\n").await.unwrap();
    read_head(&mut l1).await;
    let mut l2 = connect(&server).await;
    l2.write_all(b"GET /live HTTP/1.0\r\n\r\n").await.unwrap();
    read_head(&mut l2).await;
    let mut l3 = connect(&server).await;
    l3.write_all(b"GET /live HTTP/1.0\r\n\r\n").await.unwrap();
    let (head, _) = read_head(&mut l3).await;
    assert!(head.starts_with("HTTP/1.0 503"), "{head}");
}

fn ogg_page(bos: bool, granule: u64, body: &[u8]) -> Vec<u8> {
    let mut p = Vec::new();
    p.extend_from_slice(b"OggS");
    p.push(0);
    p.push(if bos { 0x02 } else { 0 });
    p.extend_from_slice(&granule.to_le_bytes());
    p.extend_from_slice(&[0u8; 12]);
    p.push(1);
    p.push(body.len() as u8);
    p.extend_from_slice(body);
    p
}

#[tokio::test]
async fn late_ogg_listeners_get_the_headers_first() {
    let server = server().await;
    let mut src = connect(&server).await;
    let auth = base64_encode("source:hackme");
    src.write_all(format!("SOURCE /ogg HTTP/1.0\r\nAuthorization: Basic {auth}\r\nContent-Type: application/ogg\r\n\r\n").as_bytes())
        .await
        .unwrap();
    read_head(&mut src).await;
    src.write_all(&ogg_page(true, 0, b"OpusHead"))
        .await
        .unwrap();
    src.write_all(&ogg_page(false, 0, b"OpusTags"))
        .await
        .unwrap();
    for i in 0..30u8 {
        src.write_all(&ogg_page(false, 960 * (i as u64 + 1), &[i; 100]))
            .await
            .unwrap();
    }
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut l = connect(&server).await;
    l.write_all(b"GET /ogg HTTP/1.0\r\nIcy-MetaData: 1\r\n\r\n")
        .await
        .unwrap();
    let (head, rest) = read_head(&mut l).await;
    assert!(!head.contains("icy-metaint"), "no ICY metadata inside Ogg");
    let mut data = rest;
    data.extend(read_some(&mut l, 200).await);
    assert!(data.starts_with(b"OggS"));
    assert!(data.windows(8).any(|w| w == b"OpusHead"));
    assert!(data.windows(8).any(|w| w == b"OpusTags"));
    let first_audio = data
        .windows(4)
        .enumerate()
        .filter(|(_, w)| *w == b"OggS")
        .nth(2)
        .map(|(i, _)| i)
        .unwrap();
    assert_eq!(data[first_audio + 5], 0, "an audio page, not a BOS page");
}

#[tokio::test]
async fn status_json_and_killsource() {
    let server = server().await;
    let mut src = source(&server, "/live", "hackme").await;
    read_head(&mut src).await;
    let mut l = connect(&server).await;
    l.write_all(b"GET /live HTTP/1.0\r\n\r\n").await.unwrap();
    read_head(&mut l).await;
    let mut st = connect(&server).await;
    st.write_all(b"GET /status-json.xsl HTTP/1.0\r\n\r\n")
        .await
        .unwrap();
    let (head, body) = read_head(&mut st).await;
    assert!(head.contains("application/json"), "{head}");
    let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let s = &json["icestats"]["source"][0];
    assert_eq!(s["mount"], "/live");
    assert_eq!(s["listeners"], 1);
    assert_eq!(
        s["listenurl"],
        format!("http://127.0.0.1:{}/live", server.port())
    );

    let mut kill = connect(&server).await;
    let auth = base64_encode("admin:admin");
    kill.write_all(
        format!(
            "GET /admin/killsource?mount=/live HTTP/1.0\r\nAuthorization: Basic {auth}\r\n\r\n"
        )
        .as_bytes(),
    )
    .await
    .unwrap();
    let (_, body) = read_head(&mut kill).await;
    assert!(String::from_utf8_lossy(&body).contains("Source Removed"));
    let (head, _) = read_head(&mut src).await;
    assert!(head.starts_with("HTTP/1.0 200 OK"), "{head}");
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert!(server.stats().is_empty());
    let tail = read_some(&mut l, 1 << 20).await;
    assert!(tail.is_empty(), "the listener was hung up on");
}

#[tokio::test]
async fn a_public_url_replaces_host_and_port_in_listen_urls() {
    let server = Server::start(Config {
        enabled: true,
        bind: "127.0.0.1".into(),
        port: 0,
        source_password: "hackme".into(),
        public_url: "https://radio.example.com/".into(),
        ..Default::default()
    })
    .await
    .unwrap();
    assert_eq!(server.listen_url("/live"), "https://radio.example.com/live");
    let mut src = source(&server, "/live", "hackme").await;
    read_head(&mut src).await;
    let mut st = connect(&server).await;
    st.write_all(b"GET /status-json.xsl HTTP/1.0\r\n\r\n")
        .await
        .unwrap();
    let (_, body) = read_head(&mut st).await;
    let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(
        json["icestats"]["source"][0]["listenurl"],
        "https://radio.example.com/live"
    );
}
