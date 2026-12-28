import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFeed, getScrobbles } from "./feed";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/rocksky", () => ({ rocksky: () => ({ get: mocks.get }) }));

beforeEach(() => mocks.get.mockReset());

describe("getFeed", () => {
  it("unwraps the scrobbles and forwards the abort signal", async () => {
    const { signal } = new AbortController();
    mocks.get.mockResolvedValue({
      feed: [{ scrobble: { id: "1" } }, { scrobble: { id: "2" } }],
      cursor: "next",
    });
    await expect(getFeed("at://feed", 20, "prev", signal)).resolves.toEqual({
      songs: [{ id: "1" }, { id: "2" }],
      cursor: "next",
    });
    expect(mocks.get).toHaveBeenCalledWith(
      "app.rocksky.feed.getFeed",
      { feed: "at://feed", limit: 20, cursor: "prev" },
      { signal },
    );
  });

  it("fails instead of answering with an empty feed", async () => {
    mocks.get.mockRejectedValueOnce(new Error("upstream 502"));
    await expect(getFeed("at://feed")).rejects.toThrow("upstream 502");
  });
});

describe("getScrobbles", () => {
  it("returns the scrobbles and forwards the abort signal", async () => {
    const { signal } = new AbortController();
    mocks.get.mockResolvedValue({ scrobbles: [{ id: "s" }] });
    await expect(getScrobbles("did", true, 40, 20, signal)).resolves.toEqual({
      scrobbles: [{ id: "s" }],
    });
    expect(mocks.get).toHaveBeenCalledWith(
      "app.rocksky.scrobble.getScrobbles",
      { did: "did", following: true, limit: 20, offset: 40 },
      { signal },
    );
  });

  it("treats a missing list as empty but a failure as a failure", async () => {
    mocks.get.mockResolvedValueOnce({});
    await expect(getScrobbles("did")).resolves.toEqual({ scrobbles: [] });
    mocks.get.mockRejectedValueOnce(new Error("timed out"));
    await expect(getScrobbles("did")).rejects.toThrow("timed out");
  });
});
