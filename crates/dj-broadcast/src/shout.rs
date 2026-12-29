//! The source side of the Icecast and Shoutcast protocols over a TCP socket:
//! the login handshake, the stream itself and the out-of-band now-playing
//! update each server takes through its admin interface.

use std::fmt;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use base64::Engine as _;

use crate::profile::{Format, Profile, ServerType};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const WRITE_TIMEOUT: Duration = Duration::from_secs(10);
const RESPONSE_TIMEOUT: Duration = Duration::from_secs(10);
const USER_AGENT: &str = concat!("rocksky-dj/", env!("CARGO_PKG_VERSION"));

#[derive(Debug)]
pub enum Error {
    /// The server could not be reached.
    Connect(String),
    /// Login or password refused.
    Login,
    /// The server answered the handshake with something other than a welcome.
    Refused(String),
    /// The profile cannot be streamed as it is.
    Unsupported(String),
    Io(io::Error),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Connect(e) => write!(f, "cannot connect: {e}"),
            Error::Login => f.write_str("login or password refused"),
            Error::Refused(e) => write!(f, "server refused the stream: {e}"),
            Error::Unsupported(e) => f.write_str(e),
            Error::Io(e) => write!(f, "socket error: {e}"),
        }
    }
}

impl std::error::Error for Error {}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Io(e)
    }
}

/// An open source connection: everything written to it is the stream.
#[derive(Debug)]
pub struct Connection {
    stream: TcpStream,
}

impl Connection {
    /// Logs in and leaves the socket ready for stream bytes.
    pub fn open(profile: &Profile, sample_rate: u32) -> Result<Connection, Error> {
        profile.validate().map_err(Error::Unsupported)?;
        let host = profile.host_name();
        let port = match profile.server_type {
            // Shoutcast v1 takes sources one port above the listeners.
            ServerType::Shoutcast => profile.port.wrapping_add(1),
            _ => profile.port,
        };
        let stream = connect(&host, port)?;
        stream.set_write_timeout(Some(WRITE_TIMEOUT))?;
        stream.set_read_timeout(Some(RESPONSE_TIMEOUT))?;
        stream.set_nodelay(true)?;
        let mut conn = Connection { stream };
        match profile.server_type {
            ServerType::Icecast2 => conn.login_icecast2(profile, sample_rate)?,
            ServerType::Shoutcast => conn.login_shoutcast(profile)?,
            ServerType::Icecast1 => conn.login_icecast1(profile)?,
        }
        conn.stream.set_read_timeout(None)?;
        Ok(conn)
    }

    fn login_icecast2(&mut self, profile: &Profile, sample_rate: u32) -> Result<(), Error> {
        let bitrate = profile.effective_bitrate();
        let mut req = format!(
            "SOURCE {} HTTP/1.0\r\n\
             Host: {}\r\n\
             Authorization: Basic {}\r\n\
             User-Agent: {}\r\n\
             Content-Type: {}\r\n\
             ice-public: {}\r\n\
             ice-audio-info: ice-samplerate={};ice-bitrate={};ice-channels={}\r\n",
            profile.mount_path(),
            profile.host_name(),
            basic_auth(&profile.login, &profile.password),
            USER_AGENT,
            profile.format.content_type(),
            u8::from(profile.stream_public),
            sample_rate,
            bitrate,
            profile.channel_count(),
        );
        for (key, value) in [
            ("ice-name", &profile.stream_name),
            ("ice-description", &profile.stream_description),
            ("ice-genre", &profile.stream_genre),
            ("ice-url", &profile.stream_website),
        ] {
            if !value.trim().is_empty() {
                req.push_str(&format!("{key}: {}\r\n", header_safe(value)));
            }
        }
        req.push_str("\r\n");
        self.stream.write_all(req.as_bytes())?;
        let (status, reason) = read_http_status(&mut self.stream)?;
        match status {
            200 => Ok(()),
            401 => Err(Error::Login),
            _ => Err(Error::Refused(format!("{status} {reason}"))),
        }
    }

    fn login_shoutcast(&mut self, profile: &Profile) -> Result<(), Error> {
        self.stream
            .write_all(format!("{}\r\n", profile.password).as_bytes())?;
        let mut reader = BufReader::new(&self.stream);
        let mut line = String::new();
        reader.read_line(&mut line)?;
        let line = line.trim();
        if !line.starts_with("OK") {
            return Err(if line.to_ascii_lowercase().contains("password") {
                Error::Login
            } else {
                Error::Refused(line.to_string())
            });
        }
        let headers = format!(
            "icy-name:{}\r\n\
             icy-genre:{}\r\n\
             icy-url:{}\r\n\
             icy-pub:{}\r\n\
             icy-br:{}\r\n\
             content-type:{}\r\n\
             icy-irc:\r\nicy-icq:\r\nicy-aim:\r\n\r\n",
            header_safe(&profile.stream_name),
            header_safe(&profile.stream_genre),
            header_safe(&profile.stream_website),
            u8::from(profile.stream_public),
            profile.effective_bitrate(),
            profile.format.content_type(),
        );
        self.stream.write_all(headers.as_bytes())?;
        Ok(())
    }

