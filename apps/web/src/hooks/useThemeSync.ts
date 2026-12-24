import { DURATION, useSnackbar } from "baseui/snackbar";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef } from "react";
import {
  fromRecord,
  getThemeSettings,
  isScopeError,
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

// Keeps the account's theme record and this browser in step.
//
// On sign-in the record wins: its custom themes replace the local list and
// its current theme is selected. A browser that has themes but no record yet
// uploads them once. After that every change made here (selecting, cycling,
// saving or deleting a theme) is written back, debounced, so another device
// opening the app picks it up. Writes are skipped while nothing changed since
// the last one, which is what stops the record and the atoms echoing.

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
  const profile = useAtomValue(profileAtom);
  const { themeId } = useAtomValue(themeAtom);
  const customThemes = useAtomValue(customThemesAtom);
  const select = useSetAtom(selectThemeAtom);
  const replace = useSetAtom(replaceCustomThemesAtom);
  const { enqueue } = useSnackbar();

  // What the record held the last time we read or wrote it; null until the
  // first load, during which nothing is written.
  const synced = useRef<Snapshot | null>(null);
  const warned = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const did = profile?.did ?? null;

  // The selection and themes at load time are read inside, not reacted to.
  // biome-ignore lint/correctness/useExhaustiveDependencies: load-time reads only
  useEffect(() => {
    synced.current = null;
    if (!did) return;
    let cancelled = false;
    (async () => {
      try {
        const remote = await getThemeSettings();
        if (cancelled) return;
        if (remote) {
          const themes = remote.themes.map(fromRecord);
          replace(themes);
          const current = remote.currentTheme;
          if (current && findTheme(current)) select(current);
          synced.current = snapshot(current ?? themeId, themes);
        } else {
          // First device: whatever is here becomes the record.
          synced.current = { currentTheme: "", themes: "" };
        }
      } catch (e) {
        console.warn("[themes] could not load the account's theme settings", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [did, replace, select]);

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
        if (isScopeError(e) && !warned.current) {
          warned.current = true;
          enqueue(
            {
              message:
                "Themes stay on this browser until you sign in again, which lets Rocksky save them to your account.",
            },
            DURATION.long,
          );
        } else if (!isScopeError(e)) {
          console.warn(
            "[themes] could not save the account's theme settings",
            e,
          );
        }
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer.current);
  }, [did, themeId, customThemes, enqueue]);
}
