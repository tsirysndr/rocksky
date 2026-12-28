//! The DJ console's signal processing with no I/O attached: decoded PCM in,
//! stereo frames out. playerd drives it from a cpal callback and the
//! browser console from an AudioWorklet through wasm, so one set of
//! numbers defines how the console sounds everywhere.
//!
//! Block structure: hosts call `settle` once per block with the glide
//! coefficient from [`mixer::glide_coeff`], then `process` once per frame.
//! Nothing here allocates on the frame path.

pub mod deck;
pub mod eq;
pub mod fx;
pub mod mixer;
pub mod pcm;
pub mod tempo;

pub use deck::{Deck, Loop};
pub use eq::{ChannelEq, Smooth, SweepFilter};
pub use fx::{Effect, FxKind};
pub use mixer::{MasterBus, Strip, PITCH_RANGE};
pub use pcm::{Pcm, ReplayGainTag};
pub use tempo::Tempo;
