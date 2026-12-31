//! Beat-relative modulation, sample slicing, granular pitch and reference tones.
use super::{DelayLine, FxKind};
use std::f32::consts::TAU;

pub(super) struct Motion {
    rate: f32,
    bpm: f32,
    beat: Option<f64>,
    phase: f32,
    step: f32,
    triplet: bool,
    shape: f32,
    tuning: f32,
    measure: f32,
    fine: f32,
    source: Source,
}

enum Source {
    Pan,
    Tremolo,
    Repeat {
        buffer: Vec<[f32; 2]>,
        pos: usize,
        length: usize,
        pass: u8,
        freeze: bool,
        previous: [f32; 2],
    },
    Pitch {
        lines: [DelayLine; 2],
        window: f32,
    },
    Click,
    Reference {
        frequencies: [f32; 3],
    },
}

impl Motion {
    pub fn new(kind: FxKind, rate: f32) -> Self {
        let source = match kind {
            FxKind::AutoPan => Source::Pan,
            FxKind::Tremolo => Source::Tremolo,
            FxKind::Metronome => Source::Click,
            FxKind::KeyComparison => Source::Reference {
                frequencies: [0.0; 3],
            },
            FxKind::Glitch => Source::Repeat {
                buffer: vec![[0.0; 2]; (rate * 3.0).ceil() as usize],
                pos: 0,
                length: 0,
                pass: 0,
                freeze: false,
                previous: [0.0; 2],
            },
            FxKind::PitchShift => {
                let window = 0.05 * rate;
                Source::Pitch {
                    lines: std::array::from_fn(|_| DelayLine::new(window.ceil() as usize + 4)),
                    window,
                }
            }
            _ => unreachable!(),
        };
        Self {
            rate,
            bpm: 120.0,
            beat: None,
            source,
            phase: 0.0,
            step: 0.0,
            triplet: false,
            shape: 1.,
            tuning: 440.,
            measure: 4.,
            fine: 0.,
        }
    }

    pub fn controls(&mut self, value: impl Fn(usize, f32) -> f32) {
        match self.source {
            Source::Reference { .. } => {
                self.tuning = value(0, 440.).clamp(415., 466.);
                self.measure = value(1, 4.).round().clamp(1., 8.);
            }
            Source::Pitch { .. } => self.fine = value(0, 0.).clamp(-100., 100.) / 100.,
            Source::Pan | Source::Tremolo | Source::Repeat { .. } => {
                self.triplet = value(0, 0.) >= 0.5;
                self.shape = value(1, 1.).clamp(1., 12.);
            }
            Source::Click => {}
        }
    }

    pub fn transport(&mut self, grid: Option<(f64, f32)>) {
        self.beat = None;
        self.bpm = 120.0;
        if let Some((beat, bpm)) =
            grid.filter(|(beat, bpm)| beat.is_finite() && bpm.is_finite() && *bpm > 0.0)
        {
            self.beat = Some(beat);
            self.bpm = bpm;
        }
    }

