import { consola } from "consola";

// One watcher per profile, shared by every viewer of it: re-reads a snapshot
// on a fixed cadence and pushes only changes. Kept free of any environment
// access so the registry can be exercised on its own.
export type Snapshot = (did: string) => Promise<string>;

type Watcher = {
  listeners: Set<(json: string) => void>;
  last: string | null;
  busy: boolean;
  timer: ReturnType<typeof setInterval>;
};

export function createWatchers(snapshot: Snapshot, pollMs: number) {
  const watchers = new Map<string, Watcher>();

  const tick = async (did: string) => {
    const watcher = watchers.get(did);
    if (!watcher || watcher.busy) return;
    watcher.busy = true;
    try {
      const next = await snapshot(did);
      // The last viewer may have left while the read was in flight.
      const current = watchers.get(did);
      if (!current || current.last === next) return;
      current.last = next;
      for (const listener of current.listeners) listener(next);
    } catch (err) {
      consola.warn("now-playing stream read failed", err);
    } finally {
      watcher.busy = false;
    }
  };

  return {
    subscribe(did: string, listener: (json: string) => void): () => void {
      let watcher = watchers.get(did);
      if (!watcher) {
        watcher = {
          listeners: new Set(),
          last: null,
          busy: false,
          timer: setInterval(() => void tick(did), pollMs),
        };
        watchers.set(did, watcher);
        void tick(did);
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
    },
    size: () => watchers.size,
  };
}
