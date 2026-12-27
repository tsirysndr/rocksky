import { describe, expect, it } from "vitest";
import {
  atPhraseBoundary,
  planTransition,
  secondsToPhrase,
  syncPitch,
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

  it("syncs across half and double time without a stretch", () => {
    expect(syncPitch(140, 70)).toBeCloseTo(0, 5);
    expect(syncPitch(64, 128)).toBeCloseTo(0, 5);
    expect(syncPitch(128, 60)).toBeCloseTo(6.667, 2);
    expect(syncPitch(126, 128)).toBeCloseTo(-1.5625, 3);
    expect(
      planTransition({ key: "Am", bpm: 140 }, { key: "Am", bpm: 70 }, 60),
    ).toEqual({ seconds: 24, sync: true, bassSwap: true });
  });

  it("will not stretch a track more than six percent to sync it", () => {
    expect(
      planTransition({ key: "Am", bpm: 126 }, { key: "Am", bpm: 136 }, 60),
    ).toEqual({ seconds: 6, sync: false, bassSwap: false });
    expect(
      planTransition({ key: "Am", bpm: 126 }, { key: "Am", bpm: 133 }, 60).sync,
    ).toBe(true);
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
