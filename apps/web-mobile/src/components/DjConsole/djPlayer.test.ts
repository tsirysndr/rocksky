import { type DjState, dj } from "@rocksky/dj-engine/engine";
import { describe, expect, it } from "vitest";
import { freeDeck, leadDeck } from "./djPlayer";

const track = (id: string) => ({
  id,
  title: id,
  artist: "",
  art: null,
  duration: 200,
  url: "",
});

function state(patch: {
  a?: Partial<DjState["decks"]["a"]>;
  b?: Partial<DjState["decks"]["b"]>;
  crossfader?: number;
}): DjState {
  const base = dj.state;
  return {
    ...base,
    decks: {
      a: { ...base.decks.a, ...patch.a },
      b: { ...base.decks.b, ...patch.b },
    },
    mixer: { ...base.mixer, crossfader: patch.crossfader ?? 0.5 },
  };
}

describe("Rocksky DJ as a player", () => {
  it("has no lead deck until something is loaded", () => {
    expect(leadDeck(state({}))).toBeNull();
  });

  it("leads with the playing deck the crossfader favours", () => {
    const both = state({
      a: { track: track("x"), playing: true },
      b: { track: track("y"), playing: true },
      crossfader: 0.9,
    });
    expect(leadDeck(both)).toBe("b");
    expect(
      leadDeck({ ...both, mixer: { ...both.mixer, crossfader: 0.1 } }),
    ).toBe("a");
  });

  it("falls back to the most recently loaded deck when nothing plays", () => {
    const s = state({
      a: { track: track("x"), loadedAt: 10 },
      b: { track: track("y"), loadedAt: 20 },
    });
    expect(leadDeck(s)).toBe("b");
  });

  it("puts a new track on an empty deck, then on the one that is not on air", () => {
    expect(freeDeck(state({}))).toBe("a");
    expect(freeDeck(state({ a: { track: track("x") } }))).toBe("b");
    expect(
      freeDeck(
        state({
          a: { track: track("x"), playing: true },
          b: { track: track("y") },
        }),
      ),
    ).toBe("b");
    expect(
      freeDeck(
        state({
          a: { track: track("x") },
          b: { track: track("y"), playing: true },
        }),
      ),
    ).toBe("a");
    expect(
      freeDeck(
        state({
          a: { track: track("x"), playing: true },
          b: { track: track("y"), playing: true },
          crossfader: 0.1,
        }),
      ),
    ).toBe("b");
  });
});
