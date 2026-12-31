//! Flat C-ABI surface over `rocksky-dj-dsp` for the browser. Everything is
//! numbers and pointers into linear memory, so the worklet needs no bindgen
//! glue: it allocates its block buffers with [`alloc_f32`], hands the strip
//! their addresses every quantum and reads the results back in place.
//!
//! Objects are opaque pointers from `*_new`, released with `*_free`. Band
//! order is [high, mid, low] as everywhere else in the console; effect kinds
//! follow [`FX_KINDS`] with -1 for bypass.

use rocksky_dj_dsp::mixer::{glide_coeff as glide, MasterBus, Strip};
use rocksky_dj_dsp::tempo;
use rocksky_dj_dsp::{Deck, FxKind, Loop, Pcm};
use std::sync::Arc;

pub const FX_KINDS: &[FxKind] = FxKind::ALL;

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
/// `strip` is live and `values` points to at least `len` initialized f32s.
#[no_mangle]
pub unsafe extern "C" fn strip_set_controls(strip: *mut Strip, values: *const f32, len: u32) {
    if let Some(fx) = (*strip).effect.as_mut() {
        fx.set_controls(std::slice::from_raw_parts(values, len.min(8) as usize));
    }
}

/// # Safety
/// Both pointers must refer to live, distinct objects created by this module.
#[no_mangle]
pub unsafe extern "C" fn strip_sync_effect(
    strip: *mut Strip,
    deck: *const Deck,
    bpm: f32,
    offset: f64,
) {
    (*strip).sync_effect(&*deck, bpm, offset);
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

/// A zeroed interleaved stereo track of `frames` at `sample_rate`; the host
/// fills it through [`pcm_samples`] and hands it to [`deck_load`], which
/// takes ownership. A track never loaded is released with [`pcm_free`].
#[no_mangle]
pub extern "C" fn pcm_new(frames: u32, sample_rate: u32) -> *mut Pcm {
    Box::into_raw(Box::new(Pcm {
        samples: vec![0f32; frames as usize * 2],
        sample_rate: sample_rate.max(1),
        replay_gain: None,
    }))
}

/// # Safety
/// `pcm` must be a live pointer from [`pcm_new`] not yet loaded.
#[no_mangle]
pub unsafe extern "C" fn pcm_samples(pcm: *mut Pcm) -> *mut f32 {
    (*pcm).samples.as_mut_ptr()
}

/// # Safety
/// `pcm` must come from [`pcm_new`], never loaded, and not be used afterwards.
#[no_mangle]
pub unsafe extern "C" fn pcm_free(pcm: *mut Pcm) {
    if !pcm.is_null() {
        drop(Box::from_raw(pcm));
    }
}

/// A zeroed byte buffer; release it with [`free_u8`].
#[no_mangle]
pub extern "C" fn alloc_u8(len: u32) -> *mut u8 {
    let mut buffer = vec![0u8; len as usize];
    let ptr = buffer.as_mut_ptr();
    std::mem::forget(buffer);
    ptr
}

/// # Safety
/// `ptr` and `len` must come from one [`alloc_u8`] call, freed once.
#[no_mangle]
pub unsafe extern "C" fn free_u8(ptr: *mut u8, len: u32) {
    drop(Vec::from_raw_parts(ptr, len as usize, len as usize));
}

/// How many waveform bins [`pcm_peaks`] writes: one per `tempo::PEAK_SAMPLES` frames.
///
/// # Safety
/// `pcm` must be a live pointer from [`pcm_new`].
#[no_mangle]
pub unsafe extern "C" fn pcm_peaks_len(pcm: *const Pcm) -> u32 {
    (*pcm).frames().div_ceil(tempo::PEAK_SAMPLES) as u32
}

/// Waveform peaks quantised to bytes, at most `len` of them into `out`.
///
/// # Safety
/// `pcm` must be live and `out` must hold `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn pcm_peaks(pcm: *const Pcm, out: *mut u8, len: u32) {
    let bins = tempo::peaks(&*pcm);
    let n = bins.len().min(len as usize);
    std::ptr::copy_nonoverlapping(bins.as_ptr(), out, n);
}

