// Mirrors apps/api/src/nowplaying/sse.ts: one watcher per profile, shared by
// every viewer of it, re-reads the HTTP endpoints every 3s and pushes only
// changes, so the stream can never drift from what GET /now-playing and
// GET /spotify/currently-playing answer.
const POLL_MS = 3000;
const READ_TIMEOUT_MS = 8000;

const watchers = new Map();

async function read(base, path, did) {
  try {
    const res = await fetch(`${base}${path}?did=${encodeURIComponent(did)}`, {
      // The Spotify route is rate limited per client; a profile's watcher is one.
      headers: { "x-forwarded-for": `now-playing-stream/${did}` },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

async function snapshot(base, did) {
  const [remote, spotify] = await Promise.all([
    read(base, "/now-playing", did),
    read(base, "/spotify/currently-playing", did),
  ]);
  return JSON.stringify({ remote, spotify });
}

async function tick(base, did) {
  const watcher = watchers.get(did);
  if (!watcher || watcher.busy) return;
  watcher.busy = true;
  try {
    const next = await snapshot(base, did);
    // The last viewer may have left while the read was in flight.
    const current = watchers.get(did);
    if (!current || current.last === next) return;
    current.last = next;
    for (const listener of current.listeners) listener(next);
  } finally {
    watcher.busy = false;
  }
}

// Returns the unsubscribe thunk, which is also the `Effect Unit` PureScript runs.
export const subscribeImpl = (base, did, listener) => {
  let watcher = watchers.get(did);
  if (!watcher) {
    watcher = { listeners: new Set(), last: null, busy: false, timer: null };
    watcher.timer = setInterval(() => tick(base, did), POLL_MS);
    watchers.set(did, watcher);
    tick(base, did);
  }
  watcher.listeners.add(listener);
  if (watcher.last !== null) listener(watcher.last);
  return () => {
    watcher.listeners.delete(listener);
    if (watcher.listeners.size === 0) {
      clearInterval(watcher.timer);
      watchers.delete(did);
    }
  };
};