    fn login_icecast1(&mut self, profile: &Profile) -> Result<(), Error> {
        let req = format!(
            "SOURCE {} {}\r\n\
             x-audiocast-name: {}\r\n\
             x-audiocast-genre: {}\r\n\
             x-audiocast-url: {}\r\n\
             x-audiocast-public: {}\r\n\
             x-audiocast-bitrate: {}\r\n\
             x-audiocast-description: {}\r\n\r\n",
            profile.password,
            profile.mount_path(),
            header_safe(&profile.stream_name),
            header_safe(&profile.stream_genre),
            header_safe(&profile.stream_website),
            u8::from(profile.stream_public),
            profile.effective_bitrate(),
            header_safe(&profile.stream_description),
        );
        self.stream.write_all(req.as_bytes())?;
        let mut reader = BufReader::new(&self.stream);
        let mut line = String::new();
        reader.read_line(&mut line)?;
        let line = line.trim();
        if line.starts_with("OK") {
            Ok(())
        } else if line.to_ascii_lowercase().contains("bad password") {
            Err(Error::Login)
        } else {
            Err(Error::Refused(line.to_string()))
        }
    }

    /// Stream bytes. Blocks up to the write timeout when the network stalls.
    pub fn send(&mut self, bytes: &[u8]) -> Result<(), Error> {
        self.stream.write_all(bytes)?;
        Ok(())
    }

    pub fn close(self) {
        let _ = self.stream.shutdown(std::net::Shutdown::Both);
    }
}

/// Tells the server what is playing, through its admin interface on a
/// connection of its own, the way listeners' players expect it.
pub fn update_metadata(
    profile: &Profile,
    song: &str,
    artist_title: Option<(&str, &str)>,
) -> Result<(), Error> {
    let host = profile.host_name();
    let mut stream = connect(&host, profile.port)?;
    stream.set_write_timeout(Some(WRITE_TIMEOUT))?;
    stream.set_read_timeout(Some(RESPONSE_TIMEOUT))?;
    let req = match profile.server_type {
        ServerType::Shoutcast => format!(
            "GET /admin.cgi?mode=updinfo&pass={}&song={} HTTP/1.0\r\n\
             Host: {}\r\n\
             User-Agent: (Mozilla Compatible)\r\n\r\n",
            url_encode(&profile.password),
            url_encode(song),
            host,
        ),
        _ => {
            let mut query = format!(
                "mode=updinfo&mount={}&charset=UTF-8&song={}",
                url_encode(&profile.mount_path()),
                url_encode(song)
            );
            if let Some((artist, title)) = artist_title {
                query.push_str(&format!(
                    "&artist={}&title={}",
                    url_encode(artist),
                    url_encode(title)
                ));
            }
            format!(
                "GET /admin/metadata?{query} HTTP/1.0\r\n\
                 Host: {}\r\n\
                 Authorization: Basic {}\r\n\
                 User-Agent: {}\r\n\r\n",
                host,
                basic_auth(&profile.login, &profile.password),
                USER_AGENT,
            )
        }
    };
    stream.write_all(req.as_bytes())?;
    let (status, reason) = read_http_status(&mut stream)?;
    match status {
        200 => Ok(()),
        401 => Err(Error::Login),
        _ => Err(Error::Refused(format!("{status} {reason}"))),
    }
}

/// Whether a format's now-playing update should also carry artist and
/// title fields, which Icecast shows separately for non-MP3 mounts.
pub fn wants_artist_title(profile: &Profile) -> bool {
    profile.server_type == ServerType::Icecast2 && profile.format != Format::Mp3
}

fn connect(host: &str, port: u16) -> Result<TcpStream, Error> {
    let addrs = (host, port)
        .to_socket_addrs()
        .map_err(|e| Error::Connect(format!("{host}: {e}")))?;
    let mut last = None;
    for addr in addrs {
        match TcpStream::connect_timeout(&addr, CONNECT_TIMEOUT) {
            Ok(s) => return Ok(s),
            Err(e) => last = Some(e),
        }
    }
    Err(Error::Connect(match last {
        Some(e) => format!("{host}:{port}: {e}"),
        None => format!("{host}: no address"),
    }))
}

/// Reads an HTTP status line and skips the headers.
fn read_http_status(stream: &mut TcpStream) -> Result<(u16, String), Error> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut parts = line.trim().splitn(3, ' ');
    let proto = parts.next().unwrap_or("");
    if !proto.starts_with("HTTP/") && !proto.starts_with("ICY") {
        return Err(Error::Refused(line.trim().to_string()));
    }
    let status: u16 = parts
        .next()
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| Error::Refused(line.trim().to_string()))?;
    let reason = parts.next().unwrap_or("").to_string();
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header)? == 0 || header.trim().is_empty() {
            break;
        }
    }
    if status != 200 {
        // Icecast puts the real reason in the body of its error pages.
        let mut body = String::new();
        let _ = reader.take(4096).read_to_string(&mut body);
        if let Some(text) = body_message(&body) {
            return Ok((status, text));
        }
    }
    Ok((status, reason))
}

