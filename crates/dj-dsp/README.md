# rocksky-dj-dsp

The DJ console's signal chain as a plain Rust library with no I/O: decoded
PCM in, stereo frames out. playerd renders it from a cpal callback; the
browser console is meant to run the same code in an AudioWorklet through
wasm, so there is one definition of how the console sounds.

| Module  | What it holds                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------ |
| `pcm`   | `Pcm` (interleaved stereo f32 at the file's rate) and `ReplayGainTag`                                  |
| `deck`  | `Deck`: fractional-rate playback, loops, cues, scrub, backspin, granular keylock                       |
| `eq`    | RBJ biquads, the two-stage full-kill isolator EQ, the sweep filter, the knob laws                      |
| `fx`    | One-at-a-time deck effects: echo, reverb, flanger, phaser, resonant filter, bitcrusher                 |
| `mixer` | `Strip` (trim, EQ, filter, fx, cue send, fader, crossfader share), `MasterBus` (gain and limiter), laws |
| `tempo` | Waveform peaks, tempo estimation and beat phase from an onset curve                                    |

Hosts call `settle(coeff)` once per block with `mixer::glide_coeff(frames, rate)`
and `process` once per frame. Nothing allocates on the frame path.

```sh
cargo test -p rocksky-dj-dsp
cargo check -p rocksky-dj-dsp --target wasm32-unknown-unknown
```
