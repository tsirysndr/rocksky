import { atom } from "jotai";
import {
  counterpartId,
  initialThemeId,
  rememberTheme,
  resolveTheme,
} from "../themes";

type ThemeState = {
  themeId: string;
  /// Derived from the theme's base; kept because charts and a few pages pick
  /// colours by it.
  darkMode: boolean;
};

function state(themeId: string): ThemeState {
  return { themeId, darkMode: resolveTheme(themeId).base === "dark" };
}

const baseThemeAtom = atom<ThemeState>(state(initialThemeId()));

export const themeAtom = atom((get) => get(baseThemeAtom));

/// Selects a theme by id and remembers it.
export const selectThemeAtom = atom(null, (_get, set, themeId: string) => {
  const theme = resolveTheme(themeId);
  rememberTheme(theme);
  set(baseThemeAtom, state(theme.id));
});

/// Flips between light and dark, landing on the last theme used of that base.
export const toggleDarkAtom = atom(null, (get, set) => {
  const current = resolveTheme(get(baseThemeAtom).themeId);
  const next = resolveTheme(counterpartId(current));
  rememberTheme(next);
  set(baseThemeAtom, state(next.id));
});
