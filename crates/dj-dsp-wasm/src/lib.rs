//! Flat C-ABI surface over `rocksky-dj-dsp` for the browser. Everything is
//! numbers and pointers into linear memory, so the worklet needs no bindgen
//! glue: it allocates its block buffers with [`alloc_f32`], hands the strip
//! their addresses every quantum and reads the results back in place.
//!
//! Objects are opaque pointers from `*_new`, released with `*_free`. Band
//! order is [high, mid, low] as everywhere else in the console; effect kinds
//! follow [`FX_KINDS`] with -1 for bypass.

use rocksky_dj_dsp::mixer::{glide_coeff as glide, MasterBus, Strip};
use rocksky_dj_dsp::FxKind;

pub const FX_KINDS: [FxKind; 6] = [
    FxKind::Echo,
    FxKind::Reverb,
    FxKind::Flanger,
    FxKind::Phaser,
    FxKind::Filter,
    FxKind::Crush,
];

pub fn fx_kind(code: i32) -> Option<FxKind> {
    usize::try_from(code)
        .ok()
        .and_then(|i| FX_KINDS.get(i).copied())
}

/// A zeroed f32 buffer of `len` samples; release it with [`free_f32`].
#[no_mangle]
pub extern "C" fn alloc_f32(len: u32) -> *mut f32 {
    let mut buffer = vec![0f32; len as usize];
    let ptr = buffer.as_mut_ptr();
    std::mem::forget(buffer);
    ptr
}

/// # Safety
/// `ptr` and `len` must come from one [`alloc_f32`] call, freed once.
#[no_mangle]
pub unsafe extern "C" fn free_f32(ptr: *mut f32, len: u32) {
    drop(Vec::from_raw_parts(ptr, len as usize, len as usize));
}

#[no_mangle]
pub extern "C" fn glide_coeff(frames: u32, rate: f32) -> f32 {
    glide(frames as usize, rate)
}

#[no_mangle]
pub extern "C" fn strip_new(rate: f32) -> *mut Strip {
    Box::into_raw(Box::new(Strip::new(rate)))
}

