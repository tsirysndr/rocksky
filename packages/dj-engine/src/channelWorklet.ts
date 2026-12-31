// The decks, channel strips and master bus run the Rust DSP (wasm/dj_dsp.wasm)
// inside the AudioWorklet, so cue jumps, loops and jog moves land on the exact
// sample and the console sounds the same as on playerd. The processors are
// plain JS in a string loaded from a blob URL: a worklet module must be a URL,
// and a blob URL is the one way there that survives every bundler and the
// desktop webview alike. Each node takes the wasm bytes in processorOptions
// and compiles them in its own scope; `initial` holds control values applied
// before the first block.
//
// Channel (one per deck, no inputs): output 0 is the strip's share of the main
// mix (post-fader, post-crossfader), output 1 the pre-fader cue send.
// Deck messages: load {channels, bpm, beatOffset}, grid {beatOffset}, unload, play, pause, seek {pos}, rate
// {value} (signed, 1 = normal), scrub {value | null}, loop {loop | null},
// keylock {on}, ramp {from, to, frames, thenPause}. Strip messages: eq {eq,
// kills}, filter {value}, trim {gain}, replay {factor}, fader {value}, cross
// {gain}, cueSend {on}, effect {kind (FX_KINDS index or -1), amount, param, controls?}.
// While a track is loaded it posts pos {pos, playing} every REPORT_BLOCKS
// blocks and on every transport change, ended when playback runs off the end,
// and levels {levels: [l, r]}, the post-fader peaks, every REPORT_BLOCKS
// blocks. An empty channel posts nothing.
//
// Master: input 0 is the summed channels; output 0 goes to the speakers
// through the Rust gain and limiter. Messages: gain {value}. It posts levels
// {level} the same way.

export const CHANNEL_PROCESSOR_NAME = "rocksky-dj-channel";
export const MASTER_PROCESSOR_NAME = "rocksky-dj-master";
/** Frames per block the master posts while tapped for live broadcasting. */
export const TAP_FRAMES = 4096;
/** Blocks between reports: 8 × 128 frames ≈ 21 ms at 48 kHz. */
export const REPORT_BLOCKS = 8;