fn body_message(body: &str) -> Option<String> {
    let text: String = strip_tags(body);
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty()).then_some(text)
}

fn strip_tags(html: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    out
}

fn basic_auth(login: &str, password: &str) -> String {
    base64::engine::general_purpose::STANDARD.encode(format!("{login}:{password}"))
}

fn header_safe(value: &str) -> String {
    value
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .trim()
        .to_string()
}

pub fn url_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::mpsc;

    /// A fake server that records one request and answers with `reply`.
    fn server(reply: &'static str) -> (u16, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            sock.set_read_timeout(Some(Duration::from_millis(500)))
                .unwrap();
            let mut buf = vec![0u8; 8192];
            let mut got = Vec::new();
            loop {
                match sock.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        got.extend_from_slice(&buf[..n]);
                        if got.windows(4).any(|w| w == b"\r\n\r\n") {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
            sock.write_all(reply.as_bytes()).unwrap();
            let _ = tx.send(String::from_utf8_lossy(&got).into_owned());
        });
        (port, rx)
    }

    fn icecast(port: u16) -> Profile {
        Profile {
            host: "127.0.0.1".into(),
            port,
            mount: "live".into(),
            login: "source".into(),
            password: "hackme".into(),
            stream_name: "Test".into(),
            ..Default::default()
        }
    }

    #[test]
    fn icecast2_login_sends_source_with_basic_auth_and_ice_headers() {
        let (port, rx) = server("HTTP/1.0 200 OK\r\n\r\n");
        let conn = Connection::open(&icecast(port), 44100).unwrap();
        let req = rx.recv().unwrap();
        assert!(req.starts_with("SOURCE /live HTTP/1.0\r\n"), "{req}");
        assert!(req.contains("Authorization: Basic c291cmNlOmhhY2ttZQ==\r\n"));
        assert!(req.contains("Content-Type: audio/mpeg\r\n"));
        assert!(req.contains("ice-name: Test\r\n"));
        assert!(
            req.contains("ice-audio-info: ice-samplerate=44100;ice-bitrate=128;ice-channels=2\r\n")
        );
        conn.close();
    }

    #[test]
    fn icecast2_reports_login_and_refusals() {
        let (port, _rx) = server("HTTP/1.0 401 Unauthorized\r\n\r\n");
        assert!(matches!(
            Connection::open(&icecast(port), 44100),
            Err(Error::Login)
        ));
        let (port, _rx) = server(
            "HTTP/1.0 403 Forbidden\r\nContent-Type: text/html\r\n\r\n<html><body><b>Mountpoint in use</b></body></html>",
        );
        match Connection::open(&icecast(port), 44100) {
            Err(Error::Refused(msg)) => assert_eq!(msg, "403 Mountpoint in use"),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn shoutcast_login_is_password_then_icy_headers_on_the_next_port() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(sock.try_clone().unwrap());
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            sock.write_all(b"OK2\r\nicy-caps:11\r\n\r\n").unwrap();
            let mut headers = String::new();
            loop {
                let mut l = String::new();
                reader.read_line(&mut l).unwrap();
                headers.push_str(&l);
                if l == "\r\n" {
                    break;
                }
            }
            tx.send((line, headers)).unwrap();
        });
        let profile = Profile {
            server_type: ServerType::Shoutcast,
            port: port - 1,
            ..icecast(0)
        };
        let conn = Connection::open(&profile, 44100).unwrap();
        let (password, headers) = rx.recv().unwrap();
        assert_eq!(password, "hackme\r\n");
        assert!(headers.contains("icy-name:Test\r\n"));
        assert!(headers.contains("icy-br:128\r\n"));
        conn.close();
    }

    #[test]
    fn metadata_update_hits_the_admin_interface() {
        let (port, rx) = server("HTTP/1.0 200 OK\r\n\r\n<iceresponse><message>Metadata update successful</message></iceresponse>");
        update_metadata(
            &icecast(port),
            "Me & You - Song #1",
            Some(("Me & You", "Song #1")),
        )
        .unwrap();
        let req = rx.recv().unwrap();
        assert!(
            req.starts_with("GET /admin/metadata?mode=updinfo&mount=%2Flive&charset=UTF-8&song=Me+%26+You+-+Song+%231&artist=Me+%26+You&title=Song+%231 HTTP/1.0\r\n"),
            "{req}"
        );
        assert!(req.contains("Authorization: Basic "));
        let (port, rx) = server("HTTP/1.0 200 OK\r\n\r\n");
        let profile = Profile {
            server_type: ServerType::Shoutcast,
            ..icecast(port)
        };
        update_metadata(&profile, "x y", None).unwrap();
        let req = rx.recv().unwrap();
        assert!(
            req.starts_with("GET /admin.cgi?mode=updinfo&pass=hackme&song=x+y HTTP/1.0\r\n"),
            "{req}"
        );
    }

    #[test]
    fn unreachable_hosts_fail_fast_with_the_address() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        match Connection::open(&icecast(port), 44100) {
            Err(Error::Connect(msg)) => assert!(msg.contains(&port.to_string())),
            other => panic!("{other:?}"),
        }
    }
}
