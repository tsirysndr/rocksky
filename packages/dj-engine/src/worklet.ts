// The deck player runs inside an AudioWorklet so cue jumps, loops and jog
// moves land on the exact sample. It is plain JS in a string: a worklet module
// must be a URL, and a blob URL is the one way to get there that survives
// every bundler and the desktop webview alike.
//
// Messages in: load/unload, play/pause, seek, rate (signed, 1 = normal speed,
// negative plays backwards), scrub (jog wheel velocity, null to release),
// loop, keylock, ramp (a timed rate glide, used for backspins). Messages out:
// pos (every ~23 ms), ended.
//
// Keylock is granular overlap-add: fixed output grains of 2·HOP samples under
// a Hann window, each reading from the nominal position at speed 1, so the
// pitch stays put while the grain starts move at the playback rate.

export const DECK_PROCESSOR_NAME = "rocksky-dj-deck";

export const DECK_WORKLET_SOURCE = `
const HOP = 1024;
const WINDOW = new Float32Array(2 * HOP);
for (let k = 0; k < 2 * HOP; k++) WINDOW[k] = 0.5 - 0.5 * Math.cos((Math.PI * k) / HOP);

class DeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ch = [];
    this.len = 0;
    this.pos = 0;
    this.rate = 1;
    this.playing = false;
    this.scrub = null;
    this.loop = null;
    this.keylock = false;
    this.ramp = null;
    this.grainA = 0;
    this.grainB = 0;
    this.grainPhase = 0;
    this.sinceReport = 0;
    this.port.onmessage = (e) => this.handle(e.data);
  }

  handle(m) {
    switch (m.type) {
      case "load":
        this.ch = m.channels;
        this.len = this.ch.length ? this.ch[0].length : 0;
        this.pos = 0;
        this.playing = false;
        this.scrub = null;
        this.loop = null;
        this.ramp = null;
        this.resetGrains();
        this.report(true);
        break;
      case "unload":
        this.ch = [];
        this.len = 0;
        this.pos = 0;
        this.playing = false;
        this.scrub = null;
        this.loop = null;
        this.ramp = null;
        break;
      case "play":
        this.playing = true;
        this.ramp = null;
        this.report(true);
        break;
      case "pause":
        this.playing = false;
        this.ramp = null;
        this.report(true);
        break;
      case "seek":
        this.pos = Math.max(0, Math.min(this.len, m.pos));
        this.resetGrains();
        this.report(true);
        break;
      case "rate":
        this.rate = m.value;
        break;
      case "scrub":
        this.scrub = m.value;
        if (m.value === null) this.resetGrains();
        break;
      case "loop":
        this.loop = m.loop;
        break;
      case "keylock":
        this.keylock = !!m.on;
        this.resetGrains();
        break;
      case "ramp":
        this.ramp = {
          from: m.from,
          to: m.to,
          frames: Math.max(1, m.frames | 0),
          left: Math.max(1, m.frames | 0),
          thenPause: !!m.thenPause,
        };
        break;
    }
  }

  resetGrains() {
    this.grainA = this.pos;
    this.grainB = this.pos - HOP;
    this.grainPhase = 0;
  }

  report(force) {
    this.sinceReport += 128;
    if (!force && this.sinceReport < 1024) return;
    this.sinceReport = 0;
    this.port.postMessage({ type: "pos", pos: this.pos, playing: this.playing });
  }

  read(c, p) {
    const data = this.ch[c] || this.ch[0];
    const i0 = Math.floor(p);
    if (i0 < 0 || i0 >= this.len - 1) return 0;
    const f = p - i0;
    return data[i0] + (data[i0 + 1] - data[i0]) * f;
  }

  currentRate() {
    if (this.scrub !== null) return this.scrub;
    if (!this.playing) return 0;
    if (this.ramp) {
      const r = this.ramp;
      const t = 1 - r.left / r.frames;
      return r.from + (r.to - r.from) * t;
    }
    return this.rate;
  }

  advance(r) {
    this.pos += r;
    const loop = this.loop;
    if (loop && this.scrub === null) {
      const span = loop.end - loop.start;
      if (span > 0) {
        if (r > 0 && this.pos >= loop.end) this.pos -= span;
        else if (r < 0 && this.pos < loop.start) this.pos += span;
      }
    }
    if (this.pos >= this.len) {
      this.pos = this.len;
      if (this.playing) {
        this.playing = false;
        this.port.postMessage({ type: "ended" });
      }
    } else if (this.pos < 0) {
      this.pos = 0;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0];
    const R = out[1] || out[0];
    const n = L.length;
    if (!this.len) {
      L.fill(0);
      if (R !== L) R.fill(0);
      return true;
    }
    for (let i = 0; i < n; i++) {
      const r = this.currentRate();
      if (r === 0) {
        L[i] = 0;
        if (R !== L) R[i] = 0;
        continue;
      }
      const stretch = this.keylock && this.scrub === null && !this.ramp && r > 0 && Math.abs(r - 1) > 0.001;
      if (stretch) {
        if (this.grainPhase >= HOP) {
          this.grainPhase = 0;
          this.grainB = this.grainA;
          this.grainA = this.pos;
        }
        const k = this.grainPhase;
        const wa = WINDOW[k];
        const wb = WINDOW[k + HOP];
        L[i] = this.read(0, this.grainA + k) * wa + this.read(0, this.grainB + HOP + k) * wb;
        if (R !== L) R[i] = this.read(1, this.grainA + k) * wa + this.read(1, this.grainB + HOP + k) * wb;
        this.grainPhase++;
      } else {
        L[i] = this.read(0, this.pos);
        if (R !== L) R[i] = this.read(1, this.pos);
      }
      if (this.ramp) {
        this.ramp.left--;
        if (this.ramp.left <= 0) {
          const pause = this.ramp.thenPause;
          this.ramp = null;
          if (pause) {
            this.playing = false;
            this.report(true);
          }
        }
      }
      this.advance(r);
    }
    this.report(false);
    return true;
  }
}

registerProcessor("${DECK_PROCESSOR_NAME}", DeckProcessor);
`;
