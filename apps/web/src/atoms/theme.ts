import { atom } from "jotai";
import {
  PRESETS,
  counterpartId,
  initialThemeId,
  rememberTheme,
  resolveTheme,
  type Theme,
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

function apply(set: (value: ThemeState) => void, theme: Theme): Theme {
  rememberTheme(theme);
  set(state(theme.id));
  return theme;
}

/// Steps through every preset in order; returns the theme landed on.
export const cycleThemeAtom = atom(null, (get, set, direction: 1 | -1) => {
  const index = PRESETS.findIndex((t) => t.id === get(baseThemeAtom).themeId);
  const next = PRESETS[(index + direction + PRESETS.length) % PRESETS.length];
  return apply((v) => set(baseThemeAtom, v), next);
});

/// Any preset other than the current one.
export const randomThemeAtom = atom(null, (get, set) => {
  const current = get(baseThemeAtom).themeId;
  const others = PRESETS.filter((t) => t.id !== current);
  const next = others[Math.floor(Math.random() * others.length)];
  return apply((v) => set(baseThemeAtom, v), next);
});
