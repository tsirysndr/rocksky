import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DSP_WASM_URL } from "./dsp";
import {
  LEVEL_BLOCKS,
  MASTER_PROCESSOR_NAME,
  STRIP_PROCESSOR_NAME,
  STRIP_WORKLET_SOURCE,
} from "./stripWorklet";

const RATE = 48000;
const wasm = readFileSync(fileURLToPath(DSP_WASM_URL));

type Message = Record<string, unknown>;

interface Processor {
  port: {
    onmessage: ((e: { data: Message }) => void) | null;
    posted: Message[];
  };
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
      posted: [] as Message[],
      postMessage(m: Message) {
        this.posted.push(m);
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

function make(name: string, initial: Message = {}): Processor {
  const Cls = registry.get(name);
  if (!Cls) throw new Error(`${name} not registered`);
  return new Cls({ processorOptions: { wasm, initial } });
}

function render(proc: Processor, freq: number, seconds = 1, amplitude = 0.5) {
  const main = [new Float32Array(128), new Float32Array(128)];
  const cue = [new Float32Array(128), new Float32Array(128)];
  const input = [new Float32Array(128), new Float32Array(128)];
  let peak = 0;
  let cuePeak = 0;
  const blocks = Math.floor((RATE * seconds) / 128);
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < 128; i++) {
      const v =
        Math.sin((2 * Math.PI * freq * (b * 128 + i)) / RATE) * amplitude;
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
  it("starts at unity with the initial controls", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 1, fader: 1 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.5, 1);
  });

  it("applies eq, kill and filter messages", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "eq", eq: [0, 0, 0], kills: [false, false, true] });
    expect(render(proc, 60).peak).toBeLessThan(0.005);
    expect(render(proc, 8000).peak).toBeCloseTo(0.5, 1);
    send(proc, { type: "eq", eq: [0, 0, 0], kills: [false, false, false] });
    send(proc, { type: "filter", value: -0.8 });
    expect(render(proc, 8000).peak).toBeLessThan(0.02);
    send(proc, { type: "filter", value: 0 });
    expect(render(proc, 8000).peak).toBeCloseTo(0.5, 1);
  });

  it("applies trim, replay, fader and crossfader share", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "trim", gain: 2 });
    send(proc, { type: "replay", factor: 0.5 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.5, 1);
    send(proc, { type: "fader", value: 0.5 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.125, 2);
    send(proc, { type: "cross", gain: 0 });
    expect(render(proc, 1000).peak).toBeLessThan(1e-6);
  });

  it("feeds the second output from the pre-fader cue send", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "fader", value: 0 });
    send(proc, { type: "cueSend", on: true });
    const { peak, cuePeak } = render(proc, 1000);
    expect(peak).toBeLessThan(1e-6);
    expect(cuePeak).toBeCloseTo(0.5, 1);
  });

  it("reports post-fader peaks every few blocks", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 0, fader: 1 });
    render(proc, 1000, 0.1);
    const levels = proc.port.posted.filter((m) => m.type === "levels");
    expect(levels.length).toBe(Math.floor((RATE * 0.1) / 128 / LEVEL_BLOCKS));
    const last = levels[levels.length - 1].levels as [number, number];
    expect(last[0]).toBeCloseTo(0.5, 1);
    expect(last[1]).toBeCloseTo(0.5, 1);
  });

  it("renders silence without an input and survives an effect switch", () => {
    const proc = make(STRIP_PROCESSOR_NAME, { cross: 1 });
    const main = [new Float32Array(128).fill(1), new Float32Array(128).fill(1)];
    proc.process([[]], [main]);
    expect(main[0].every((v) => v === 0)).toBe(true);
    send(proc, { type: "effect", kind: 1, amount: 0, param: 0.5 });
    expect(render(proc, 1000).peak).toBeCloseTo(0.5, 1);
    send(proc, { type: "effect", kind: 5, amount: 1, param: 1 });
    expect(render(proc, 1000).peak).toBeGreaterThan(0.3);
  });
});

describe("master worklet processor", () => {
  it("applies the gain and limits a hot mix", () => {
    const proc = make(MASTER_PROCESSOR_NAME, { gain: 1 });
    expect(render(proc, 1000, 1, 2).peak).toBeLessThanOrEqual(0.9501);
    send(proc, { type: "gain", value: 0.25 });
    expect(render(proc, 1000, 1, 2).peak).toBeCloseTo(0.5, 1);
    const levels = proc.port.posted.filter((m) => m.type === "levels");
    expect(levels.length).toBeGreaterThan(0);
    expect(levels[levels.length - 1].level as number).toBeCloseTo(0.5, 1);
  });
});
