import dns from "node:dns";
import { consola } from "consola";
import { Agent, setGlobalDispatcher } from "undici";

// Logins are sparse, so by the next PAR the socket to bsky.social is gone
// (undici drops idle sockets after 4s) and each login paid DNS + TCP + TLS from
// a box where that alone measured 0.3–0.8s. The timeouts bound the PAR/token
// calls, which the OAuth SDK otherwise leaves open-ended.
const KEEP_ALIVE_MS = 60e3;
const CONNECT_TIMEOUT_MS = 5e3;
const HEADERS_TIMEOUT_MS = 60e3;
const DNS_TTL_MS = 5 * 60e3;

export type Address = { address: string; family: number };
type LookupOptions = { family?: number | string; hints?: number; all?: boolean };
type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address?: string | Address[],
  family?: number,
) => void;
export type Resolver = (
  hostname: string,
  options: LookupOptions & { all: true },
  callback: (err: NodeJS.ErrnoException | null, addresses?: Address[]) => void,
) => void;

/**
 * `net.connect`-compatible lookup that remembers answers for `ttl`. Node calls
 * it with `all: true` when it races address families itself and with a single
 * expected address otherwise, so both reply shapes are handled.
 */
export function createCachedLookup(
  resolve: Resolver = dns.lookup as unknown as Resolver,
  ttl = DNS_TTL_MS,
  now: () => number = Date.now,
) {
  const cache = new Map<string, { addresses: Address[]; expires: number }>();
  return (hostname: string, options: LookupOptions, callback: LookupCallback) => {
    const reply = (addresses: Address[]) => {
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    };
    const key = `${hostname}|${options.family ?? 0}`;
    const hit = cache.get(key);
    if (hit && hit.expires > now()) return reply(hit.addresses);
    resolve(hostname, { ...options, all: true }, (err, addresses) => {
      if (err || !addresses?.length) {
        return callback(
          err ??
            Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
              code: "ENOTFOUND",
            }),
        );
      }
      cache.set(key, { addresses, expires: now() + ttl });
      reply(addresses);
    });
  };
}

let installed = false;

/** Makes every `fetch` in the process reuse connections and cached DNS. */
export function installOutboundAgent(): void {
  if (installed) return;
  installed = true;
  // Node's fetch and the `undici` package only agree on the dispatcher protocol
  // within a major version; the package is pinned to the one Node 24 bundles.
  const bundled = process.versions.undici ?? "";
  if (!bundled.startsWith("7.")) {
    consola.warn(
      `[outbound] node bundles undici ${bundled || "?"}; keeping its default agent`,
    );
    return;
  }
  setGlobalDispatcher(
    new Agent({
      keepAliveTimeout: KEEP_ALIVE_MS,
      keepAliveMaxTimeout: 10 * KEEP_ALIVE_MS,
      headersTimeout: HEADERS_TIMEOUT_MS,
      connect: { timeout: CONNECT_TIMEOUT_MS, lookup: createCachedLookup() },
    }),
  );
}
