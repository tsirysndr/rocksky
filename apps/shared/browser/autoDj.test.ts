import { describe, expect, it } from "vitest";
import {
  NEAR_ENOUGH,
  autoDjOrder,
  keyDistance,
  tempoDistance,
  transitionCost,
} from "./autoDj";
import { parseKey } from "./musicKey";

const k = (s: string) => parseKey(s);

describe("Auto DJ ordering", () => {
  it("rates keys by the Camelot wheel", () => {
    expect(keyDistance(k("Am"), k("Am"))).toBe(0);
    expect(keyDistance(k("Am"), k("Em"))).toBe(1);
    expect(keyDistance(k("Am"), k("Dm"))).toBe(1);
    expect(keyDistance(k("Am"), k("C"))).toBe(1);
    expect(keyDistance(k("Am"), k("F#m"))).toBe(3);
    expect(keyDistance(k("Am"), null)).toBe(2);
  });

  it("matches tempos across half and double time", () => {
    expect(tempoDistance(128, 128)).toBe(0);
    expect(tempoDistance(128, 64)).toBe(0);
    expect(tempoDistance(128, 256)).toBe(0);
    expect(tempoDistance(128, 134)).toBeCloseTo(0.047, 2);
    expect(tempoDistance(128, null)).toBe(0.08);
  });

  it("prefers a key-compatible track at the same tempo", () => {
    const from = { key: "Am", bpm: 128 };
    expect(transitionCost(from, { key: "Em", bpm: 128 })).toBeLessThan(
      transitionCost(from, { key: "F#m", bpm: 128 }),
    );
    expect(transitionCost(from, { key: "Am", bpm: 130 })).toBeLessThan(
      transitionCost(from, { key: "Am", bpm: 150 }),
    );
  });

  it("chains a set so every step mixes, taking the best when the dice say so", () => {
    const tracks = [
      { id: 1, key: "Am", bpm: 126 },
      { id: 2, key: "F#m", bpm: 140 },
      { id: 3, key: "Em", bpm: 127 },
      { id: 4, key: "C#m", bpm: 139 },
      { id: 5, key: "Bm", bpm: 128 },
    ];
    const lowest = () => 0;
    expect(autoDjOrder(tracks, 0, lowest).map((t) => t.id)).toEqual([
      1, 3, 5, 2, 4,
    ]);
  });

  it("starts from the picked track and leaves tiny lists alone", () => {
    const tracks = [
      { id: 1, key: "Am", bpm: 126 },
      { id: 2, key: "F#m", bpm: 140 },
      { id: 3, key: "Em", bpm: 127 },
    ];
    expect(autoDjOrder(tracks, 1, () => 0).map((t) => t.id)).toEqual([2, 3, 1]);
    expect(autoDjOrder(tracks.slice(0, 2)).map((t) => t.id)).toEqual([1, 2]);
  });

  it("gives a different but still mixable set each time", () => {
    const tracks = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      key: ["Am", "Em", "Bm", "Dm", "C", "G"][i % 6],
      bpm: 124 + (i % 4),
    }));
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const runs = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const order = autoDjOrder(tracks, undefined, random);
      runs.add(order.map((t) => t.id).join(","));
      for (let k = 1; k < order.length; k++) {
        const best = Math.min(
          ...order.slice(k).map((t) => transitionCost(order[k - 1], t)),
        );
        expect(transitionCost(order[k - 1], order[k])).toBeLessThanOrEqual(
          best + NEAR_ENOUGH + 1e-9,
        );
      }
    }
    expect(runs.size).toBeGreaterThan(1);
  });
});
