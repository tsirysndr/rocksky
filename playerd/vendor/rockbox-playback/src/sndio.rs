//! Playback through sndio, OpenBSD's native audio API: the few libsndio
//! calls a sink needs, bound by hand, behind a blocking writer that the
//! device clock paces.

use std::ffi::{c_char, c_int, c_uint, c_void, CString};
use std::io::{self, Write};

#[repr(C)]
struct SioPar {
    bits: c_uint,
    bps: c_uint,
    sig: c_uint,
    le: c_uint,
    msb: c_uint,
    rchan: c_uint,
    pchan: c_uint,
    rate: c_uint,
    bufsz: c_uint,
    xrun: c_uint,
    round: c_uint,
    appbufsz: c_uint,
    pad: [c_int; 3],
    magic: c_uint,
}

#[repr(C)]
struct SioHdl {
    _private: [u8; 0],
}

const SIO_PLAY: c_uint = 1;

#[link(name = "sndio")]
extern "C" {
    fn sio_open(name: *const c_char, mode: c_uint, nbio: c_int) -> *mut SioHdl;
    fn sio_close(hdl: *mut SioHdl);
    fn sio_initpar(par: *mut SioPar);
    fn sio_setpar(hdl: *mut SioHdl, par: *mut SioPar) -> c_int;
    fn sio_getpar(hdl: *mut SioHdl, par: *mut SioPar) -> c_int;
    fn sio_start(hdl: *mut SioHdl) -> c_int;
    fn sio_stop(hdl: *mut SioHdl) -> c_int;
    fn sio_write(hdl: *mut SioHdl, addr: *const c_void, nbytes: usize) -> usize;
    fn sio_eof(hdl: *mut SioHdl) -> c_int;
}

/// What sndio calls the default device (`AUDIODEVICE`, else `snd/0`).
pub const DEFAULT_DEVICE: &str = "default";

/// An open playback stream taking interleaved signed 16-bit little-endian
/// frames. Writes block until the device has room, so a writer loop needs
/// no pacing of its own.
pub struct Sndio {
    hdl: *mut SioHdl,
    name: String,
    rate: u32,
    channels: u32,
}

// The handle is only ever used from the thread that owns the writer.
unsafe impl Send for Sndio {}

impl Sndio {
    pub fn open(device: Option<&str>, rate: u32, channels: u32) -> io::Result<Sndio> {
        let name = device.unwrap_or(DEFAULT_DEVICE).to_string();
        let cname = CString::new(name.as_str())
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "sndio: device name"))?;
        let hdl = unsafe { sio_open(cname.as_ptr(), SIO_PLAY, 0) };
        if hdl.is_null() {
            return Err(io::Error::new(
                io::ErrorKind::NotFound,
                format!("sndio: cannot open {name}"),
            ));
        }
        let mut par: SioPar = unsafe { std::mem::zeroed() };
        unsafe { sio_initpar(&mut par) };
        par.bits = 16;
        par.bps = 2;
        par.sig = 1;
        par.le = 1;
        par.msb = 0;
        par.pchan = channels;
        par.rate = rate;
        // A tenth of a second end to end: deep enough for a non-realtime
        // writer thread, shallow enough for transport to feel immediate.
        par.appbufsz = rate / 10;
        let negotiated =
            unsafe { sio_setpar(hdl, &mut par) != 0 && sio_getpar(hdl, &mut par) != 0 };
        if !negotiated {
            unsafe { sio_close(hdl) };
            return Err(io::Error::other(format!(
                "sndio: {name} rejected the stream parameters"
            )));
        }
        if par.bits != 16
            || par.bps != 2
            || par.sig != 1
            || par.le != 1
            || par.pchan != channels
            || par.rate != rate
        {
            unsafe { sio_close(hdl) };
            return Err(io::Error::other(format!(
                "sndio: {name} offers {} bits, {} channels at {} Hz instead of s16le {channels} channels at {rate} Hz",
                par.bits, par.pchan, par.rate
            )));
        }
        if unsafe { sio_start(hdl) } == 0 {
            unsafe { sio_close(hdl) };
            return Err(io::Error::other(format!("sndio: cannot start {name}")));
        }
        Ok(Sndio {
            hdl,
            name,
            rate,
            channels,
        })
    }

    pub fn rate(&self) -> u32 {
        self.rate
    }

    pub fn channels(&self) -> u32 {
        self.channels
    }

    /// Writes whole frames, blocking until the device took them all.
    pub fn write_frames(&mut self, bytes: &[u8]) -> io::Result<()> {
        let mut done = 0;
        while done < bytes.len() {
            let n = unsafe {
                sio_write(
                    self.hdl,
                    bytes[done..].as_ptr() as *const c_void,
                    bytes.len() - done,
                )
            };
            if n == 0 {
                let gone = unsafe { sio_eof(self.hdl) } != 0;
                return Err(io::Error::new(
                    if gone {
                        io::ErrorKind::BrokenPipe
                    } else {
                        io::ErrorKind::Other
                    },
                    format!("sndio: {} stopped taking audio", self.name),
                ));
            }
            done += n;
        }
        Ok(())
    }
}

impl Write for Sndio {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.write_frames(buf)?;
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl Drop for Sndio {
    fn drop(&mut self) {
        unsafe {
            sio_stop(self.hdl);
            sio_close(self.hdl);
        }
    }
}
