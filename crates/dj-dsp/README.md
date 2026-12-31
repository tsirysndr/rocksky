# rocksky-dj-dsp

The DJ console's signal chain as a plain Rust library with no I/O: decoded
PCM in, stereo frames out. playerd renders it from a cpal callback; the
browser console runs the same code in an AudioWorklet through
[`crates/dj-dsp-wasm`](../dj-dsp-wasm), a flat C-ABI cdylib with no bindgen
whose build is committed as `packages/dj-engine/wasm/dj_dsp.wasm` together
with a stamp of the sources it came from (rebuild both with `bun run wasm` in
that package; the `dj-dsp` workflow fails when the stamp no longer matches the
Rust sources). One definition of how the console sounds.

| Module  | What it holds                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------ |
| `pcm`   | `Pcm` (interleaved stereo f32 at the file's rate) and `ReplayGainTag`                                  |
| `deck`  | `Deck`: fractional-rate playback, loops, cues, scrub, rate ramps, granular keylock                     |
| `eq`    | RBJ biquads, the two-stage full-kill isolator EQ (shelf low boost), the sweep filter, the knob laws    |
| `fx`    | 27 selectable deck effects including mixer EQs, beat-synced modulation and dynamics                     |
| `mixer` | `Strip` (trim, EQ, filter, fx, cue send, fader, crossfader share), `MasterBus` (gain and limiter), laws |
| `tempo` | Waveform peaks, tempo estimation and beat phase from an onset curve                                    |

Hosts call `settle(coeff)` once per block with `mixer::glide_coeff(frames, rate)`
and `process` once per frame. Nothing allocates on the frame path.

## Deck effects

Select one effect per strip with `Strip::set_effect`. Pass `None` to bypass it.
These independent Rust implementations cover the Mixxx built-in catalog.
Sound, control ranges and defaults can differ. External plugins and Mixxx
presets are outside this catalog.

| Group | Effects |
| --- | --- |
| Delay and modulation | Echo, Reverb, Flanger, Phaser, Autopan, Tremolo / Trans, Glitch |
| Filtering and coloration | Filter, Moog Ladder 4, Bitcrusher, Distortion, Pitch Shift |
| Stereo and dynamics | Stereo Balance, Gain, Compressor, Auto Gain Control |
| Generators | White Noise, Metronome, Key Comparison |
| Mixer EQ | Bessel 4 LV-Mix, Bessel 8 LV-Mix, Linkwitz-Riley 8, Biquad EQ, Biquad Full Kill |
| Tone shaping | Graphic EQ, Parametric EQ, Loudness Contour |

- Mixer EQs use the strip's High, Mid, Low and kill controls. Depth scales
  the extra tilt. The Bessel designs delay the signal to align their bands.
- Call `Strip::sync_effect` before settling each block to supply playback
  state, source BPM and beat offset in seconds. Without a grid, timed
  effects use 120 BPM. Center the metronome BPM knob to follow the deck.
- Pitch Shift uses overlapping delay taps. It shifts up or down an octave
  with fine adjustment in cents and does not preserve formants.
- Amount and parameter are normalized to 0–1. `Effect::set_controls` takes
  up to eight optional values in physical units. See
  [the console definitions](../../packages/dj-engine/src/fx.ts) for order,
  units and defaults. An empty array restores defaults.
- Keep `FxKind::ALL` and the console's `FX_KINDS` in the same order.
  WebAssembly uses indices and remote commands use stable string IDs.

```sh
cargo test -p rocksky-dj-dsp
cargo check -p rocksky-dj-dsp --target wasm32-unknown-unknown
```