    pub fn settle(&mut self, p: f32) {
        let mut bpm = self.bpm;
        let mut sync = true;
        if self.triplet {
            bpm *= 3.0;
        }
        let period = match &mut self.source {
            Source::Pan | Source::Tremolo => {
                [0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0][(p * 7.0).round() as usize]
            }
            Source::Repeat {
                buffer,
                pos,
                length,
                pass,
                freeze,
                ..
            } => {
                *freeze = p >= 0.995;
                if *freeze && *length != 0 {
                    return;
                }
                let beats = (p * 16.0).round().max(1.0) / 8.0;
                let frames =
                    ((self.rate * 60.0 * beats / bpm).round() as usize).clamp(1, buffer.len());
                if frames != *length {
                    *length = frames;
                    *pos = 0;
                    *pass = 0;
                }
                return;
            }
            Source::Pitch { window, .. } => {
                let semitones = (24.0 * p - 12.0).round() + self.fine;
                self.step = (1.0 - 2f32.powf(semitones / 12.0)) / *window;
                return;
            }
            Source::Click => {
                if (p - 0.5).abs() > 0.005 {
                    bpm = (40.0 + 168.0 * p).round();
                    sync = false;
                }
                1.0
            }
            Source::Reference { frequencies } => {
                // Twelve single notes, then twelve major and twelve minor triads.
                let index = (p * 35.0).round() as i32;
                let root = self.tuning * 2f32.powf(((index % 12) - 9) as f32 / 12.0);
                *frequencies = match index / 12 {
                    0 => [root, 0.0, 0.0],
                    1 => [
                        root,
                        root * 2f32.powf(4.0 / 12.0),
                        root * 2f32.powf(7.0 / 12.0),
                    ],
                    _ => [
                        root,
                        root * 2f32.powf(3.0 / 12.0),
                        root * 2f32.powf(7.0 / 12.0),
                    ],
                };
                self.measure
            }
        };
        self.step = bpm / (60.0 * self.rate * period);
        if let Some(beat) = self.beat.filter(|_| sync) {
            let beat = if self.triplet { beat * 3. } else { beat };
            self.phase = (beat / period as f64).rem_euclid(1.0) as f32;
        }
    }

    pub fn process(&mut self, frame: &mut [f32; 2], wet: f32, playing: bool) {
        if !playing {
            return;
        }
        let phase = self.phase;
        self.phase += self.step;
        if self.phase >= 1.0 {
            self.phase -= 1.0;
        } else if self.phase < 0.0 {
            self.phase += 1.0;
        }
        match &mut self.source {
            Source::Pan => {
                let pan = ((TAU * phase).sin() * self.shape).clamp(-1., 1.) * wet;
                frame[0] *= 1.0 - pan.max(0.0);
                frame[1] *= 1.0 + pan.min(0.0);
            }
            Source::Tremolo => {
                let wave = (TAU * phase).sin();
                let gate = (wave * self.shape).clamp(-1., 1.);
                let gain = 1.0 - 0.5 * wet * (1.0 - gate);
                for x in frame {
                    *x *= gain;
                }
            }
            Source::Pitch { lines, window } => {
                // Opposed, overlapping read heads reset only at zero weight.
                let a = 0.5 - 0.5 * (TAU * phase).cos();
                let other = if phase >= 0.5 {
                    phase - 0.5
                } else {
                    phase + 0.5
                };
                for (line, x) in lines.iter_mut().zip(frame) {
                    line.write(*x);
                    if self.step != 0.0 {
                        let y = a * line.read(1.0 + phase * *window)
                            + (1.0 - a) * line.read(1.0 + other * *window);
                        *x += wet * (y - *x);
                    }
                }
            }
            Source::Repeat {
                buffer,
                pos,
                length,
                pass,
                freeze,
                previous,
            } => {
                if *length == 0 {
                    return;
                }
                if *pass == 0 {
                    buffer[*pos] = *frame;
                }
                let blend = (*pos as f32 / (self.rate * 0.001)).min(1.0);
                for (ch, x) in frame.iter_mut().enumerate() {
                    let y = previous[ch] + blend * (buffer[*pos][ch] - previous[ch]);
                    *x += wet * (y - *x);
                }
                *pos += 1;
                if *pos == *length {
                    *previous = buffer[*length - 1];
                    *pos = 0;
                    *pass = if *freeze { 1 } else { (*pass + 1) % 4 };
                }
            }
            Source::Click => {
                let time = phase / (self.step * self.rate);
                if time < 0.025 {
                    let click = 0.3 * wet * (TAU * 1600.0 * time).sin() * (-220.0 * time).exp();
                    for x in frame {
                        *x += click;
                    }
                }
            }
            Source::Reference { frequencies } => {
                let time = phase / (self.step * self.rate);
                if time < 1.0 {
                    let env = (time * 200.0).min(1.0) * (1.0 - time).powi(3);
                    let note = frequencies
                        .iter()
                        .map(|hz| (TAU * time * hz).sin())
                        .sum::<f32>();
                    for x in frame {
                        *x += 0.12 * wet * env * note;
                    }
                }
            }
        }
    }
}
