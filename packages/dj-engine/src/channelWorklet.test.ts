import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CHANNEL_PROCESSOR_NAME,
  CHANNEL_WORKLET_SOURCE,
  MASTER_PROCESSOR_NAME,
  REPORT_BLOCKS,
  TAP_FRAMES,
} from "./channelWorklet";
import { DSP_WASM_URL, fxCode } from "./dsp";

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
  new Function(CHANNEL_WORKLET_SOURCE)();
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

const send = (proc: Processor, data: Message) =>
  proc.port.onmessage?.({ data });

const posted = (proc: Processor, type: string) =>
  proc.port.posted.filter((m) => m.type === type);

/** A stereo tone of `seconds` as decoded channels. */
function tone(freq: number, seconds: number, amplitude = 0.5) {
  const frames = Math.floor(RATE * seconds);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = Math.sin((2 * Math.PI * freq * i) / RATE) * amplitude;
    right[i] = -left[i];
  }
  return [left, right];
}

/** Runs `blocks` quanta of a channel and returns the settled output peaks. */
function run(proc: Processor, blocks: number) {
  const main = [new Float32Array(128), new Float32Array(128)];
  const cue = [new Float32Array(128), new Float32Array(128)];
  let peak = 0;
  let cuePeak = 0;
  for (let b = 0; b < blocks; b++) {
    proc.process([], [main, cue]);
    if (b > blocks / 2) {
      for (let i = 0; i < 128; i++) {
        peak = Math.max(peak, Math.abs(main[0][i]), Math.abs(main[1][i]));
        cuePeak = Math.max(cuePeak, Math.abs(cue[0][i]));
      }
    }
  }
  return { peak, cuePeak };
}

/** Feeds the master a steady stereo level for `blocks` quanta. */
function runMaster(proc: Processor, level: number, blocks: number) {
  const input = [
    new Float32Array(128).fill(level),
    new Float32Array(128).fill(level),
  ];
  const out = [new Float32Array(128), new Float32Array(128)];
  let peak = 0;
  for (let b = 0; b < blocks; b++) {
    proc.process([input], [out]);
    if (b > blocks / 2) peak = Math.max(peak, Math.abs(out[0][127]));
  }
  return peak;
}

