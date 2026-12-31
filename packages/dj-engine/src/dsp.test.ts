import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DSP_WASM_URL, DspStrip, fxCode, instantiateDsp } from "./dsp";

import { FX_KINDS, fxControls, selectFx } from "./fx";

const RATE = 48000;
const bytes = readFileSync(fileURLToPath(DSP_WASM_URL));

const sine = (freq: number, frames: number) =>
  Float32Array.from(
    { length: frames },
    (_, n) => Math.sin((2 * Math.PI * freq * n) / RATE) * 0.5,
  );

/** Runs a one second tone through the strip and returns its settled peak. */
function peakAfter(strip: DspStrip, freq: number): number {
  const left = sine(freq, RATE);
  const right = sine(freq, RATE);
  for (let at = 0; at < RATE; at += 128) {
    strip.settle(1);
    strip.process(left.subarray(at, at + 128), right.subarray(at, at + 128));
  }
  let peak = 0;
  for (let i = RATE / 2; i < RATE; i++)
    peak = Math.max(peak, Math.abs(left[i]));
  return peak;
}

describe("the Rust strip in wasm", () => {
  const dsp = instantiateDsp(bytes);

  it("switches through the effect catalog and resets optional bands", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    for (const { id } of FX_KINDS) {
      strip.setEffect(
        id,
        1,
        selectFx(id).param,
        fxControls(id).map((k) => k.defaultValue),
      );
      strip.settle(1);
      const block = sine(500, 128);
      strip.process(block, block.slice());
      expect(block.every(Number.isFinite), id).toBe(true);
    }
    strip.setEffect("graphic", 1, 0.5, [0, 0, 0, -12]);
    expect(peakAfter(strip, 500)).toBeLessThan(0.15);
    strip.setEffect("graphic", 1, 0.5);
    expect(peakAfter(strip, 500)).toBeCloseTo(0.5, 1);
    strip.dispose();
  });

  it("passes a flat strip through at unity", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    expect(peakAfter(strip, 1000)).toBeCloseTo(0.5, 1);
    expect(strip.peak(0)).toBeGreaterThan(0.4);
    strip.dispose();
  });

  it("kills the bass and leaves the top alone", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    strip.setEq([0, 0, 0], [false, false, true]);
    expect(peakAfter(strip, 60)).toBeLessThan(0.005);
    expect(peakAfter(strip, 8000)).toBeCloseTo(0.5, 1);
    strip.setEq([0, 0, 0], [false, false, false]);
    expect(peakAfter(strip, 60)).toBeCloseTo(0.5, 1);
    strip.dispose();
  });

  it("sweeps the filter closed on a high tone", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    strip.setFilter(-0.8);
    expect(peakAfter(strip, 8000)).toBeLessThan(0.02);
    strip.setFilter(0);
    expect(peakAfter(strip, 8000)).toBeCloseTo(0.5, 1);
    strip.dispose();
  });

  it("keeps working after an effect grows the wasm memory", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    strip.setEffect("reverb", 0, 0.5);
    expect(peakAfter(strip, 1000)).toBeCloseTo(0.5, 1);
    strip.setEffect(null, 0, 0);
    expect(peakAfter(strip, 1000)).toBeCloseTo(0.5, 1);
    strip.dispose();
  });

  it("sends the cue pre-fader", () => {
    const strip = new DspStrip(dsp, RATE);
    strip.setCross(1);
    strip.setFader(0);
    strip.setCueSend(true);
    strip.settle(1);
    const left = new Float32Array(128).fill(0.5);
    const right = new Float32Array(128).fill(0.5);
    const cue: [Float32Array, Float32Array] = [
      new Float32Array(128),
      new Float32Array(128),
    ];
    strip.process(left, right, cue);
    expect(left.every((v) => v === 0)).toBe(true);
    expect(Math.abs(cue[0][127])).toBeGreaterThan(0.1);
    strip.dispose();
  });

  it("maps effect kinds to the wasm codes", () => {
    expect(fxCode("echo")).toBe(0);
    expect(fxCode("crush")).toBe(5);
    expect(fxCode(null)).toBe(-1);
  });
});
