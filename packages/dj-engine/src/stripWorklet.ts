// The channel strip runs the Rust DSP (wasm/dj_dsp.wasm) inside the
// AudioWorklet. Like the deck, it is plain JS in a string loaded from a blob
// URL. The node takes the wasm bytes in processorOptions and compiles them in
// its own scope, which keeps the main thread out of it and works in every
// webview; `initial` holds control values applied before the first block.
//
// Input 0 is the deck; output 0 is the strip's share of the main mix, output
// 1 the pre-fader cue send. Messages: eq {eq, kills}, filter {value},
// trim {gain}, replay {factor}, fader {value}, cross {gain}, cueSend {on},
// effect {kind (FX_KINDS index or -1), amount, param}.

export const STRIP_PROCESSOR_NAME = "rocksky-dj-strip";

export const STRIP_WORKLET_SOURCE = `
class StripProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    const module = new WebAssembly.Module(opts.wasm);
    this.dsp = new WebAssembly.Instance(module, {}).exports;
    this.strip = this.dsp.strip_new(sampleRate);
    this.coeff = this.dsp.glide_coeff(128, sampleRate);
    this.ptr = [128, 128, 128, 128].map((n) => this.dsp.alloc_f32(n));
    this.buffer = null;
    this.views = [];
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
    }
  }

  handle(m) {
    switch (m.type) {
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
        this.apply({ effect: m.kind, amount: m.amount, param: m.param });
        break;
    }
  }

  view(i) {
    const buffer = this.dsp.memory.buffer;
    if (buffer !== this.buffer) {
      this.buffer = buffer;
      this.views = this.ptr.map((p) => new Float32Array(buffer, p, 128));
    }
    return this.views[i];
  }

  process(inputs, outputs) {
    const input = inputs[0] || [];
    const main = outputs[0];
    const cue = outputs[1] || [];
    const n = main[0].length;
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
    const withCue = cue.length > 0;
    this.dsp.strip_settle(this.strip, this.coeff);
    this.dsp.strip_process(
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
    return true;
  }
}

registerProcessor("${STRIP_PROCESSOR_NAME}", StripProcessor);
`;