/// # Safety
/// `strip` must come from [`strip_new`] and not be used afterwards.
#[no_mangle]
pub unsafe extern "C" fn strip_free(strip: *mut Strip) {
    if !strip.is_null() {
        drop(Box::from_raw(strip));
    }
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_eq(strip: *mut Strip, band: u32, value: f32) {
    if (band as usize) < 3 {
        let strip = &mut *strip;
        strip.eq.knobs[band as usize] = value.clamp(-1.0, 1.0);
        strip.eq.apply();
    }
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_kill(strip: *mut Strip, band: u32, on: u32) {
    if (band as usize) < 3 {
        let strip = &mut *strip;
        strip.eq.kills[band as usize] = on != 0;
        strip.eq.apply();
    }
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_filter(strip: *mut Strip, value: f32) {
    (*strip).filter.set(value);
}

/// Linear trim gain, see `rocksky_dj_dsp::mixer::trim_gain`.
///
/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_trim(strip: *mut Strip, gain: f32) {
    (*strip).trim.target = gain.max(0.0);
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_replay(strip: *mut Strip, factor: f32) {
    (*strip).replay = factor.max(0.0);
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_fader(strip: *mut Strip, value: f32) {
    (*strip).fader.target = value.clamp(0.0, 1.0);
}

/// This side's crossfader gain, see `rocksky_dj_dsp::mixer::crossfader_gains`.
///
/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_cross(strip: *mut Strip, gain: f32) {
    (*strip).cross.target = gain.clamp(0.0, 1.0);
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_cue_send(strip: *mut Strip, on: u32) {
    (*strip).cue_send.target = if on != 0 { 1.0 } else { 0.0 };
}

/// `kind` indexes [`FX_KINDS`]; anything else bypasses.
///
/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_set_effect(strip: *mut Strip, kind: i32, amount: f32, param: f32) {
    (*strip).set_effect(fx_kind(kind), amount, param);
}

/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_settle(strip: *mut Strip, coeff: f32) {
    (*strip).settle(coeff);
}

/// `frames` samples of `left`/`right` in place; the pre-fader cue goes to
/// `cue_left`/`cue_right` when those are not null.
///
/// # Safety
/// `strip` must be live and every non-null buffer must hold `frames` f32s.
#[no_mangle]
pub unsafe extern "C" fn strip_process(
    strip: *mut Strip,
    left: *mut f32,
    right: *mut f32,
    cue_left: *mut f32,
    cue_right: *mut f32,
    frames: u32,
) {
    let strip = &mut *strip;
    let n = frames as usize;
    let left = std::slice::from_raw_parts_mut(left, n);
    let right = std::slice::from_raw_parts_mut(right, n);
    let cue = !cue_left.is_null() && !cue_right.is_null();
    for i in 0..n {
        let mut frame = [left[i], right[i]];
        let send = strip.process(&mut frame);
        left[i] = frame[0];
        right[i] = frame[1];
        if cue {
            *cue_left.add(i) = send[0];
            *cue_right.add(i) = send[1];
        }
    }
}

/// Post-fader peak of channel `ch` since the last settle.
///
/// # Safety
/// `strip` must be a live pointer from [`strip_new`].
#[no_mangle]
pub unsafe extern "C" fn strip_peak(strip: *const Strip, ch: u32) -> f32 {
    (*strip).peak[(ch as usize).min(1)]
}

#[no_mangle]
pub extern "C" fn master_new(rate: f32) -> *mut MasterBus {
    Box::into_raw(Box::new(MasterBus::new(rate)))
}

/// # Safety
/// `master` must come from [`master_new`] and not be used afterwards.
#[no_mangle]
pub unsafe extern "C" fn master_free(master: *mut MasterBus) {
    if !master.is_null() {
        drop(Box::from_raw(master));
    }
}

/// # Safety
/// `master` must be a live pointer from [`master_new`].
#[no_mangle]
pub unsafe extern "C" fn master_set_gain(master: *mut MasterBus, value: f32) {
    (*master).gain.target = value.clamp(0.0, 1.0);
}

/// # Safety
/// `master` must be a live pointer from [`master_new`].
#[no_mangle]
pub unsafe extern "C" fn master_settle(master: *mut MasterBus, coeff: f32) {
    (*master).settle(coeff);
}

/// # Safety
/// `master` must be live and both buffers must hold `frames` f32s.
#[no_mangle]
pub unsafe extern "C" fn master_process(
    master: *mut MasterBus,
    left: *mut f32,
    right: *mut f32,
    frames: u32,
) {
    let master = &mut *master;
    let n = frames as usize;
    let left = std::slice::from_raw_parts_mut(left, n);
    let right = std::slice::from_raw_parts_mut(right, n);
    for i in 0..n {
        let mut mix = [left[i], right[i]];
        master.process(&mut mix);
        left[i] = mix[0];
        right[i] = mix[1];
    }
}

/// # Safety
/// `master` must be a live pointer from [`master_new`].
#[no_mangle]
pub unsafe extern "C" fn master_peak(master: *const MasterBus) -> f32 {
    (*master).peak
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    fn sine(freq: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .map(|n| (2.0 * PI * freq * n as f32 / 48000.0).sin() * 0.5)
            .collect()
    }

    fn peak_after_settling(strip: *mut Strip, freq: f32) -> f32 {
        let frames = 48000;
        let mut left = sine(freq, frames);
        let mut right = left.clone();
        unsafe {
            for block in 0..frames / 128 {
                strip_settle(strip, 1.0);
                let at = block * 128;
                strip_process(
                    strip,
                    left.as_mut_ptr().add(at),
                    right.as_mut_ptr().add(at),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    128,
                );
            }
        }
        left[frames / 2..].iter().fold(0f32, |m, v| m.max(v.abs()))
    }

    #[test]
    fn a_killed_band_vanishes_and_the_rest_passes() {
        let strip = strip_new(48000.0);
        unsafe {
            strip_set_cross(strip, 1.0);
            strip_set_kill(strip, 2, 1);
        }
        assert!(peak_after_settling(strip, 60.0) < 0.005);
        assert!((peak_after_settling(strip, 8000.0) - 0.5).abs() < 0.03);
        unsafe { strip_free(strip) };
    }

    #[test]
    fn the_filter_closes_on_a_high_tone() {
        let strip = strip_new(48000.0);
        unsafe {
            strip_set_cross(strip, 1.0);
            strip_set_filter(strip, -0.8);
        }
        assert!(peak_after_settling(strip, 8000.0) < 0.02);
        unsafe { strip_free(strip) };
    }

    #[test]
    fn the_cue_send_is_pre_fader() {
        let strip = strip_new(48000.0);
        let mut left = vec![0.5f32; 128];
        let mut right = vec![0.5f32; 128];
        let mut cue_l = vec![0f32; 128];
        let mut cue_r = vec![0f32; 128];
        unsafe {
            strip_set_cross(strip, 1.0);
            strip_set_fader(strip, 0.0);
            strip_set_cue_send(strip, 1);
            for _ in 0..200 {
                strip_settle(strip, 1.0);
            }
            strip_process(
                strip,
                left.as_mut_ptr(),
                right.as_mut_ptr(),
                cue_l.as_mut_ptr(),
                cue_r.as_mut_ptr(),
                128,
            );
            strip_free(strip);
        }
        assert!(left.iter().all(|v| *v == 0.0));
        assert!(cue_l[127].abs() > 0.1 && cue_r[127].abs() > 0.1);
    }

    #[test]
    fn effect_codes_and_buffers_round_trip() {
        assert_eq!(fx_kind(0), Some(FxKind::Echo));
        assert_eq!(fx_kind(5), Some(FxKind::Crush));
        assert_eq!(fx_kind(6), None);
        assert_eq!(fx_kind(-1), None);
        let strip = strip_new(48000.0);
        unsafe {
            strip_set_effect(strip, 1, 0.5, 0.5);
            assert_eq!(
                (*strip).effect.as_ref().map(|e| e.kind),
                Some(FxKind::Reverb)
            );
            strip_set_effect(strip, -1, 0.5, 0.5);
            assert!((*strip).effect.is_none());
            strip_free(strip);
        }
        let ptr = alloc_f32(256);
        unsafe {
            *ptr.add(255) = 1.0;
            assert_eq!(*ptr.add(255), 1.0);
            free_f32(ptr, 256);
        }
    }

    #[test]
    fn master_limits_and_reports_the_peak() {
        let master = master_new(48000.0);
        let mut left = vec![2.0f32; 128];
        let mut right = vec![2.0f32; 128];
        unsafe {
            master_settle(master, 1.0);
            master_process(master, left.as_mut_ptr(), right.as_mut_ptr(), 128);
            assert!(left.iter().all(|v| *v <= 0.9501));
            assert!((master_peak(master) - 0.95).abs() < 1e-4);
            master_set_gain(master, 0.0);
            master_settle(master, 1.0);
            master_process(master, left.as_mut_ptr(), right.as_mut_ptr(), 128);
            assert!(left.iter().all(|v| *v == 0.0));
            master_free(master);
        }
        assert!((glide_coeff(128, 48000.0) - glide(128, 48000.0)).abs() < 1e-9);
    }
}
