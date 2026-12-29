import { describe, expect, it } from "vitest";
import { localPointIn, visualDelta } from "./pointer";

describe("pointer geometry in a rotated screen", () => {
  it("passes movements through when nothing is rotated", () => {
    expect(visualDelta(false, 10, -4)).toEqual({ dx: 10, dy: -4 });
  });
  it("turns a downward drag into a rightward one when rotated", () => {
    expect(visualDelta(true, 0, 10)).toEqual({ dx: 10, dy: 0 });
    expect(visualDelta(true, 10, 0)).toEqual({ dx: 0, dy: -10 });
  });
  it("maps a point into the element's own axes", () => {
    // A 100 × 40 waveform drawn rotated occupies a 40 × 100 device box.
    const rect = { left: 50, top: 200, right: 90, width: 40, height: 100 };
    const start = localPointIn(rect, 80, 200, true);
    expect(start.width).toBe(100);
    expect(start.height).toBe(40);
    expect(start.x).toBe(0);
    expect(start.y).toBe(10);
    const end = localPointIn(rect, 60, 300, true);
    expect(end.x).toBe(100);
    expect(end.y).toBe(30);
    const flat = localPointIn({ left: 50, top: 200, right: 150, width: 100, height: 40 }, 75, 210, false);
    expect(flat).toEqual({ x: 25, y: 10, width: 100, height: 40 });
  });
});
