export type FxKind =
  | "echo"
  | "reverb"
  | "flanger"
  | "phaser"
  | "filter"
  | "crush";

export const FX_KINDS: { id: FxKind; name: string; param: string }[] = [
  { id: "echo", name: "Echo", param: "Time" },
  { id: "reverb", name: "Reverb", param: "Decay" },
  { id: "flanger", name: "Flanger", param: "Rate" },
  { id: "phaser", name: "Phaser", param: "Rate" },
  { id: "filter", name: "Filter", param: "Cutoff" },
  { id: "crush", name: "Bitcrusher", param: "Bits" },
];

export interface Effect {
  input: AudioNode;
  output: AudioNode;
  /** Wet amount 0..1 (resonance for the filter). */
  setAmount(v: number): void;
  /** The effect's own parameter, 0..1. */
  setParam(v: number): void;
  dispose(): void;
}

function wetDry(ctx: AudioContext) {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const output = ctx.createGain();
  input.connect(dry).connect(output);
  wet.connect(output);
  dry.gain.value = 1;
  wet.gain.value = 0;
  const setAmount = (v: number) => {
    const t = ctx.currentTime;
    dry.gain.setTargetAtTime(1 - v, t, 0.02);
    wet.gain.setTargetAtTime(v, t, 0.02);
  };
  return { input, wet, output, setAmount };
}

function impulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
  }
  return buffer;
}

function crushCurve(bits: number): Float32Array {
  const steps = 2 ** bits;
  const curve = new Float32Array(65536);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.round(x * steps) / steps;
  }
  return curve;
}

export function createEffect(ctx: AudioContext, kind: FxKind): Effect {
  const t = ctx.currentTime;
  switch (kind) {
    case "echo": {
      const { input, wet, output, setAmount } = wetDry(ctx);
      const delay = ctx.createDelay(2);
      const feedback = ctx.createGain();
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 4000;
      feedback.gain.value = 0.45;
      delay.delayTime.value = 0.375;
      input.connect(delay).connect(tone).connect(feedback).connect(delay);
      tone.connect(wet);
      return {
        input,
        output,
        setAmount,
        setParam: (v) =>
          delay.delayTime.setTargetAtTime(
            0.05 + v * 0.95,
            ctx.currentTime,
            0.05,
          ),
        dispose: () => {
          input.disconnect();
          delay.disconnect();
          feedback.disconnect();
          tone.disconnect();
          wet.disconnect();
        },
      };
    }
    case "reverb": {
      const { input, wet, output, setAmount } = wetDry(ctx);
      const convolver = ctx.createConvolver();
      convolver.buffer = impulse(ctx, 2);
      input.connect(convolver).connect(wet);
      return {
        input,
        output,
        setAmount,
        setParam: (v) => {
          convolver.buffer = impulse(ctx, 0.4 + v * 5);
        },
        dispose: () => {
          input.disconnect();
          convolver.disconnect();
          wet.disconnect();
        },
      };
    }
    case "flanger": {
      const { input, wet, output, setAmount } = wetDry(ctx);
      const delay = ctx.createDelay(0.05);
      const feedback = ctx.createGain();
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      delay.delayTime.value = 0.004;
      feedback.gain.value = 0.5;
      depth.gain.value = 0.0025;
      lfo.frequency.value = 0.4;
      lfo.connect(depth).connect(delay.delayTime);
      lfo.start(t);
      input.connect(delay).connect(wet);
      delay.connect(feedback).connect(delay);
      return {
        input,
        output,
        setAmount,
        setParam: (v) =>
          lfo.frequency.setTargetAtTime(0.1 + v * 2.9, ctx.currentTime, 0.05),
        dispose: () => {
          lfo.stop();
          lfo.disconnect();
          depth.disconnect();
          input.disconnect();
          delay.disconnect();
          feedback.disconnect();
          wet.disconnect();
        },
      };
    }
    case "phaser": {
      const { input, wet, output, setAmount } = wetDry(ctx);
      const stages = [400, 700, 1100, 1600].map((f) => {
        const ap = ctx.createBiquadFilter();
        ap.type = "allpass";
        ap.frequency.value = f;
        ap.Q.value = 0.8;
        return ap;
      });
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      depth.gain.value = 600;
      lfo.frequency.value = 0.5;
      lfo.connect(depth);
      for (const ap of stages) depth.connect(ap.frequency);
      lfo.start(t);
      let node: AudioNode = input;
      for (const ap of stages) node = node.connect(ap);
      node.connect(wet);
      return {
        input,
        output,
        setAmount,
        setParam: (v) =>
          lfo.frequency.setTargetAtTime(0.1 + v * 4, ctx.currentTime, 0.05),
        dispose: () => {
          lfo.stop();
          lfo.disconnect();
          depth.disconnect();
          input.disconnect();
          for (const ap of stages) ap.disconnect();
          wet.disconnect();
        },
      };
    }
    case "filter": {
      const input = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 20000;
      filter.Q.value = 1;
      input.connect(filter);
      return {
        input,
        output: filter,
        setAmount: (v) =>
          filter.Q.setTargetAtTime(0.7 + v * 14, ctx.currentTime, 0.02),
        setParam: (v) => {
          const now = ctx.currentTime;
          const x = v * 2 - 1;
          if (x < 0) {
            filter.type = "lowpass";
            filter.frequency.setTargetAtTime(20000 * 2 ** (x * 7.2), now, 0.02);
          } else {
            filter.type = "highpass";
            filter.frequency.setTargetAtTime(10 * 2 ** (x * 9.3), now, 0.02);
          }
        },
        dispose: () => {
          input.disconnect();
          filter.disconnect();
        },
      };
    }
    case "crush": {
      const { input, wet, output, setAmount } = wetDry(ctx);
      const shaper = ctx.createWaveShaper();
      shaper.curve = crushCurve(8);
      input.connect(shaper).connect(wet);
      return {
        input,
        output,
        setAmount,
        setParam: (v) => {
          shaper.curve = crushCurve(Math.round(16 - v * 13));
        },
        dispose: () => {
          input.disconnect();
          shaper.disconnect();
          wet.disconnect();
        },
      };
    }
  }
}
