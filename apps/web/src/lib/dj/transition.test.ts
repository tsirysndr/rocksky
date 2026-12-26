import { describe, expect, it } from "vitest";
import {
  atPhraseBoundary,
  planTransition,
  secondsToPhrase,
} from "./transition";

describe("transition planning", () => {
  it("blends long with a bass swap when key and tempo agree", () => {
    const plan = planTransition(
      { key: "Am", bpm: 126 },
      { key: "Em", bpm: 128 },
      60,
    );
    expect(plan).toEqual({ seconds: 24, sync: true, bassSwap: true });
  });

  it("fades shorter, still in sync, when only the tempo agrees", () => {
    const plan = planTransition(
      { key: "Am", bpm: 126 },
      { key: "F#m", bpm: 128 },
      60,
    );
    expect(plan).toEqual({ seconds: 12, sync: true, bassSwap: false });
  });

  it("cuts quickly, without stretching, when the tempos are far apart", () => {
    const plan = planTransition(
      { key: "Am", bpm: 126 },
      { key: "Am", bpm: 150 },
      60,
    );
    expect(plan).toEqual({ seconds: 6, sync: false, bassSwap: false });
  });

  it("never plans more than the time left and never under two seconds", () => {
    expect(
      planTransition({ key: "Am", bpm: 126 }, { key: "Am", bpm: 126 }, 10)
        .seconds,
    ).toBe(10);
    expect(
      planTransition({ key: "Am", bpm: 126 }, { key: "Am", bpm: 126 }, 0)
        .seconds,
    ).toBe(2);
  });

  it("knows where the 16-beat phrase lines fall", () => {
    const beat = 60 / 120;
    expect(atPhraseBoundary(0.25 + 16 * beat, 120, 0.25)).toBe(true);
    expect(atPhraseBoundary(0.25 + 16 * beat + 0.1, 120, 0.25)).toBe(true);
    expect(atPhraseBoundary(0.25 + 8 * beat, 120, 0.25)).toBe(false);
    expect(secondsToPhrase(0.25 + 8 * beat, 120, 0.25)).toBeCloseTo(8 * beat);
    expect(atPhraseBoundary(5, null, 0)).toBe(true);
  });
});
