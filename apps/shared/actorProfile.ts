import {
  profileSchema,
  type ActorProfile,
  type ChannelEq,
  type DjEq,
  type Station,
} from "@rocksky/actor-profile/schema.mjs";

export const actorEndpoint = (api: string, did: string) =>
  api + "/actor-profile/" + encodeURIComponent(did);

export async function loadActor(endpoint: string, signal?: AbortSignal) {
  const res = await fetch(endpoint, { signal });
  if (!res.ok) throw new Error("Could not load Rocksky profile.");
  return profileSchema.parse(await res.json());
}

export class ProfileError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Patch = Omit<ActorProfile, "liveRadio"> & { liveRadio?: Station | null };

export async function saveActor(endpoint: string, patch: Patch) {
  const res = await fetch(endpoint, {
    method: "PUT",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + localStorage.getItem("token"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(patch),
  });
  const result = await res.json();
  if (!res.ok)
    throw new ProfileError(
      res.status,
      result.error || "Couldn’t save profile.",
    );
  return profileSchema.parse(result);
}

// AT Protocol records use integers. Keep sub-percent MIDI precision without
// publishing other mixer state, device IDs or the DJ programme.
function scale(channel: ChannelEq, fn: (v: number) => number): ChannelEq {
  const [high, mid, low] = channel.eq;
  return { eq: [fn(high), fn(mid), fn(low)], kills: [...channel.kills] };
}

export function encodeEq(mixer: DjEq): DjEq {
  const pack = (v: number) => Math.round(v * 1000);
  return { a: scale(mixer.a, pack), b: scale(mixer.b, pack) };
}

export function decodeEq(stored: DjEq): DjEq {
  const unpack = (v: number) => v / 1000;
  return { a: scale(stored.a, unpack), b: scale(stored.b, unpack) };
}

type SettingsSource = {
  theme: () => string;
  select: (id: string) => void;
  subscribe: (changed: () => void) => () => void;
  dj?: {
    key: () => string;
    mixer: () => DjEq;
    restore: (eq: DjEq) => void;
  };
};

// Start observing before the two reads settle, so a slow PDS can't undo a
// theme choice or a knob change made during sign-in.
export function syncActorSettings(
  endpoint: string,
  source: SettingsSource,
  loadThemes: () => Promise<() => string | undefined>,
) {
  const dj = source.dj;
  let theme = source.theme();
  let engine = dj?.key();
  let eq = dj && encodeEq(dj.mixer());
  let pending: Patch = {};
  let stopped = false;
  let loading = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writes = Promise.resolve();

  function schedule() {
    if (loading || !Object.keys(pending).length) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const patch = pending;
      pending = {};
      writes = writes.then(async () => {
        if (stopped) return;
        try {
          await saveActor(endpoint, patch);
        } catch (error) {
          console.warn("[profile] could not save settings to PDS", error);
        }
      });
    }, 1000);
  }

  const changed = () => {
    const nextTheme = source.theme();
    if (theme !== nextTheme) {
      theme = nextTheme;
      pending.theme = theme;
    }
    if (dj) {
      const next = encodeEq(dj.mixer());
      if (engine === dj.key() && JSON.stringify(next) !== JSON.stringify(eq))
        pending.djEq = next;
      engine = dj.key();
      eq = next;
    }
    schedule();
  };
  const off = source.subscribe(changed);
  const initialEngine = engine;
  void Promise.allSettled([loadThemes(), loadActor(endpoint)]).then(
    ([account, record]) => {
      if (stopped) return;
      const fallback =
        account.status === "fulfilled" ? account.value() : undefined;
      const actor = record.status === "fulfilled" ? record.value : undefined;
      // Set the baselines before applying settings so the subscriptions don't
      // echo a remote update back to the PDS.
      if (!pending.theme) {
        const saved = actor?.theme ?? fallback;
        if (saved) {
          theme = saved;
          source.select(saved);
          theme = source.theme();
          if (theme !== saved && fallback) {
            theme = fallback;
            source.select(fallback);
            theme = source.theme();
          }
        }
      }
      if (dj && actor?.djEq && !pending.djEq && initialEngine === engine) {
        eq = actor.djEq;
        dj.restore(decodeEq(eq));
        eq = encodeEq(dj.mixer());
      }
      loading = false;
      schedule();
    },
  );
  return () => {
    stopped = true;
    off();
    clearTimeout(timer);
  };
}
