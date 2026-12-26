// Signalling for a remote DJ session: how the console's WebRTC offer reaches
// a playerd and its answer comes back. Two routes exist. A playerd on this
// machine answers a plain HTTP POST on its loopback port. Any other device
// is reached through the Rocksky relay: `dj.offer` / `dj.ice` go out as
// commands to the device, and its replies arrive as `dj.signal` frames.

export interface Signaller {
  /** Whether candidates trickle (relay) or the offer must be complete (HTTP). */
  trickle: boolean;
  offer(session: string, sdp: string): Promise<string>;
  ice?(session: string, candidate: RTCIceCandidateInit): void;
  onIce?(
    session: string,
    handler: (c: RTCIceCandidateInit) => void,
  ): () => void;
  close?(session: string): void;
}

export const LOOPBACK_DJ_URL = "http://127.0.0.1:18200";

export async function discoverLoopback(
  base = LOOPBACK_DJ_URL,
  timeoutMs = 1200,
): Promise<{ name: string } | null> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/dj`, { signal: abort.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { name?: string };
    return { name: body.name ?? "playerd" };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function httpSignaller(base = LOOPBACK_DJ_URL): Signaller {
  return {
    trickle: false,
    async offer(session, sdp) {
      const res = await fetch(`${base}/dj/offer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session, sdp }),
      });
      if (!res.ok) throw new Error(`playerd refused the offer (${res.status})`);
      const body = (await res.json()) as { sdp: string };
      return body.sdp;
    },
  };
}

interface RelayLink {
  command(action: string, target: string | undefined, args: unknown): void;
}

type SignalFrame = {
  deviceId: string;
  action: string;
  payload: unknown;
};

let relay: RelayLink | null = null;
const answers = new Map<string, (sdp: string | Error) => void>();
const iceHandlers = new Map<string, Set<(c: RTCIceCandidateInit) => void>>();

/** The miniplayer owns the relay socket and lends it to the DJ console here. */
export function registerDjRelay(link: RelayLink | null) {
  relay = link;
}

/** Feed every `custom` frame from the relay here; non-DJ frames are ignored. */
export function dispatchDjSignal(frame: SignalFrame) {
  if (frame.action !== "dj.signal") return;
  const p = frame.payload as {
    session?: string;
    kind?: string;
    sdp?: string;
    candidate?: RTCIceCandidateInit;
    message?: string;
  } | null;
  if (!p?.session) return;
  if (p.kind === "answer" && p.sdp) answers.get(p.session)?.(p.sdp);
  else if (p.kind === "error")
    answers.get(p.session)?.(new Error(p.message || "The player refused."));
  else if (p.kind === "ice" && p.candidate)
    for (const h of iceHandlers.get(p.session) ?? []) h(p.candidate);
}

export function relaySignaller(deviceId: string, timeoutMs = 12000): Signaller {
  const send = (action: string, args: unknown) => {
    if (!relay) throw new Error("The player connection is offline.");
    relay.command(action, deviceId, args);
  };
  return {
    trickle: true,
    offer(session, sdp) {
      return new Promise<string>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          answers.delete(session);
          reject(new Error("The player did not answer."));
        }, timeoutMs);
        answers.set(session, (result) => {
          window.clearTimeout(timer);
          answers.delete(session);
          if (result instanceof Error) reject(result);
          else resolve(result);
        });
        try {
          send("dj.offer", { session, sdp });
        } catch (e) {
          window.clearTimeout(timer);
          answers.delete(session);
          reject(e);
        }
      });
    },
    ice(session, candidate) {
      try {
        send("dj.ice", { session, candidate });
      } catch {
        // The socket dropped; the connection will time out on its own.
      }
    },
    onIce(session, handler) {
      let set = iceHandlers.get(session);
      if (!set) {
        set = new Set();
        iceHandlers.set(session, set);
      }
      set.add(handler);
      return () => {
        set?.delete(handler);
        if (set?.size === 0) iceHandlers.delete(session);
      };
    },
    close(session) {
      try {
        send("dj.close", { session });
      } catch {
        // Already offline.
      }
    },
  };
}
