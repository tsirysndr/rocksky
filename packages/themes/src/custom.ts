// Custom themes live in this browser's localStorage, next to the selection.
// They are full `Theme` objects, so everything that works with a preset works
// with them unchanged.

import { PRESETS, contrastText, findPreset, type Theme } from "./presets";
import { TOKENS, type TokenValues } from "./tokens";

const CUSTOM_KEY = "customThemes";

export const CUSTOM_PREFIX = "custom-";

export function isCustomId(id: string): boolean {
  return id.startsWith(CUSTOM_PREFIX);
}

export function newCustomId(): string {
  return `${CUSTOM_PREFIX}${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function isTheme(value: unknown): value is Theme {
  if (!value || typeof value !== "object") return false;
  const t = value as Partial<Theme>;
  return (
    typeof t.id === "string" &&
    typeof t.name === "string" &&
    (t.base === "dark" || t.base === "light") &&
    !!t.colors &&
    typeof t.colors === "object"
  );
}

/// Fills any token a stored theme lacks (added after it was saved) from the
/// stock theme of the same base, so old saves keep rendering completely.
export function completeTheme(theme: Theme): Theme {
  const fallback = findPreset(
    theme.base === "dark" ? "rocksky-dark" : "rocksky-light",
  )!;
  const colors = {} as TokenValues;
  for (const token of TOKENS) {
    colors[token] = theme.colors[token] ?? fallback.colors[token];
  }
  // Themes saved before this token existed get an icon colour that reads on
  // their own avatar background rather than the stock theme's.
  if (!theme.colors["--color-on-avatar"]) {
    colors["--color-on-avatar"] = contrastText(colors["--color-avatar-background"]);
  }
  return { ...theme, colors };
}

export function loadCustomThemes(): Theme[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTheme).map(completeTheme);
  } catch {
    return [];
  }
}

export function storeCustomThemes(themes: Theme[]) {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(themes));
  } catch {
    // Storage full or blocked: the list still lives in memory for the session.
  }
}

export function allThemes(): Theme[] {
  return [...PRESETS, ...loadCustomThemes()];
}

export function findTheme(id: string): Theme | undefined {
  return findPreset(id) ?? loadCustomThemes().find((t) => t.id === id);
}
