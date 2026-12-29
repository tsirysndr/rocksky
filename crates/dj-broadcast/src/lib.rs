//! Live broadcasting of a DJ mix to Icecast and Shoutcast servers.
//!
//! A [`Manager`] owns the source connections a DJ has set up ([`Profile`]s),
//! fans the master mix out to every enabled one and keeps their status.
//! Each connection runs on its own thread: it encodes the audio it receives
//! (MP3 through LAME, Ogg Vorbis in pure Rust, Opus behind the `opus`
//! feature), speaks the Icecast or Shoutcast source protocol over a plain
//! TCP socket and reconnects after a drop according to the profile's
//! reconnect settings. Audio is dropped, not buffered, while a connection is
//! down, so the stream resumes live. Now-playing metadata goes out of band
//! through the server's admin interface.

pub mod connection;
pub mod encoder;
pub mod manager;
pub mod profile;
pub mod shout;

pub use manager::{Manager, OnAir, Overview};
pub use profile::{Channels, Format, Profile, ServerType, Status};
