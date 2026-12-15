import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { env } from "lib/env";
import { createWatchers } from "./watchers";

// `GET /now-playing/stream?did=`: the profile bar's two sources as one event
// stream. The watcher re-reads the HTTP endpoints, so the stream can never
// drift from what GET /now-playing and GET /spotify/currently-playing answer.
const POLL_MS = 3000;
const HEARTBEAT_MS = 25_000;
const READ_TIMEOUT_MS = 8000;

const base = `http://127.0.0.1:${env.PORT}`;

async function read(path: string, did: string): Promise<unknown> {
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

export async function snapshot(did: string): Promise<string> {
  const [remote, spotify] = await Promise.all([
    read("/now-playing", did),
    read("/spotify/currently-playing", did),
  ]);
  return JSON.stringify({ remote, spotify });
}

const watchers = createWatchers(snapshot, POLL_MS);
const app = new Hono();

app.get("/stream", (c) => {
  const did = c.req.query("did");
  if (!did) {
    c.status(400);
    return c.text("Missing did");
  }
  return streamSSE(c, async (stream) => {
    let closed = false;
    let unsubscribe = () => {};
    const close = () => {
      if (closed) return;
      closed = true;
      unsubscribe();
    };
    unsubscribe = watchers.subscribe(did, (json) => {
      stream.writeSSE({ event: "now-playing", data: json }).catch(close);
    });
    stream.onAbort(close);
    // Heartbeat so intermediary proxies don't drop an idle connection.
    while (!closed) {
      await stream.sleep(HEARTBEAT_MS);
      if (closed) break;
      try {
        await stream.writeSSE({ event: "ping", data: "" });
      } catch {
        close();
      }
    }
  });
});

export default app;
