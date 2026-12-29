import {
  actorEndpoint,
  syncActorSettings,
} from "../../../apps/shared/actorProfile";
import { API_URL } from "../consts";
import {
  djEngineAtom,
  djEngineKey,
  djMixerByEngineAtom,
  djMixerSettingsAtom,
} from "../atoms/djConsole";
import { restoreProfileEq, settingsFor } from "../lib/dj/persist";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useEffect, useRef } from "react";
import {
  fromRecord,
  getThemeSettings,
  putThemeSettings,
  toRecord,
} from "../api/theme-settings";
import { profileAtom } from "../atoms/profile";
import {
  customThemesAtom,
  replaceCustomThemesAtom,
  selectThemeAtom,
  themeAtom,
} from "../atoms/theme";
import { findTheme, type Theme } from "../themes";

// Keeps the account's theme settings and this browser in step.
//
// Custom palettes stay in the theme service. The public PDS record holds
// the selection, falling back to the account setting on older profiles.

const DEBOUNCE_MS = 600;

type Snapshot = { currentTheme: string; themes: string };

function snapshot(themeId: string, themes: Theme[]): Snapshot {
  return {
    currentTheme: themeId,
    themes: JSON.stringify(themes.map(toRecord)),
  };
}

function same(a: Snapshot | null, b: Snapshot): boolean {
  return !!a && a.currentTheme === b.currentTheme && a.themes === b.themes;
}

export function useThemeSync() {
  const store = useStore();
  const profile = useAtomValue(profileAtom);
  const { themeId } = useAtomValue(themeAtom);
  const customThemes = useAtomValue(customThemesAtom);
  const select = useSetAtom(selectThemeAtom);
  const replace = useSetAtom(replaceCustomThemesAtom);

  // What the record held the last time we read or wrote it; null until the
  // first load, during which nothing is written.
  const synced = useRef<Snapshot | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const did = profile?.did ?? null;

  // The selection and themes at load time are read inside, not reacted to.
  // biome-ignore lint/correctness/useExhaustiveDependencies: load-time reads only
  useEffect(() => {
    synced.current = null;
    if (!did) return;
    return syncActorSettings(
      actorEndpoint(API_URL, did),
      {
        theme: () => store.get(themeAtom).themeId,
        select: (id) => {
          if (findTheme(id)) select(id);
        },
        dj: {
          key: () => djEngineKey(store.get(djEngineAtom)),
          mixer: () =>
            settingsFor(
              djEngineKey(store.get(djEngineAtom)),
              store.get(djMixerByEngineAtom),
              store.get(djMixerSettingsAtom),
            ),
          restore: restoreProfileEq,
        },
        subscribe: (changed) => {
          const offs = [
            store.sub(themeAtom, changed),
            store.sub(djEngineAtom, changed),
            store.sub(djMixerByEngineAtom, changed),
          ];
          return () => offs.forEach((off) => off());
        },
      },
      async () => {
        const remote = await getThemeSettings();
        return () => {
          if (!remote) {
            synced.current = { currentTheme: "", themes: "" };
            return undefined;
          }
          const themes = remote.themes.map(fromRecord);
          replace(themes);
          synced.current = snapshot(remote.currentTheme ?? themeId, themes);
          return remote.currentTheme;
        };
      },
    );
  }, [did, replace, select, store]);

  useEffect(() => {
    if (!did || !synced.current) return;
    const next = snapshot(themeId, customThemes);
    if (same(synced.current, next)) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        await putThemeSettings({
          currentTheme: themeId,
          themes: customThemes.map(toRecord),
        });
        synced.current = next;
      } catch (e) {
        console.warn("[themes] could not save the account's theme settings", e);
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer.current);
  }, [did, themeId, customThemes]);
}