export const CHANNEL_WORKLET_SOURCE = `
const REPORT_BLOCKS = ${REPORT_BLOCKS};

// Linear-memory views go stale when a track or an effect grows the memory,
// so they are rebuilt whenever the buffer identity changes.
function viewer(dsp, ptrs) {
  let buffer = null;
  let views = [];
  return (i) => {
    if (dsp.memory.buffer !== buffer) {
      buffer = dsp.memory.buffer;
      views = ptrs.map((p) => new Float32Array(buffer, p, 128));
    }
    return views[i];
  };
}

function instantiate(opts) {
  const module = new WebAssembly.Module(opts.wasm);
  return new WebAssembly.Instance(module, {}).exports;
}

class ChannelProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.dsp = instantiate(opts);
    this.deck = this.dsp.deck_new();
    this.strip = this.dsp.strip_new(sampleRate);
    this.coeff = this.dsp.glide_coeff(128, sampleRate);
    this.ptr = [128, 128, 128, 128].map((n) => this.dsp.alloc_f32(n));
    this.view = viewer(this.dsp, this.ptr);
    this.loaded = false;
    this.peak = [0, 0];
    this.blocks = 0;
    this.apply(opts.initial || {});
    this.dsp.strip_settle(this.strip, 1);
    this.port.onmessage = (e) => this.handle(e.data);
  }

  apply(m) {
    const d = this.dsp;
    const s = this.strip;
    if (m.eq) {
      for (let band = 0; band < 3; band++) {
        d.strip_set_eq(s, band, m.eq[band] || 0);
        d.strip_set_kill(s, band, m.kills && m.kills[band] ? 1 : 0);
      }
    }
    if (m.filter !== undefined) d.strip_set_filter(s, m.filter);
    if (m.trim !== undefined) d.strip_set_trim(s, m.trim);
    if (m.replay !== undefined) d.strip_set_replay(s, m.replay);
    if (m.fader !== undefined) d.strip_set_fader(s, m.fader);
    if (m.cross !== undefined) d.strip_set_cross(s, m.cross);
    if (m.cueSend !== undefined) d.strip_set_cue_send(s, m.cueSend ? 1 : 0);
    if (m.effect !== undefined) {
      d.strip_set_effect(s, m.effect, m.amount || 0, m.param || 0);
      // The deck overwrites this scratch buffer on the next render.
      const len = Math.min(m.controls?.length || 0, 8);
      const values = this.view(0);
      for (let i = 0; i < len; i++) values[i] = m.controls[i];
      d.strip_set_controls(s, this.ptr[0], len);
    }
  }

  // Interleaves the decoded channels straight into the track's wasm buffer.
  load(channels) {
    const d = this.dsp;
    const left = channels[0] || new Float32Array(0);
    const right = channels[1] || left;
    const frames = left.length;
    const pcm = d.pcm_new(frames, sampleRate);
    const samples = new Float32Array(d.memory.buffer, d.pcm_samples(pcm), frames * 2);
    for (let i = 0, j = 0; i < frames; i++, j += 2) {
      samples[j] = left[i];
      samples[j + 1] = right[i];
    }
    d.deck_load(this.deck, pcm, sampleRate);
    this.loaded = frames > 0;
  }

  handle(m) {
    const d = this.dsp;
    const k = this.deck;
    switch (m.type) {
      case "load":
        this.bpm = m.bpm || 0;
        this.offset = m.beatOffset || 0;
        this.load(m.channels || []);
        this.report(true);
        break;
      case "grid":
        this.offset = m.beatOffset;
        break;
      case "unload":
        d.deck_unload(k);
        this.loaded = false;
        this.blocks = 0;
        break;
      case "play":
        d.deck_set_playing(k, 1);
        this.report(true);
        break;
      case "pause":
        d.deck_set_playing(k, 0);
        this.report(true);
        break;
      case "seek":
        d.deck_seek(k, m.pos);
        this.report(true);
        break;
      case "rate":
        d.deck_set_rate(k, m.value);
        break;
      case "scrub":
        d.deck_set_scrub(k, m.value === null ? 0 : 1, m.value === null ? 0 : m.value);
        break;
      case "loop":
        if (m.loop) d.deck_set_loop(k, 1, m.loop.start, m.loop.end);
        else d.deck_set_loop(k, 0, 0, 0);
        break;
      case "keylock":
        d.deck_set_keylock(k, m.on ? 1 : 0);
        break;
      case "ramp":
        d.deck_ramp(k, m.from, m.to, Math.max(1, m.frames | 0), m.thenPause ? 1 : 0);
        break;
      case "eq":
        this.apply({ eq: m.eq, kills: m.kills });
        break;
      case "filter":
        this.apply({ filter: m.value });
        break;
      case "trim":
        this.apply({ trim: m.gain });
        break;
      case "replay":
        this.apply({ replay: m.factor });
        break;
      case "fader":
        this.apply({ fader: m.value });
        break;
      case "cross":
        this.apply({ cross: m.gain });
        break;
      case "cueSend":
        this.apply({ cueSend: m.on });
        break;
      case "effect":
        this.apply({ effect: m.kind, amount: m.amount, param: m.param, controls: m.controls });
        break;
    }
  }

  report(force) {
    if (!this.loaded || (!force && this.blocks < REPORT_BLOCKS)) return;
    this.blocks = 0;
    this.port.postMessage({
      type: "pos",
      pos: this.dsp.deck_pos(this.deck),
      playing: this.dsp.deck_playing(this.deck) === 1,
    });
    this.port.postMessage({ type: "levels", levels: [this.peak[0], this.peak[1]] });
    this.peak = [0, 0];
  }

  process(inputs, outputs) {
    const main = outputs[0];
    const cue = outputs[1] || [];
    const n = main[0].length;
    const d = this.dsp;
    d.strip_sync_effect(this.strip, this.deck, this.bpm || 0, this.offset || 0);
    d.deck_render(this.deck, this.ptr[0], this.ptr[1], n);
    if (this.loaded && d.deck_take_ended(this.deck)) {
      this.port.postMessage({ type: "ended" });
    }
    const withCue = cue.length > 0;
    d.strip_settle(this.strip, this.coeff);
    d.strip_process(
      this.strip,
      this.ptr[0],
      this.ptr[1],
      withCue ? this.ptr[2] : 0,
      withCue ? this.ptr[3] : 0,
      n,
    );
    main[0].set(this.view(0).subarray(0, n));
    if (main[1]) main[1].set(this.view(1).subarray(0, n));
    if (withCue) {
      cue[0].set(this.view(2).subarray(0, n));
      if (cue[1]) cue[1].set(this.view(3).subarray(0, n));
    }
    this.peak[0] = Math.max(this.peak[0], d.strip_peak(this.strip, 0));
    this.peak[1] = Math.max(this.peak[1], d.strip_peak(this.strip, 1));
    this.blocks++;
    this.report(false);
    return true;
  }
}

class MasterProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.dsp = instantiate(opts);
    this.master = this.dsp.master_new(sampleRate);
    this.coeff = this.dsp.glide_coeff(128, sampleRate);
    this.ptr = [128, 128].map((n) => this.dsp.alloc_f32(n));
    this.view = viewer(this.dsp, this.ptr);
    this.peak = 0;
    this.blocks = 0;
    this.tap = false;
    this.tapBuf = new Float32Array(${TAP_FRAMES} * 2);
    this.tapFill = 0;
    const initial = opts.initial || {};
    if (initial.gain !== undefined) this.dsp.master_set_gain(this.master, initial.gain);
    this.dsp.master_settle(this.master, 1);
    this.port.onmessage = (e) => {
      if (e.data.type === "gain") this.dsp.master_set_gain(this.master, e.data.value);
      if (e.data.type === "tap") {
        this.tap = !!e.data.on;
        this.tapFill = 0;
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0] || [];
    const out = outputs[0];
    const n = out[0].length;
    const inL = input[0];
    const inR = input[1] || input[0];
    const l = this.view(0);
    const r = this.view(1);
    if (inL) {
      l.set(inL.subarray(0, n));
      r.set(inR.subarray(0, n));
    } else {
      l.fill(0, 0, n);
      r.fill(0, 0, n);
    }
    this.dsp.master_settle(this.master, this.coeff);
    this.dsp.master_process(this.master, this.ptr[0], this.ptr[1], n);
    out[0].set(this.view(0).subarray(0, n));
    if (out[1]) out[1].set(this.view(1).subarray(0, n));
    if (this.tap) {
      const tl = this.view(0);
      const tr = this.view(1);
      for (let i = 0; i < n; i++) {
        this.tapBuf[this.tapFill++] = tl[i];
        this.tapBuf[this.tapFill++] = tr[i];
      }
      if (this.tapFill >= this.tapBuf.length) {
        const frames = this.tapBuf;
        this.port.postMessage({ type: "pcm", frames }, [frames.buffer]);
        this.tapBuf = new Float32Array(${TAP_FRAMES} * 2);
        this.tapFill = 0;
      }
    }
    this.peak = Math.max(this.peak, this.dsp.master_peak(this.master));
    if (++this.blocks >= REPORT_BLOCKS) {
      this.port.postMessage({ type: "levels", level: this.peak });
      this.peak = 0;
      this.blocks = 0;
    }
    return true;
  }
}

registerProcessor("${CHANNEL_PROCESSOR_NAME}", ChannelProcessor);
registerProcessor("${MASTER_PROCESSOR_NAME}", MasterProcessor);
`;
