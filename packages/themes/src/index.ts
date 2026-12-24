import { findTheme } from "./custom";
import {
  PRESETS,
  ROCKSKY_DARK_ID,
  ROCKSKY_LIGHT_ID,
  findPreset,
  type Theme,
  type ThemeBase,
} from "./presets";
import { TOKENS } from "./tokens";

export * from "./css";
export * from "./luminance";
export * from "./custom";
export * from "./presets";
export * from "./tokens";

const THEME_KEY = "theme";
const LAST_KEY: Record<ThemeBase, string> = {
  dark: "theme:lastDark",
  light: "theme:lastLight",
};
const DEFAULT_ID: Record<ThemeBase, string> = {
  dark: ROCKSKY_DARK_ID,
  light: ROCKSKY_LIGHT_ID,
};

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the choice lasts for the session only.
  }
}

/// The theme to start with. Accounts that only ever used the old dark-mode
/// switch keep what they had.
export function initialThemeId(): string {
  const stored = read(THEME_KEY);
  if (stored && findTheme(stored)) return stored;
  const legacy = read("darkMode");
  return legacy === "false" ? ROCKSKY_LIGHT_ID : ROCKSKY_DARK_ID;
}

export function resolveTheme(id: string): Theme {
  return findTheme(id) ?? findPreset(ROCKSKY_DARK_ID)!;
}

export function rememberTheme(theme: Theme) {
  write(THEME_KEY, theme.id);
  write(LAST_KEY[theme.base], theme.id);
  // Kept in step for anything that still reads the old flag.
  write("darkMode", theme.base === "dark" ? "true" : "false");
}

/// The theme a light/dark flip lands on: the last one used of that base.
export function counterpartId(current: Theme): string {
  const base: ThemeBase = current.base === "dark" ? "light" : "dark";
  const last = read(LAST_KEY[base]);
  return last && findTheme(last)?.base === base ? last : DEFAULT_ID[base];
}

export function presetsByBase(base: ThemeBase): Theme[] {
  return PRESETS.filter((t) => t.base === base);
}

/// Writes the theme onto <html>: the variables inline (they beat the
/// stylesheet's :root and .dark blocks), the `.dark` class for the few
/// selectors that still key on it, `color-scheme` for native widgets, and the
/// browser chrome colour.
export function applyTheme(theme: Theme) {
  const html = document.documentElement;
  // No per-element transitions during the swap (see index.css), and a forced
  // style flush so every dependent value is recomputed in one pass.
  html.classList.add("theme-switching");
  for (const token of TOKENS) {
    html.style.setProperty(token, theme.colors[token]);
  }
  html.dataset.theme = theme.id;
  // The class lives on <html> only. The stylesheet's `.dark` block declares the
  // same variables, so on #root it would shadow the inline values above for
  // everything inside the app and every dark theme would look like the stock
  // one.
  html.classList.toggle("dark", theme.base === "dark");
  document.getElementById("root")?.classList.remove("dark");
  html.style.colorScheme = theme.base;

  const background = theme.colors["--color-background"];
  let meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = background;
  // html/body sit outside #root and show through on overscroll.
  html.style.backgroundColor = background;
  document.body.style.backgroundColor = background;

  void html.offsetWidth;
  // Two frames: the first paints the new colours, the second re-enables the
  // transitions so nothing animates from a half-applied state.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => html.classList.remove("theme-switching"));
  });
}