/// Tempo estimate: writes [bpm, beat offset in seconds] to `out` and returns
/// 1, or returns 0 when the track is too short to tell.
///
/// # Safety
/// `pcm` must be live and `out` must hold two f32s.
#[no_mangle]
pub unsafe extern "C" fn pcm_tempo(pcm: *const Pcm, out: *mut f32) -> u32 {
    match tempo::analyze_tempo(&*pcm) {
        Some(t) => {
            *out = t.bpm;
            *out.add(1) = t.offset;
            1
        }
        None => 0,
    }
}

/// The beat phase in seconds for a tempo the library already knows.
///
/// # Safety
/// `pcm` must be a live pointer from [`pcm_new`].
#[no_mangle]
pub unsafe extern "C" fn pcm_beat_offset(pcm: *const Pcm, bpm: f32) -> f32 {
    if bpm <= 0.0 {
        return 0.0;
    }
    tempo::beat_offset(&*pcm, bpm)
}

#[no_mangle]
pub extern "C" fn deck_new() -> *mut Deck {
    Box::into_raw(Box::new(Deck::new()))
}

/// # Safety
/// `deck` must come from [`deck_new`] and not be used afterwards.
#[no_mangle]
pub unsafe extern "C" fn deck_free(deck: *mut Deck) {
    if !deck.is_null() {
        drop(Box::from_raw(deck));
    }
}

