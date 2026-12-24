import { atom } from "jotai";
import {
  allThemes,
  counterpartId,
  initialThemeId,
  loadCustomThemes,
  rememberTheme,
  resolveTheme,
  storeCustomThemes,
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

/// The themes created in this browser.
const baseCustomThemesAtom = atom<Theme[]>(loadCustomThemes());

export const customThemesAtom = atom((get) => get(baseCustomThemesAtom));

function apply(set: (value: ThemeState) => void, theme: Theme): Theme {
  rememberTheme(theme);
  set(state(theme.id));
  return theme;
}

/// Selects a theme by id and remembers it.
export const selectThemeAtom = atom(null, (_get, set, themeId: string) => {
  apply((v) => set(baseThemeAtom, v), resolveTheme(themeId));
});

/// Flips between light and dark, landing on the last theme used of that base.
export const toggleDarkAtom = atom(null, (get, set) => {
  const current = resolveTheme(get(baseThemeAtom).themeId);
  apply((v) => set(baseThemeAtom, v), resolveTheme(counterpartId(current)));
});

/// Steps through every theme in order; returns the theme landed on.
export const cycleThemeAtom = atom(null, (get, set, direction: 1 | -1) => {
  const themes = allThemes();
  const index = themes.findIndex((t) => t.id === get(baseThemeAtom).themeId);
  const next = themes[(index + direction + themes.length) % themes.length];
  return apply((v) => set(baseThemeAtom, v), next);
});

/// Any theme other than the current one.
export const randomThemeAtom = atom(null, (get, set) => {
  const current = get(baseThemeAtom).themeId;
  const others = allThemes().filter((t) => t.id !== current);
  const next = others[Math.floor(Math.random() * others.length)];
  return apply((v) => set(baseThemeAtom, v), next);
});

/// Replaces the whole custom list (what the account record holds) without
/// changing the selection.
export const replaceCustomThemesAtom = atom(
  null,
  (_get, set, themes: Theme[]) => {
    storeCustomThemes(themes);
    set(baseCustomThemesAtom, themes);
  },
);

/// Adds or replaces a custom theme and makes it the current one.
export const saveCustomThemeAtom = atom(null, (get, set, theme: Theme) => {
  const others = get(baseCustomThemesAtom).filter((t) => t.id !== theme.id);
  const themes = [...others, theme];
  storeCustomThemes(themes);
  set(baseCustomThemesAtom, themes);
  apply((v) => set(baseThemeAtom, v), theme);
});

/// Removes a custom theme; if it was selected, falls back to the stock theme
/// of the same base.
export const deleteCustomThemeAtom = atom(null, (get, set, id: string) => {
  const current = get(baseCustomThemesAtom);
  const removed = current.find((t) => t.id === id);
  const themes = current.filter((t) => t.id !== id);
  storeCustomThemes(themes);
  set(baseCustomThemesAtom, themes);
  if (removed && get(baseThemeAtom).themeId === id) {
    const fallback = removed.base === "dark" ? "rocksky-dark" : "rocksky-light";
    apply((v) => set(baseThemeAtom, v), resolveTheme(fallback));
  }
});
