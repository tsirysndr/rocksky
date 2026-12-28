import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  analyzeTrack,
  beatPhase,
  computePeaks,
  estimateBeatOffset,
  estimateBpm,
  nearestBeat,
  peaksForRange,
} from "./analysis";
import { DSP_WASM_URL, instantiateDsp } from "./dsp";

const dsp = instantiateDsp(readFileSync(fileURLToPath(DSP_WASM_URL)));

// A click track stands in for an AudioBuffer: decoded audio is just channels
// of samples plus a rate, which is all the analysis reads.
function clickTrack(
  bpm: number,
  seconds: number,
  firstBeat = 0,
  sampleRate = 22050,
) {
  const length = Math.floor(seconds * sampleRate);
  const data = new Float32Array(length);
  const beat = 60 / bpm;
  for (let t = firstBeat; t < seconds; t += beat) {
    const start = Math.floor(t * sampleRate);
    for (let i = 0; i < 400 && start + i < length; i++) {
      data[start + i] = 0.9 * Math.exp(-i / 80) * Math.sin(i * 0.5);
    }
  }
  return {
    numberOfChannels: 1,
    length,
    sampleRate,
    duration: seconds,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
}

describe("DJ analysis", () => {
  it("finds the tempo of a click track to within a tenth of a BPM", () => {
    for (const bpm of [96, 128, 174]) {
      const found = estimateBpm(dsp, clickTrack(bpm, 30));
      expect(found).not.toBeNull();
      expect(Math.abs((found ?? 0) - bpm)).toBeLessThan(0.1);
    }
  });

  it("anchors the beat grid on the first click", () => {
    const offset = estimateBeatOffset(dsp, clickTrack(120, 30, 0.2), 120);
    expect(Math.abs(offset - 0.2)).toBeLessThan(0.03);
  });

  it("gives up on audio too short to hear a tempo", () => {
    expect(estimateBpm(dsp, clickTrack(128, 2))).toBeNull();
  });

  it("snaps to the nearest grid line and reports the phase within a beat", () => {
    expect(nearestBeat(10.1, 120, 0.25)).toBeCloseTo(10.25);
    expect(nearestBeat(9.9, 120, 0.25)).toBeCloseTo(9.75);
    expect(beatPhase(10.5, 120, 0.25)).toBeCloseTo(0.5);
    expect(beatPhase(0.1, 120, 0.25)).toBeCloseTo(0.7);
  });

  it("analyses waveform and grid in one pass, trusting a known tempo", () => {
    const known = analyzeTrack(dsp, clickTrack(128, 30, 0.2), 128);
    expect(known.tempo).not.toBeNull();
    expect(known.tempo?.bpm).toBe(128);
    expect(Math.abs((known.tempo?.offset ?? 0) - 0.2)).toBeLessThan(0.03);
    expect(known.peaks.bins.length).toBe(Math.ceil((30 * 22050) / 256));
    const found = analyzeTrack(dsp, clickTrack(96, 30), null);
    expect(Math.abs((found.tempo?.bpm ?? 0) - 96)).toBeLessThan(0.1);
    expect(analyzeTrack(dsp, clickTrack(96, 2), null).tempo).toBeNull();
  });

  it("re-bins peaks to any width without reading past the track", () => {
    const peaks = computePeaks(dsp, clickTrack(120, 4));
    expect(peaks.bins.length).toBe(Math.ceil((4 * 22050) / 256));
    const columns = peaksForRange(peaks, -1, 5, 60);
    expect(columns.length).toBe(60);
    expect(Math.max(...columns)).toBeGreaterThan(0.5);
    for (const v of columns.slice(0, 8)) expect(v).toBe(0);
  });
});