describe("channel worklet processor", () => {
  it("gates generated noise with playback", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "effect", kind: fxCode("noise"), amount: 1, param: 1 });
    send(proc, { type: "load", channels: tone(500, 1, 0) });
    expect(run(proc, 40).peak).toBe(0);
    send(proc, { type: "play" });
    expect(run(proc, 40).peak).toBeGreaterThan(0.01);
    send(proc, { type: "pause" });
    expect(run(proc, 40).peak).toBe(0);
  });

  it("is silent and posts nothing until a track is loaded", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    expect(run(proc, 20).peak).toBe(0);
    send(proc, { type: "pause" });
    expect(proc.port.posted).toHaveLength(0);
    send(proc, { type: "load", channels: tone(1000, 1) });
    expect(run(proc, 20).peak).toBe(0);
    const pos = posted(proc, "pos");
    expect(pos[pos.length - 1]).toMatchObject({ pos: 0, playing: false });
  });

  it("plays the track through the strip and reports position", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "load", channels: tone(1000, 1) });
    send(proc, { type: "play" });
    expect(run(proc, 100).peak).toBeCloseTo(0.5, 1);
    const pos = posted(proc, "pos");
    const last = pos[pos.length - 1];
    expect(last.playing).toBe(true);
    expect(last.pos as number).toBeGreaterThan(128 * 90);
    expect(posted(proc, "levels").length).toBeGreaterThanOrEqual(
      Math.floor(100 / REPORT_BLOCKS),
    );
    send(proc, { type: "eq", eq: [0, 0, 0], kills: [false, true, false] });
    expect(run(proc, 100).peak).toBeLessThan(0.01);
  });

  it("seeks, loops and honours the rate", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "load", channels: tone(1000, 1) });
    send(proc, { type: "loop", loop: { start: 1000, end: 1256 } });
    send(proc, { type: "seek", pos: 1100 });
    send(proc, { type: "play" });
    run(proc, 3);
    const pos = posted(proc, "pos");
    expect(pos[pos.length - 1].pos).toBe(1100);
    send(proc, { type: "pause" });
    expect(posted(proc, "pos").at(-1)?.pos).toBe(1228);
    send(proc, { type: "play" });
    send(proc, { type: "loop", loop: null });
    send(proc, { type: "rate", value: 2 });
    run(proc, REPORT_BLOCKS);
    send(proc, { type: "pause" });
    const after = posted(proc, "pos");
    expect(after[after.length - 1].pos).toBe(1228 + 2 * 128 * REPORT_BLOCKS);
  });

  it("ends once and pauses at the end of the track", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "load", channels: tone(1000, 0.01) });
    send(proc, { type: "play" });
    run(proc, 10);
    expect(posted(proc, "ended")).toHaveLength(1);
    const pos = posted(proc, "pos");
    expect(pos[pos.length - 1].playing).toBe(false);
  });

  it("scrubs backwards and ramps to a stop", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "load", channels: tone(1000, 1) });
    send(proc, { type: "seek", pos: 10000 });
    send(proc, { type: "scrub", value: -1 });
    run(proc, 10);
    send(proc, { type: "scrub", value: null });
    send(proc, { type: "pause" });
    const scrubbed = posted(proc, "pos");
    expect(scrubbed[scrubbed.length - 1].pos).toBe(10000 - 1280);
    send(proc, { type: "play" });
    send(proc, { type: "ramp", from: -3, to: 0, frames: 256, thenPause: true });
    run(proc, 10);
    const stopped = posted(proc, "pos");
    expect(stopped[stopped.length - 1].playing).toBe(false);
    expect(stopped[stopped.length - 1].pos as number).toBeLessThan(
      10000 - 1280,
    );
  });

  it("keeps strip controls: cue send, fader, crossfader share and effect", () => {
    const proc = make(CHANNEL_PROCESSOR_NAME, { cross: 1 });
    send(proc, { type: "load", channels: tone(1000, 3) });
    send(proc, { type: "play" });
    send(proc, { type: "fader", value: 0 });
    send(proc, { type: "cueSend", on: true });
    const { peak, cuePeak } = run(proc, 400);
    expect(peak).toBeLessThan(1e-4);
    expect(cuePeak).toBeCloseTo(0.5, 1);
    send(proc, { type: "fader", value: 1 });
    send(proc, { type: "cross", gain: 0.5 });
    send(proc, { type: "effect", kind: 5, amount: 1, param: 1 });
    expect(run(proc, 60).peak).toBeGreaterThan(0.1);
    send(proc, { type: "unload" });
    expect(run(proc, 20).peak).toBeLessThan(1e-6);
  });
});

describe("master worklet processor", () => {
  it("posts the mix in blocks only while tapped", () => {
    const proc = make(MASTER_PROCESSOR_NAME, { gain: 1 });
    runMaster(proc, 0.5, 40);
    expect(posted(proc, "pcm")).toHaveLength(0);
    send(proc, { type: "tap", on: true });
    runMaster(proc, 0.5, 40);
    const blocks = posted(proc, "pcm");
    expect(blocks).toHaveLength(1);
    const frames = blocks[0].frames as Float32Array;
    expect(frames).toHaveLength(TAP_FRAMES * 2);
    expect(frames[frames.length - 1]).toBeCloseTo(0.5, 2);
    send(proc, { type: "tap", on: false });
    runMaster(proc, 0.5, 80);
    expect(posted(proc, "pcm")).toHaveLength(1);
  });

  it("applies the gain and limits a hot mix", () => {
    const proc = make(MASTER_PROCESSOR_NAME, { gain: 1 });
    expect(runMaster(proc, 2, 40)).toBeLessThanOrEqual(0.9501);
    send(proc, { type: "gain", value: 0.25 });
    expect(runMaster(proc, 2, 400)).toBeCloseTo(0.5, 1);
    const levels = posted(proc, "levels");
    expect(levels.length).toBeGreaterThan(0);
    expect(levels[levels.length - 1].level as number).toBeCloseTo(0.5, 1);
  });
});
