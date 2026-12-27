import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteDjSession } from "./remote";
import type { Signaller } from "./signal";

const signaller: Signaller = { trickle: false, offer: async () => "" };

type Steerable = {
  steer(deck: "a" | "b", f: Record<string, unknown>): void;
};

const frame = (pos: number, at: number, playing = true, rate = 1) => ({
  pos,
  at,
  playing,
  rate,
  levels: [0, 0],
});

describe("the remote playhead", () => {
  let now = 0;
  beforeEach(() => {
    now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it("runs smoothly through frames whose positions wobble", () => {
    const s = new RemoteDjSession(signaller);
    const steer = (s as unknown as Steerable).steer.bind(s);
    steer("a", frame(10, 0));
    const seen: number[] = [];
    // Each frame reports a position stale by a random slice of a block.
    const stale = [0.0, 0.08, 0.02, 0.09, 0.01, 0.07, 0.03, 0.06];
    for (let i = 1; i <= stale.length; i++) {
      now = i * 33;
      steer("a", frame(10 + i * 0.033 - stale[i - 1], now));
      seen.push(s.position("a"));
    }
    for (let i = 1; i < seen.length; i++) {
      const step = seen[i] - seen[i - 1];
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.05);
    }
  });

  it("takes a seek at once", () => {
    const s = new RemoteDjSession(signaller);
    const steer = (s as unknown as Steerable).steer.bind(s);
    steer("a", frame(10, 0));
    now = 33;
    steer("a", frame(60, now));
    expect(s.position("a")).toBeCloseTo(60, 3);
    s.assume("a", 5);
    expect(s.position("a")).toBeCloseTo(5, 3);
  });

  it("stands still while paused", () => {
    const s = new RemoteDjSession(signaller);
    const steer = (s as unknown as Steerable).steer.bind(s);
    steer("b", frame(20, 0, false, 0));
    now = 5000;
    expect(s.position("b")).toBe(20);
  });
});