/// Loads `pcm` (ownership passes to the deck) for playback at `output_rate`.
///
/// # Safety
/// `deck` must be live; `pcm` must be a live pointer from [`pcm_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_load(deck: *mut Deck, pcm: *mut Pcm, output_rate: u32) {
    (*deck).load(Arc::from(Box::from_raw(pcm)), output_rate.max(1));
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_unload(deck: *mut Deck) {
    (*deck).unload();
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_set_playing(deck: *mut Deck, on: u32) {
    (*deck).set_playing(on != 0);
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_playing(deck: *const Deck) -> u32 {
    (*deck).playing as u32
}

/// Position in track frames.
///
/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_pos(deck: *const Deck) -> f64 {
    (*deck).pos
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_frames(deck: *const Deck) -> f64 {
    (*deck).frames()
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_seek(deck: *mut Deck, frames: f64) {
    (*deck).seek_frames(frames);
}

/// Signed playback rate, 1 = normal.
///
/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_set_rate(deck: *mut Deck, rate: f64) {
    (*deck).rate = rate;
}

/// Jog override while `held`; released otherwise.
///
/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_set_scrub(deck: *mut Deck, held: u32, rate: f64) {
    (*deck).set_scrub((held != 0).then_some(rate));
}

/// A loop in track frames while `on`; cleared otherwise.
///
/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_set_loop(deck: *mut Deck, on: u32, start: f64, end: f64) {
    (*deck).looping = (on != 0).then_some(Loop { start, end });
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_set_keylock(deck: *mut Deck, on: u32) {
    (*deck).set_keylock(on != 0);
}

/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_ramp(
    deck: *mut Deck,
    from: f64,
    to: f64,
    frames: u32,
    then_pause: u32,
) {
    (*deck).ramp(from, to, frames, then_pause != 0);
}

/// Whether playback ran off the end since the last call.
///
/// # Safety
/// `deck` must be a live pointer from [`deck_new`].
#[no_mangle]
pub unsafe extern "C" fn deck_take_ended(deck: *mut Deck) -> u32 {
    (*deck).take_ended() as u32
}

/// Renders `frames` output frames into `left`/`right`.
///
/// # Safety
/// `deck` must be live and both buffers must hold `frames` f32s.
#[no_mangle]
pub unsafe extern "C" fn deck_render(
    deck: *mut Deck,
    left: *mut f32,
    right: *mut f32,
    frames: u32,
) {
    let deck = &mut *deck;
    let n = frames as usize;
    let left = std::slice::from_raw_parts_mut(left, n);
    let right = std::slice::from_raw_parts_mut(right, n);
    for i in 0..n {
        let frame = deck.render();
        left[i] = frame[0];
        right[i] = frame[1];
    }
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
        assert_eq!(fx_kind(FX_KINDS.len() as i32), None);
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
    fn a_deck_plays_a_loaded_track_loops_and_ends() {
        let frames = 1000u32;
        let pcm = pcm_new(frames, 48000);
        let deck = deck_new();
        let mut left = vec![0f32; 128];
        let mut right = vec![0f32; 128];
        unsafe {
            let samples = pcm_samples(pcm);
            for i in 0..frames as usize {
                *samples.add(i * 2) = i as f32 / frames as f32;
                *samples.add(i * 2 + 1) = -(i as f32) / frames as f32;
            }
            deck_load(deck, pcm, 48000);
            assert_eq!(deck_frames(deck), 1000.0);
            deck_set_loop(deck, 1, 100.0, 200.0);
            deck_seek(deck, 150.0);
            deck_set_playing(deck, 1);
            deck_render(deck, left.as_mut_ptr(), right.as_mut_ptr(), 75);
            assert!((deck_pos(deck) - 125.0).abs() < 1e-9);
            assert!(left[0] > 0.14 && right[0] < -0.14);
            deck_set_loop(deck, 0, 0.0, 0.0);
            deck_set_rate(deck, 8.0);
            for _ in 0..2 {
                deck_render(deck, left.as_mut_ptr(), right.as_mut_ptr(), 128);
            }
            assert_eq!(deck_playing(deck), 0);
            assert_eq!(deck_take_ended(deck), 1);
            assert_eq!(deck_take_ended(deck), 0);
            deck_set_scrub(deck, 1, -1.0);
            deck_render(deck, left.as_mut_ptr(), right.as_mut_ptr(), 100);
            assert!((deck_pos(deck) - 900.0).abs() < 1e-9);
            deck_set_scrub(deck, 0, 0.0);
            deck_set_keylock(deck, 1);
            deck_ramp(deck, -3.0, 0.0, 100, 1);
            deck_set_playing(deck, 1);
            deck_unload(deck);
            assert_eq!(deck_frames(deck), 0.0);
            deck_render(deck, left.as_mut_ptr(), right.as_mut_ptr(), 128);
            assert!(left.iter().all(|v| *v == 0.0));
            deck_free(deck);
            pcm_free(pcm_new(10, 44100));
        }
    }

    /// A 128 BPM click track whose first click lands at `first_beat` seconds.
    unsafe fn click_track(first_beat: f32) -> *mut Pcm {
        let rate = 22050u32;
        let seconds = 30.0f32;
        let frames = (seconds * rate as f32) as u32;
        let pcm = pcm_new(frames, rate);
        let samples = pcm_samples(pcm);
        let mut t = first_beat;
        while t < seconds {
            let start = (t * rate as f32) as usize;
            for i in 0..400 {
                if start + i < frames as usize {
                    let v = 0.9 * (-(i as f32) / 80.0).exp() * ((i as f32) * 0.5).sin();
                    *samples.add((start + i) * 2) = v;
                    *samples.add((start + i) * 2 + 1) = v;
                }
            }
            t += 60.0 / 128.0;
        }
        pcm
    }

    #[test]
    fn analysis_finds_the_tempo_grid_and_waveform_of_a_click_track() {
        let rate = 22050u32;
        let frames = (30.0 * rate as f32) as u32;
        unsafe {
            let pcm = click_track(0.0);
            let mut out = [0f32; 2];
            assert_eq!(pcm_tempo(pcm, out.as_mut_ptr()), 1);
            assert!((out[0] - 128.0).abs() < 0.1, "{}", out[0]);
            pcm_free(pcm);
            let pcm = click_track(0.2);
            assert!((pcm_beat_offset(pcm, 128.0) - 0.2).abs() < 0.03);
            let len = pcm_peaks_len(pcm);
            assert_eq!(len, frames.div_ceil(256));
            let bins = alloc_u8(len);
            pcm_peaks(pcm, bins, len);
            let loud = (0..len as usize).filter(|i| *bins.add(*i) > 100).count();
            assert!(loud > 50, "{loud}");
            free_u8(bins, len);
            pcm_free(pcm);
            let short = pcm_new(1000, rate);
            assert_eq!(pcm_tempo(short, out.as_mut_ptr()), 0);
            pcm_free(short);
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
