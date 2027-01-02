import { setTimeout as wait } from "node:timers/promises";

const paths = new Set([
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-authorization-server",
]);
const temporary = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

function retryDelay(response) {
  const header = response.headers.get("retry-after");
  if (!header) return response.status === 429 ? null : 300;
  const ms = /^\d+$/.test(header)
    ? Number(header) * 1000
    : Date.parse(header) - Date.now();
  return Number.isFinite(ms) && ms <= 1500 ? Math.max(300, ms) : null;
}

// The OAuth SDK supplies a Request and validates the returned document. Never
// synthesize metadata or replay PAR, token exchanges or authenticated writes.
export function withDiscoveryRetry(fetch) {
  return async (input, init = undefined) => {
    if (!(input instanceof Request) || init || input.method !== "GET") {
      return fetch(input, init);
    }
    const { protocol, host, pathname } = new URL(input.url);
    if (protocol !== "https:" || !paths.has(pathname)) return fetch(input);

    const { signal } = input;
    for (let attempt = 1; ; attempt++) {
      signal.throwIfAborted();
      const timeout = AbortSignal.timeout(6000);
      let response;
      let failure;
      let error;
      let delay = null;
      try {
        response = await fetch(
          new Request(input, {
            signal: AbortSignal.any([signal, timeout]),
            redirect: "manual",
          }),
        );
        if (response.status === 200) return response;
        failure = response.status;
        if ([408, 429, 500, 502, 503, 504].includes(response.status)) {
          delay = retryDelay(response);
        }
      } catch (err) {
        signal.throwIfAborted();
        error = err;
        const code = err?.cause?.code ?? err?.code;
        failure = timeout.aborted
          ? "timeout"
          : temporary.has(code)
            ? code
            : "fetch_error";
        if (timeout.aborted || temporary.has(code)) delay = 300;
      }
      const retry = attempt === 1 && delay != null;
      console.warn("OAuth discovery failed", {
        host,
        pathname,
        attempt,
        failure,
        retry,
      });
      if (!retry) {
        if (!response) throw error;
        return response;
      }
      await response?.body?.cancel().catch(() => {});
      await wait(delay, undefined, { signal });
    }
  };
}
