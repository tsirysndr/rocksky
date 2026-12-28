import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DSP_WASM_URL } from "./dsp";
import { STRIP_PROCESSOR_NAME, STRIP_WORKLET_SOURCE } from "./stripWorklet";

const RATE = 48000;
const wasm = readFileSync(fileURLToPath(DSP_WASM_URL));

type Message = Record<string, unknown>;

interface Processor {
  port: { onmessage: ((e: { data: Message }) => void) | null };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

interface ProcessorClass {
  new (options: { processorOptions: Message }): Processor;
}

// A stand-in AudioWorkletGlobalScope: the processor source only needs the
// base class, the registry and the sample rate.
const registry = new Map<string, ProcessorClass>();
const scope = globalThis as unknown as Record<string, unknown>;
const saved = {
  AudioWorkletProcessor: scope.AudioWorkletProcessor,
  registerProcessor: scope.registerProcessor,
  sampleRate: scope.sampleRate,
};

beforeAll(() => {
  scope.AudioWorkletProcessor = class {
    port = {
      onmessage: null,
      postMessage() {
        return undefined;
      },
    };
  };
  scope.registerProcessor = (name: string, cls: ProcessorClass) =>
    registry.set(name, cls);
  scope.sampleRate = RATE;
  new Function(STRIP_WORKLET_SOURCE)();
});

afterAll(() => {
  scope.AudioWorkletProcessor = saved.AudioWorkletProcessor;
  scope.registerProcessor = saved.registerProcessor;
  scope.sampleRate = saved.sampleRate;
});

function makeProcessor(initial: Message = {}): Processor {
  const Strip = registry.get(STRIP_PROCESSOR_NAME);
  if (!Strip) throw new Error("strip processor not registered");
  return new Strip({ processorOptions: { wasm, initial } });
}

function render(proc: Processor, freq: number, seconds = 1) {
  const main = [new Float32Array(128), new Float32Array(128)];
  const cue = [new Float32Array(128), new Float32Array(128)];
  const input = [new Float32Array(128), new Float32Array(128)];
  let peak = 0;
  let cuePeak = 0;
  const blocks = Math.floor((RATE * seconds) / 128);
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < 128; i++) {
      const v = Math.sin((2 * Math.PI * freq * (b * 128 + i)) / RATE) * 0.5;
      input[0][i] = v;
      input[1][i] = -v;
    }
    proc.process([input], [main, cue]);
    if (b > blocks / 2) {
      for (let i = 0; i < 128; i++) {
        peak = Math.max(peak, Math.abs(main[0][i]), Math.abs(main[1][i]));
        cuePeak = Math.max(cuePeak, Math.abs(cue[0][i]));
      }
    }
  }
  return { peak, cuePeak };
}

const send = (proc: Processor, data: Message) =>
  proc.port.onmessage?.({ data });

describe("strip worklet processor", () => {
  it("registers under its name and starts at unity with the initial controls", () => {
    const proc = makeProcessor({ cross: 1, fader: 1 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.5, 1);
  });

  it("applies eq, kill and filter messages", () => {
    const proc = makeProcessor({ cross: 1 });
    send(proc, { type: "eq", eq: [0, 0, 0], kills: [false, false, true] });
    expect(render(proc, 60).peak).toBeLessThan(0.005);
    expect(render(proc, 8000).peak).toBeCloseTo(0.5, 1);
    send(proc, { type: "eq", eq: [0, 0, 0], kills: [false, false, false] });
    send(proc, { type: "filter", value: -0.8 });
    expect(render(proc, 8000).peak).toBeLessThan(0.02);
    send(proc, { type: "filter", value: 0 });
    expect(render(proc, 8000).peak).toBeCloseTo(0.5, 1);
  });

  it("feeds the second output from the pre-fader cue send", () => {
    const proc = makeProcessor({ cross: 1 });
    send(proc, { type: "fader", value: 0 });
    send(proc, { type: "cueSend", on: true });
    const { peak, cuePeak } = render(proc, 1000);
    expect(peak).toBeLessThan(1e-6);
    expect(cuePeak).toBeCloseTo(0.5, 1);
  });

  it("renders silence without an input and survives an effect switch", () => {
    const proc = makeProcessor({ cross: 1 });
    const main = [new Float32Array(128).fill(1), new Float32Array(128).fill(1)];
    proc.process([[]], [main]);
    expect(main[0].every((v) => v === 0)).toBe(true);
    send(proc, { type: "effect", kind: 1, amount: 0, param: 0.5 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.5, 1);
  });
});
