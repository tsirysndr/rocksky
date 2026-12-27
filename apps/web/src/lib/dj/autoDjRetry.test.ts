import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type DeckId,
  type DeckState,
  DjEngine,
  type DjTrack,
  LOAD_RETRY_MS,
} from "./engine";
import type { RemoteDjSession } from "./remote";

const track = (id: string): DjTrack => ({
  id,
  title: id,
  artist: "a",
  art: null,
  duration: 100,
  url: `https://x/${id}`,
});

type Sent = { t: string; deck?: string; track?: { id: string } };

class FakeSession {
  connected = true;
  name = "pi";
  sent: Sent[] = [];
  positions: Record<string, number> = { a: 0, b: 0 };
  send(msg: Sent) {
    this.sent.push(msg);
  }
  sendRt(msg: Sent) {
    this.sent.push(msg);
  }
  position(deck: string) {
    return this.positions[deck] ?? 0;
  }
  levels() {
    return [0, 0];
  }
  masterLevels() {
    return [0, 0];
  }
  assume() {
    return undefined;
  }
}

type Access = {
  autoDjTick(): void;
  emit(): void;
};

const loads = (s: FakeSession) =>
  s.sent
    .filter((m) => m.t === "load")
    .map((m) => `${m.deck}:${m.track?.id ?? ""}`);

function setup() {
  const e = new DjEngine();
  const session = new FakeSession();
  e.remote = session as unknown as RemoteDjSession;
  e.state = {
    ...e.state,
    queue: [track("1"), track("2"), track("3")],
    queueIndex: 0,
    autoDj: true,
  };
  const patchDeck = (id: DeckId, patch: Partial<DeckState>) => {
    e.state = {
      ...e.state,
      decks: { ...e.state.decks, [id]: { ...e.state.decks[id], ...patch } },
    };
    (e as unknown as Access).emit();
  };
  const tick = () => (e as unknown as Access).autoDjTick();
  const fail = (id: DeckId) =>
    patchDeck(id, { loading: false, error: "Couldn't load: HTTP 503" });
  return { e, session, patchDeck, tick, fail };
}

describe("a programmed track that will not load", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      setInterval: () => 0,
      clearInterval: () => undefined,
      setTimeout,
      clearTimeout,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is asked for again twice, then left out while the set carries on", async () => {
    const { e, session, patchDeck, tick, fail } = setup();
    patchDeck("a", { track: track("1"), playing: true, duration: 100 });
    patchDeck("b", {
      track: track("2"),
      loading: false,
      error: "Couldn't load",
    });
    session.positions.a = 50;

    tick();
    expect(loads(session)).toEqual([]);

    vi.advanceTimersByTime(LOAD_RETRY_MS);
    tick();
    expect(loads(session)).toEqual(["b:2"]);
    fail("b");

    vi.advanceTimersByTime(LOAD_RETRY_MS - 1);
    tick();
    expect(loads(session)).toEqual(["b:2"]);
    vi.advanceTimersByTime(1);
    tick();
    expect(loads(session)).toEqual(["b:2", "b:2"]);
    fail("b");

    vi.advanceTimersByTime(LOAD_RETRY_MS);
    tick();
    expect(e.nextIndex()).toBe(2);
    tick();
    expect(loads(session)).toEqual(["b:2", "b:2", "b:3"]);
  });

  it("does not keep the air silent when it fails at the end of the track", async () => {
    const { e, session, patchDeck, tick, fail } = setup();
    patchDeck("a", { track: track("1"), playing: false, duration: 100 });
    session.positions.a = 100;

    e.onDeckEnded("a");
    await vi.advanceTimersByTimeAsync(0);
    expect(loads(session)).toEqual(["b:2"]);
    patchDeck("b", { track: track("2") });
    fail("b");
    await vi.advanceTimersByTimeAsync(0);

    tick();
    expect(loads(session)).toEqual(["b:2"]);
    await vi.advanceTimersByTimeAsync(LOAD_RETRY_MS);
    tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(loads(session)).toEqual(["b:2", "b:2"]);
    fail("b");
    await vi.advanceTimersByTimeAsync(LOAD_RETRY_MS);
    tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(loads(session)).toEqual(["b:2", "b:2", "b:2"]);
    fail("b");
    await vi.advanceTimersByTimeAsync(LOAD_RETRY_MS);
    tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(loads(session)).toEqual(["b:2", "b:2", "b:2", "a:3"]);
    expect(e.nextIndex()).toBe(2);
  });

  it("is passed over by nextIndex but the rest of the programme stays", () => {
    const { e, patchDeck, tick, fail } = setup();
    patchDeck("a", { track: track("1"), playing: true, duration: 100 });
    patchDeck("b", { track: track("2") });
    fail("b");
    tick();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(LOAD_RETRY_MS);
      tick();
      fail("b");
    }
    expect(e.state.queue.map((t) => t.id)).toEqual(["1", "2", "3"]);
    expect(e.nextIndex()).toBe(2);
    e.setQueue([track("2"), track("4")], 0);
    expect(e.nextIndex()).toBe(0);
  });
});
