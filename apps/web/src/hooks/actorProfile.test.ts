import { afterEach, expect, it, vi } from "vitest";
import { encodeEq, syncActorSettings } from "../../../shared/actorProfile";
import { flatMixerSettings } from "../atoms/djConsole";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("restores the PDS selection and both decks without echoing, then batches only changed public fields", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", { getItem: () => "token" });
  const mixer = flatMixerSettings();
  const djEq = encodeEq(mixer);
  djEq.a.eq[1] = -251;
  djEq.b.kills[2] = true;
  const fetch = vi.fn(async () => Response.json({ theme: "dark", djEq }));
  vi.stubGlobal("fetch", fetch);
  let theme = "default";
  let changed = () => {};
  const stop = syncActorSettings(
    "/test",
    {
      theme: () => theme,
      select(id) {
        theme = id;
        changed();
      },
      subscribe(fn) {
        changed = fn;
        return () => {};
      },
      dj: {
        mixer: () => mixer,
        key: () => "device:private",
        restore(eq) {
          Object.assign(mixer.a, eq.a);
          Object.assign(mixer.b, eq.b);
          changed();
        },
      },
    },
    async () => () => "light",
  );
  await vi.advanceTimersByTimeAsync(2000);
  expect(theme).toBe("dark");
  expect(mixer.a.eq[1]).toBe(-0.251);
  expect(mixer.b.kills[2]).toBe(true);
  mixer.master = 0.5;
  changed();
  await vi.advanceTimersByTimeAsync(1500);
  expect(fetch).toHaveBeenCalledTimes(1);
  theme = "light";
  changed();
  mixer.b.eq[0] = 0.7;
  changed();
  await vi.advanceTimersByTimeAsync(1100);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenLastCalledWith(
    "/test",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ theme: "light", djEq: encodeEq(mixer) }),
    }),
  );
  theme = "other";
  changed();
  stop();
  await vi.advanceTimersByTimeAsync(1100);
  expect(fetch).toHaveBeenCalledTimes(2);
});
