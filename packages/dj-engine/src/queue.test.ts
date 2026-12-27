import { describe, expect, it } from "vitest";
import { DjEngine, type DjTrack } from "./engine";

const track = (id: string): DjTrack => ({
  id,
  title: id,
  artist: "a",
  art: null,
  duration: 100,
  url: `https://x/${id}`,
});

describe("the Auto DJ programme", () => {
  it("advances through the queue", () => {
    const e = new DjEngine();
    e.state = { ...e.state, queue: [track("1"), track("2")], queueIndex: 0 };
    expect(e.nextIndex()).toBe(1);
    expect(e.hasNext()).toBe(true);
  });

  it("wraps to the first entry when Auto DJ is on", () => {
    const e = new DjEngine();
    e.state = {
      ...e.state,
      queue: [track("1"), track("2"), track("3")],
      queueIndex: 2,
      autoDj: true,
    };
    expect(e.nextIndex()).toBe(0);
    expect(e.hasNext()).toBe(true);
  });

  it("stops at the end when Auto DJ is off", () => {
    const e = new DjEngine();
    e.state = {
      ...e.state,
      queue: [track("1"), track("2")],
      queueIndex: 1,
      autoDj: false,
    };
    expect(e.nextIndex()).toBeNull();
    expect(e.hasNext()).toBe(false);
  });

  it("has nothing to play from an empty programme", () => {
    const e = new DjEngine();
    e.state = { ...e.state, queue: [], queueIndex: -1, autoDj: true };
    expect(e.nextIndex()).toBeNull();
  });
});
