export const FETCH_ATTEMPTS = 6;
export const STALL_MS = 20_000;
const FIRST_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8_000;

export type FetchedAudio = { bytes: ArrayBuffer; contentType: string | null };

type Fetcher = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<Response>;
type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

export type FetchOptions = {
  fetcher?: Fetcher;
  wait?: Wait;
  stallMs?: number;
};

export const backoffMs = (attempt: number) =>
  Math.min(MAX_BACKOFF_MS, FIRST_BACKOFF_MS * 2 ** (attempt - 1));

const transientStatus = (status: number) =>
  status >= 500 || status === 408 || status === 429;

const sleep: Wait = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

class Stalled extends Error {
  constructor() {
    super("the download stalled");
  }
}

/**
 * Reads the body in chunks so a connection that goes quiet is noticed:
 * when nothing arrives for `stallMs` the attempt is abandoned.
 */
async function readBody(
  res: Response,
  attempt: AbortController,
  stallMs: number,
): Promise<ArrayBuffer> {
  if (!res.body) return res.arrayBuffer();
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  let stalled = false;
  for (;;) {
    const timer = setTimeout(() => {
      stalled = true;
      attempt.abort();
    }, stallMs);
    let step: Awaited<ReturnType<typeof reader.read>>;
    try {
      step = await reader.read();
    } catch (cause) {
      if (stalled) throw new Stalled();
      throw cause;
    } finally {
      clearTimeout(timer);
    }
    if (step.done) break;
    parts.push(step.value);
    size += step.value.byteLength;
  }
  const buffer = new ArrayBuffer(size);
  const out = new Uint8Array(buffer);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return buffer;
}

/**
 * Downloads a track for a deck the way a flaky link demands: the request is
 * tried again with growing pauses when the network drops it, when it stalls
 * or when the server answers with something that may pass (5xx, 408, 429).
 * A definite answer such as 404 fails straight away, and the caller's signal
 * cancels everything.
 */
export async function fetchAudio(
  url: string,
  signal: AbortSignal,
  options: FetchOptions = {},
): Promise<FetchedAudio> {
  const fetcher = options.fetcher ?? ((u, init) => fetch(u, init));
  const wait = options.wait ?? sleep;
  const stallMs = options.stallMs ?? STALL_MS;
  for (let attempt = 1; ; attempt++) {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    const last = attempt >= FETCH_ATTEMPTS;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const res = await fetcher(url, { signal: controller.signal });
      if (!res.ok) {
        if (last || !transientStatus(res.status))
          throw new Error(`HTTP ${res.status}`);
        await wait(backoffMs(attempt), signal);
        continue;
      }
      const bytes = await readBody(res, controller, stallMs);
      return { bytes, contentType: res.headers.get("content-type") };
    } catch (cause) {
      if (signal.aborted || last) throw cause;
      if (cause instanceof Error && cause.message.startsWith("HTTP "))
        throw cause;
      await wait(backoffMs(attempt), signal);
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
}
