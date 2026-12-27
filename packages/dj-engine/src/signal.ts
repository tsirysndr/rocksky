// Signalling for a remote DJ session: how the console's WebRTC offer reaches
// an engine and its answer comes back. Two routes exist. A playerd on this
// machine answers a plain HTTP POST on its loopback port. Any other device
// is reached through the Rocksky relay: `dj.offer` / `dj.ice` go out as
// commands to the device, and its replies arrive as `dj.signal` frames.
//
// The same relay route lets this browser serve as an engine for another
// console on the account: offers addressed to this client are answered by
// a DjHost around the local engine, and the host announces itself so other
// consoles can list it.

import { dj } from "./engine";
import { DjHost, hostLabel, RtcAnswerer } from "./host";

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
  signal(action: string, payload?: unknown): void;
  readonly deviceId: string | null;
}

/** Another browser on the account offering its DJ engine. */
export interface DjHostEntry {
  deviceId: string;
  name: string;
  ready: boolean;
  seenAt: number;
}

const ANNOUNCE_INTERVAL_MS = 5000;
const HOST_STALE_MS = 16000;

// Every tab of a browser profile registers its own relay device, so a
// console would otherwise list its sibling tabs on the same machine as
// engines. Announcements carry a per-profile id and a console drops its own.
let browserId: string | null = null;
function ownBrowserId(): string {
  if (browserId) return browserId;
  try {
    const stored = localStorage.getItem("dj:browser-id");
    if (stored) return (browserId = stored);
    const fresh = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem("dj:browser-id", fresh);
    return (browserId = fresh);
  } catch {
    return (browserId = Math.random().toString(36).slice(2));
  }
}

type SignalFrame = {
  deviceId: string;
  action: string;
  payload: unknown;
};

let relay: RelayLink | null = null;
const answers = new Map<string, (sdp: string | Error) => void>();
const iceHandlers = new Map<string, Set<(c: RTCIceCandidateInit) => void>>();

let host: DjHost | null = null;
let answerer: RtcAnswerer | null = null;
let announceTimer: number | null = null;

const hosts = new Map<string, DjHostEntry>();
const hostListeners = new Set<() => void>();
let hostsSnapshot: DjHostEntry[] = [];

function refreshHosts() {
  const now = Date.now();
  for (const [id, h] of hosts)
    if (now - h.seenAt > HOST_STALE_MS) hosts.delete(id);
  hostsSnapshot = [...hosts.values()].sort((x, y) =>
    x.name.localeCompare(y.name),
  );
  for (const fn of hostListeners) fn();
}

/** Browsers on the account whose DJ console can be driven from here. */
export const djHosts = {
  subscribe(fn: () => void) {
    hostListeners.add(fn);
    return () => {
      hostListeners.delete(fn);
    };
  },
  getSnapshot: () => hostsSnapshot,
};

function announce() {
  if (!relay || !host) return;
  relay.signal("dj.signal", {
    session: "",
    kind: "present",
    name: host.name,
    ready: host.available,
    browser: ownBrowserId(),
  });
}

/** The miniplayer owns the relay socket and lends it to the DJ console here. */
export function registerDjRelay(link: RelayLink | null) {
  relay = link;
  if (announceTimer !== null) window.clearInterval(announceTimer);
  announceTimer = null;
  if (!link) {
    answerer = null;
    host?.closeAll();
    host = null;
    return;
  }
  host = new DjHost(dj, hostLabel());
  answerer = new RtcAnswerer(host, {
    signal: (payload) => relay?.signal("dj.signal", payload),
  });
  announceTimer = window.setInterval(() => {
    announce();
    refreshHosts();
  }, ANNOUNCE_INTERVAL_MS);
}

/** Commands relayed to this client: another console asking for its engine. */
export function dispatchDjCommand(cmd: { action: string; args: unknown }) {
  if (!cmd.action.startsWith("dj.")) return;
  const a = (cmd.args ?? {}) as {
    session?: string;
    sdp?: string;
    candidate?: RTCIceCandidateInit;
  };
  if (cmd.action === "dj.probe") {
    announce();
    return;
  }
  if (!answerer || !a.session) return;
  if (cmd.action === "dj.offer" && a.sdp) void answerer.offer(a.session, a.sdp);
  else if (cmd.action === "dj.ice" && a.candidate)
    void answerer.ice(a.session, a.candidate);
  else if (cmd.action === "dj.close") answerer.close(a.session);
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
    name?: string;
    ready?: boolean;
    browser?: string;
  } | null;
  if (!p) return;
  if (p.kind === "present") {
    if (!frame.deviceId) return;
    if (frame.deviceId === relay?.deviceId || p.browser === ownBrowserId())
      return;
    hosts.set(frame.deviceId, {
      deviceId: frame.deviceId,
      name: p.name || "Browser",
      ready: !!p.ready,
      seenAt: Date.now(),
    });
    refreshHosts();
    return;
  }
  if (!p.session) return;
  if (p.kind === "answer" && p.sdp) answers.get(p.session)?.(p.sdp);
  else if (p.kind === "error")
    answers.get(p.session)?.(new Error(p.message || "The player refused."));
  else if (p.kind === "ice" && p.candidate)
    for (const h of iceHandlers.get(p.session) ?? []) h(p.candidate);
}

/** Asks every client on the account to announce its DJ engine right now. */
export function probeDjHosts() {
  try {
    relay?.command("dj.probe", undefined, {});
  } catch {
    // Offline; the periodic announcements will fill the list later.
  }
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
