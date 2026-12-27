import { describe, expect, it } from "vitest";
import { backoffMs, FETCH_ATTEMPTS, fetchAudio } from "./fetchAudio";

const body = new Uint8Array([1, 2, 3, 4]);

const ok = () =>
  new Response(body.slice(), {
    status: 200,
    headers: { "content-type": "audio/wav" },
  });

const status = (code: number) => new Response(null, { status: code });

function harness(answers: Array<Response | Error>) {
  const calls: number[] = [];
  const waits: number[] = [];
  const fetcher = async () => {
    calls.push(Date.now());
    const next = answers.shift();
    if (!next) throw new Error("no more answers");
    if (next instanceof Error) throw next;
    return next;
  };
  const wait = async (ms: number) => {
    waits.push(ms);
  };
  return { calls, waits, options: { fetcher, wait } };
}

describe("fetchAudio", () => {
  it("returns the body and content type on the first good answer", async () => {
    const h = harness([ok()]);
    const got = await fetchAudio("u", new AbortController().signal, h.options);
    expect(new Uint8Array(got.bytes)).toEqual(body);
    expect(got.contentType).toBe("audio/wav");
    expect(h.waits).toEqual([]);
  });

  it("rides out dropped requests and server hiccups with growing pauses", async () => {
    const h = harness([
      new TypeError("Failed to fetch"),
      status(503),
      status(429),
      ok(),
    ]);
    const got = await fetchAudio("u", new AbortController().signal, h.options);
    expect(new Uint8Array(got.bytes)).toEqual(body);
    expect(h.calls).toHaveLength(4);
    expect(h.waits).toEqual([500, 1000, 2000]);
  });

  it("does not retry a definite answer", async () => {
    const h = harness([status(404), ok()]);
    await expect(
      fetchAudio("u", new AbortController().signal, h.options),
    ).rejects.toThrow("HTTP 404");
    expect(h.calls).toHaveLength(1);
  });

  it("gives up after the last attempt", async () => {
    const h = harness(
      Array.from({ length: FETCH_ATTEMPTS }, () => new TypeError("offline")),
    );
    await expect(
      fetchAudio("u", new AbortController().signal, h.options),
    ).rejects.toThrow("offline");
    expect(h.calls).toHaveLength(FETCH_ATTEMPTS);
    expect(h.waits).toHaveLength(FETCH_ATTEMPTS - 1);
  });

  it("stops at once when the caller aborts", async () => {
    const controller = new AbortController();
    const h = harness([new TypeError("offline"), ok()]);
    const wait = async () => {
      controller.abort();
    };
    await expect(
      fetchAudio("u", controller.signal, { ...h.options, wait }),
    ).rejects.toThrow();
    expect(h.calls).toHaveLength(1);
  });

  it("abandons a body that goes quiet and tries again", async () => {
    let served = 0;
    const fetcher = async (_u: string, init: { signal: AbortSignal }) => {
      served += 1;
      if (served > 1) return ok();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([9]));
          init.signal.addEventListener("abort", () =>
            controller.error(new DOMException("aborted", "AbortError")),
          );
        },
      });
      return new Response(stream, { status: 200 });
    };
    const waits: number[] = [];
    const got = await fetchAudio("u", new AbortController().signal, {
      fetcher,
      wait: async (ms) => {
        waits.push(ms);
      },
      stallMs: 20,
    });
    expect(served).toBe(2);
    expect(waits).toEqual([500]);
    expect(new Uint8Array(got.bytes)).toEqual(body);
  });

  it("caps the pause between attempts", () => {
    expect(backoffMs(1)).toBe(500);
    expect(backoffMs(4)).toBe(4000);
    expect(backoffMs(6)).toBe(8000);
    expect(backoffMs(20)).toBe(8000);
  });
});
