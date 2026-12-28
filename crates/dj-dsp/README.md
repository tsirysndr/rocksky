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
| `fx`    | One-at-a-time deck effects: echo, reverb, flanger, phaser, resonant filter, bitcrusher                 |
| `mixer` | `Strip` (trim, EQ, filter, fx, cue send, fader, crossfader share), `MasterBus` (gain and limiter), laws |
| `tempo` | Waveform peaks, tempo estimation and beat phase from an onset curve                                    |

Hosts call `settle(coeff)` once per block with `mixer::glide_coeff(frames, rate)`
and `process` once per frame. Nothing allocates on the frame path.

```sh
cargo test -p rocksky-dj-dsp
cargo check -p rocksky-dj-dsp --target wasm32-unknown-unknown
```
