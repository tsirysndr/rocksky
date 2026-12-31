use super::{Effect, FxKind};
use std::f32::consts::TAU;

const RATE: f32 = 48000.0;

fn tone(fx: &mut Effect, freq: f32) -> Vec<f32> {
    fx.settle(1.0);
    (0..24000)
        .map(|i| {
            let mut frame = [(TAU * freq * i as f32 / RATE).sin() * 0.25, 0.];
            fx.process(&mut frame);
            frame[0]
        })
        .skip(12000)
        .collect()
}

fn rms(samples: &[f32]) -> f32 {
    (samples.iter().map(|x| x * x).sum::<f32>() / samples.len() as f32).sqrt()
}

#[test]
fn catalog_round_trips_and_extreme_controls_stay_finite() {
    assert_eq!(FxKind::ALL.len(), 27);
    for &kind in FxKind::ALL {
        assert_eq!(FxKind::parse(kind.name()), Some(kind));
        for rate in [44100., 48000., 96000.] {
            let mut fx = Effect::new(kind, rate);
            for v in [0., 1., 0.5, 0.01, 0.99] {
                fx.set(1., v);
                fx.set_controls(&[v * 10000. - 5000.; 8]);
                for n in 0..8192 {
                    if n % 128 == 0 {
                        fx.settle(0.35);
                    }
                    let mut frame = [(n as f32 * 0.1).sin(), (n as f32 * 0.05).cos()];
                    fx.process(&mut frame);
                    assert!(
                        frame.iter().all(|x| x.is_finite() && x.abs() < 64.),
                        "{kind:?} {rate} {v} {frame:?}"
                    );
                }
            }
        }
    }
}

#[test]
fn ladder_is_neutral_at_center_and_cuts_opposite_bands() {
    let mut fx = Effect::new(FxKind::Moog, RATE);
    fx.set(1., 0.5);
    fx.settle(1.);
    let mut frame = [0.5, -0.25];
    fx.process(&mut frame);
    assert_eq!(frame, [0.5, -0.25]);
    fx.set(0.1, 0.25);
    assert!(rms(&tone(&mut fx, 8000.)) < 0.01);
    assert!(rms(&tone(&mut fx, 80.)) > 0.1);
    fx.set(0.1, 0.85);
    assert!(rms(&tone(&mut fx, 80.)) < 0.01);
    assert!(rms(&tone(&mut fx, 8000.)) > 0.1);
}

#[test]
fn pitch_shift_moves_the_fundamental_without_changing_frame_count() {
    for (p, expected) in [(0., 220.), (0.5, 440.), (1., 880.)] {
        let mut fx = Effect::new(FxKind::PitchShift, RATE);
        fx.set(1., p);
        let out = tone(&mut fx, 440.);
        let hz = out.windows(2).filter(|w| w[0] < 0. && w[1] >= 0.).count() as f32 * 4.;
        assert!((hz - expected).abs() <= 4., "{hz}");
    }
}

#[test]
fn glitch_replays_one_eighth_beat_and_holds_the_previous_slice() {
    let mut fx = Effect::new(FxKind::Glitch, RATE);
    fx.transport(true, Some((0., 120.)));
    fx.set(1., 0.);
    fx.settle(1.);
    for n in 0..18000 {
        if n == 4500 {
            fx.set(1., 1.);
            fx.settle(1.);
        }
        let mut frame = if n == 100 { [1., -1.] } else { [0.; 2] };
        fx.process(&mut frame);
        if n % 3000 == 100 {
            assert_eq!(frame, [1., -1.]);
        }
    }
}

#[test]
fn timing_uses_the_playhead_and_generators_stop_on_pause() {
    let mut fx = Effect::new(FxKind::AutoPan, RATE);
    fx.set(1., 3. / 7.);
    for (beat, expected) in [(0.25, [0., 1.]), (0.75, [1., 0.])] {
        fx.transport(true, Some((beat, 120.)));
        fx.settle(1.);
        let mut frame = [1.; 2];
        fx.process(&mut frame);
        assert_eq!(frame, expected);
    }
    for kind in [FxKind::WhiteNoise, FxKind::Metronome, FxKind::KeyComparison] {
        let mut fx = Effect::new(kind, RATE);
        fx.set(1., 0.5);
        for playing in [true, false] {
            fx.transport(playing, Some((0., 100.)));
            fx.settle(1.);
            let mut energy = 0.;
            for _ in 0..512 {
                let mut f = [0.; 2];
                fx.process(&mut f);
                energy += f[0].abs();
            }
            assert_eq!(energy > 0., playing, "{kind:?}");
        }
    }
}

#[test]
fn isolators_have_flat_unity_and_independent_kills() {
    for kind in [
        FxKind::Bessel4,
        FxKind::Bessel8,
        FxKind::LinkwitzRiley8,
        FxKind::FullKill,
    ] {
        for (band, hz) in [(0, 12000.), (1, 800.), (2, 40.)] {
            let mut fx = Effect::new(kind, RATE);
            fx.set(1., 0.5);
            let unity = rms(&tone(&mut fx, hz));
            assert!(
                (unity - 0.25 / std::f32::consts::SQRT_2).abs() < 0.01,
                "{kind:?} {hz} {unity}"
            );
            let mut kill = [false; 3];
            kill[band] = true;
            assert!(fx.mixer_eq([0.; 3], kill));
            let cut = rms(&tone(&mut fx, hz));
            assert!(cut < unity * 0.15, "{kind:?} {hz} {cut}");
        }
    }
}

#[test]
fn graphic_and_parametric_bands_can_be_adjusted_independently() {
    let mut fx = Effect::new(FxKind::Graphic, RATE);
    fx.set(1., 0.5);
    fx.set_controls(&[0., 0., 0., -12.]);
    assert!(rms(&tone(&mut fx, 500.)) < 0.06);
    assert!(rms(&tone(&mut fx, 8000.)) > 0.16);
    let mut fx = Effect::new(FxKind::Parametric, RATE);
    fx.set(1., 0.5);
    fx.set_controls(&[-12., 3., 5000., 6., 2.]);
    assert!(rms(&tone(&mut fx, 1000.)) < 0.06);
    assert!(rms(&tone(&mut fx, 5000.)) > 0.3);
}

#[test]
fn dynamics_link_stereo_and_leave_silence_alone() {
    for kind in [FxKind::Compressor, FxKind::AutoGain] {
        let mut fx = Effect::new(kind, RATE);
        fx.set(1., 0.5);
        fx.settle(1.);
        let mut out = [0.; 2];
        fx.process(&mut out);
        assert_eq!(out, [0.; 2]);
        for _ in 0..24000 {
            out = [1., -0.25];
            fx.process(&mut out);
        }
        assert!(out[0] > 0.05 && out[0] < 0.3);
        assert!((out[0] + 4. * out[1]).abs() < 1e-5);
    }
}
