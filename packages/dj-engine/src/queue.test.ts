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

  it("lists a track once however often it is queued", () => {
    const e = new DjEngine();
    e.state = { ...e.state, queue: [track("1"), track("2")], queueIndex: 0 };
    e.enqueueLast([track("2"), track("3"), track("3")]);
    expect(e.state.queue.map((t) => t.id)).toEqual(["1", "2", "3"]);
    e.enqueueNext([track("3"), track("4")]);
    expect(e.state.queue.map((t) => t.id)).toEqual(["1", "4", "2", "3"]);
    e.enqueueNext([track("1")]);
    expect(e.state.queue.map((t) => t.id)).toEqual(["1", "4", "2", "3"]);
  });

  it("keeps the first copy when a programme is set with duplicates", () => {
    const e = new DjEngine();
    const gone: number[] = [];
    e.goTo = async (index: number) => {
      gone.push(index);
      return true;
    };
    e.setQueue([track("1"), track("2"), track("1"), track("3")], 2);
    expect(e.state.queue.map((t) => t.id)).toEqual(["1", "2", "3"]);
    expect(gone).toEqual([0]);
  });

  it("has nothing to play from an empty programme", () => {
    const e = new DjEngine();
    e.state = { ...e.state, queue: [], queueIndex: -1, autoDj: true };
    expect(e.nextIndex()).toBeNull();
  });

  it("never follows the entry on air with itself", () => {
    const e = new DjEngine();
    e.state = { ...e.state, queue: [track("1")], queueIndex: 0, autoDj: true };
    expect(e.nextIndex()).toBeNull();
    expect(e.hasNext()).toBe(false);
    e.state = {
      ...e.state,
      queue: [track("1"), track("2")],
      queueIndex: 1,
      autoDj: true,
    };
    expect(e.nextIndex()).toBe(0);
  });

  it("leaves a track that is already on air where it is", async () => {
    const e = new DjEngine();
    const loads: string[] = [];
    const decks = (e as unknown as { decks: Record<string, Deck> }).decks;
    for (const id of ["a", "b"]) {
      decks[id].load = async (t: DjTrack) => {
        loads.push(`${id}:${t.id}`);
      };
    }
    e.state = {
      ...e.state,
      queue: [track("1"), track("2")],
      queueIndex: -1,
      decks: {
        ...e.state.decks,
        a: { ...e.state.decks.a, track: track("1"), playing: true, fader: 1 },
      },
    };
    expect(await e.goTo(0, 0)).toBe(true);
    expect(loads).toEqual([]);
    expect(e.state.queueIndex).toBe(0);
  });
});

type Deck = { load(t: DjTrack): Promise<void> };
