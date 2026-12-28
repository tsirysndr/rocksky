import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFeedInfiniteQuery, useScrobbleInfiniteQuery } from "./useFeed";

const mocks = vi.hoisted(() => ({
  client: null as unknown as QueryClient,
  observers: [] as InfiniteQueryObserver[],
  getFeed: vi.fn(),
  getScrobbles: vi.fn(),
}));
vi.mock("../api/feed", () => ({
  getFeed: mocks.getFeed,
  getScrobbles: mocks.getScrobbles,
  getFeedGenerators: vi.fn(),
}));
vi.mock("@tanstack/react-query", async (original) => {
  const actual = await original<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useInfiniteQuery: (options: ConstructorParameters<typeof InfiniteQueryObserver>[1]) => {
      const observer = new actual.InfiniteQueryObserver(mocks.client, options);
      mocks.observers.push(observer as InfiniteQueryObserver);
      return observer.getCurrentResult();
    },
  };
});

const observe = () => {
  const observer = mocks.observers[mocks.observers.length - 1];
  const unsubscribe = observer.subscribe(() => {});
  return { result: () => observer.getCurrentResult(), unsubscribe };
};

beforeEach(() => {
  mocks.client = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
  });
  mocks.observers = [];
});
afterEach(() => {
  mocks.client.clear();
  vi.clearAllMocks();
});

describe("feed queries under a flaky network", () => {
  it("retries a failed page and ends with data, not an empty feed", async () => {
    mocks.getFeed
      .mockRejectedValueOnce(new Error("timed out"))
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce({ songs: [{ id: "1" }], cursor: "c" });
    useFeedInfiniteQuery("at://feed", 20);
    const { result, unsubscribe } = observe();
    await vi.waitFor(() => expect(result().status).toBe("success"));
    expect(mocks.getFeed).toHaveBeenCalledTimes(3);
    expect(result().data?.pages[0]).toEqual({ feed: [{ id: "1" }], nextCursor: "c" });
    expect(mocks.getFeed.mock.calls[0][3]).toBeInstanceOf(AbortSignal);
    unsubscribe();
  });

  it("reports an error after the retries instead of a successful empty page", async () => {
    mocks.getFeed.mockRejectedValue(new Error("offline"));
    useFeedInfiniteQuery("at://feed", 20);
    const { result, unsubscribe } = observe();
    await vi.waitFor(() => expect(result().status).toBe("error"));
    expect(result().data).toBeUndefined();
    expect(mocks.getFeed).toHaveBeenCalledTimes(4);
    unsubscribe();
  });

  it("does not load the following feed while another feed is shown", async () => {
    useScrobbleInfiniteQuery("did:plc:me", true, 20, false);
    const { result, unsubscribe } = observe();
    expect(result().fetchStatus).toBe("idle");
    expect(mocks.getScrobbles).not.toHaveBeenCalled();
    unsubscribe();
  });
});
