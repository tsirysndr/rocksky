import type { Token, TokenValues } from "./tokens";

export type ThemeBase = "light" | "dark";

export type Theme = {
  id: string;
  name: string;
  base: ThemeBase;
  colors: TokenValues;
};

/// The handful of colours a palette is defined by; everything else derives.
type Palette = {
  background: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  purple: string;
  blue: string;
  pink: string;
  accent: string;
  success: string;
  danger: string;
  warning: string;
};

function derive(base: ThemeBase, p: Palette): TokenValues {
  const dark = base === "dark";
  return {
    "--color-background": p.background,
    "--color-input-background": p.surface,
    "--color-menu-hover": p.surface2,
    "--color-border": p.border,
    "--color-default-button": `color-mix(in srgb, ${p.text} ${dark ? 6 : 5}%, transparent)`,
    "--color-play-button": dark ? p.primary : p.surface,
    "--color-toggle-track": p.border,
    "--color-skeleton-background": p.surface,
    "--color-skeleton-foreground": p.surface2,
    "--color-text": p.text,
    "--color-text-muted": p.textMuted,
    "--color-placeholder": `color-mix(in srgb, ${p.text} 70%, transparent)`,
    "--color-clear-input": p.text,
    "--color-button-text": dark ? "#000000" : "#ffffff",
    "--color-on-primary": "#ffffff",
    "--color-primary": p.primary,
    "--color-purple": p.purple,
    "--color-blue": p.blue,
    "--color-pink": p.pink,
    "--color-bar": `color-mix(in srgb, ${p.primary} ${dark ? 55 : 10}%, transparent)`,
    "--color-genre": p.accent,
    "--color-avatar-background": p.purple,
    "--color-success": p.success,
    "--color-danger": p.danger,
    "--color-warning": p.warning,
    "--detail-header-text-muted": p.text,
    "--detail-header-text-shadow": dark
      ? "0 2px 3px #000c, 0 4px 14px #000a"
      : `0 1px 2px color-mix(in srgb, ${p.background} 70%, transparent)`,
    "--detail-header-artwork-opacity": "0.2",
  };
}

function theme(
  id: string,
  name: string,
  base: ThemeBase,
  palette: Palette,
  overrides: Partial<Record<Token, string>> = {},
): Theme {
  return { id, name, base, colors: { ...derive(base, palette), ...overrides } };
}

export const ROCKSKY_DARK_ID = "rocksky-dark";
export const ROCKSKY_LIGHT_ID = "rocksky-light";

// The two original themes keep their exact historical values, so switching to
// this system changes nothing for anyone who never opens the picker.
const rockskyDark = theme(
  ROCKSKY_DARK_ID,
  "Rocksky Dark",
  "dark",
  {
    background: "#130825",
    surface: "#221538",
    surface2: "#1f0d3c",
    border: "#310e64",
    text: "oklch(95.07% 0.028 338.58)",
    textMuted: "rgb(191 174 195 / 65%)",
    primary: "#ff2876",
    purple: "oklch(0.5478 0.201 296.07)",
    blue: "oklch(0.789 0.154 211.53)",
    pink: "oklch(0.6372 0.229 346.83)",
    accent: "#00f1f3",
    success: "#4caf50",
    danger: "#ee5555",
    warning: "#ffd700",
  },
  {
    "--color-default-button": "rgba(255, 255, 255, 0.06)",
    "--color-placeholder": "#ffffffb4",
    "--color-clear-input": "#ffffff",
    "--color-bar": "rgb(255, 129, 175)",
    "--color-toggle-track": "#341b5c",
    "--color-skeleton-foreground": "#2b1a4c",
    "--color-avatar-background": "#8d2dffed",
    "--detail-header-text-muted": "#f1e9f5",
  },
);

const rockskyLight = theme(
  ROCKSKY_LIGHT_ID,
  "Rocksky Light",
  "light",
  {
    background: "#ffffff",
    surface: "#f3f3f3",
    surface2: "#f7f7f7",
    border: "#ffffff",
    text: "#000000",
    textMuted: "#42576ca6",
    primary: "#ff2876",
    purple: "oklch(0.5478 0.201 296.07)",
    blue: "oklch(0.789 0.154 211.53)",
    pink: "oklch(0.6372 0.229 346.83)",
    accent: "#3f03fb",
    success: "#4caf50",
    danger: "#ee5555",
    warning: "#f5a623",
  },
  {
    "--color-default-button": "rgba(0, 0, 0, 0.05)",
    "--color-placeholder": "#3b3b3bb4",
    "--color-clear-input": "#000000",
    "--color-bar": "rgba(255, 40, 118, 0.1)",
    "--color-play-button": "#f4f4f4",
    "--color-toggle-track": "#c7b2e9",
    "--color-skeleton-foreground": "#ecebeb",
    "--color-avatar-background": "#8d2dffed",
    "--detail-header-text-muted": "#243245",
    "--detail-header-text-shadow": "0 1px 2px #ffffffb3",
  },
);

export const PRESETS: Theme[] = [
  rockskyDark,
  rockskyLight,
  theme("catppuccin-mocha", "Catppuccin Mocha", "dark", {
    background: "#1e1e2e",
    surface: "#313244",
    surface2: "#45475a",
    border: "#45475a",
    text: "#cdd6f4",
    textMuted: "#a6adc8",
    primary: "#cba6f7",
    purple: "#b4befe",
    blue: "#89b4fa",
    pink: "#f5c2e7",
    accent: "#94e2d5",
    success: "#a6e3a1",
    danger: "#f38ba8",
    warning: "#f9e2af",
  }),
  theme("tokyo-night", "Tokyo Night", "dark", {
    background: "#1a1b26",
    surface: "#24283b",
    surface2: "#292e42",
    border: "#3b4261",
    text: "#c0caf5",
    textMuted: "#7982b4",
    primary: "#bb9af7",
    purple: "#9d7cd8",
    blue: "#7aa2f7",
    pink: "#f7768e",
    accent: "#7dcfff",
    success: "#9ece6a",
    danger: "#f7768e",
    warning: "#e0af68",
  }),
  theme("dracula", "Dracula", "dark", {
    background: "#282a36",
    surface: "#343746",
    surface2: "#44475a",
    border: "#44475a",
    text: "#f8f8f2",
    textMuted: "#8b94c4",
    primary: "#ff79c6",
    purple: "#bd93f9",
    blue: "#8be9fd",
    pink: "#ff79c6",
    accent: "#8be9fd",
    success: "#50fa7b",
    danger: "#ff5555",
    warning: "#f1fa8c",
  }),
  theme("nord", "Nord", "dark", {
    background: "#2e3440",
    surface: "#3b4252",
    surface2: "#434c5e",
    border: "#4c566a",
    text: "#eceff4",
    textMuted: "#aeb8cc",
    primary: "#88c0d0",
    purple: "#b48ead",
    blue: "#81a1c1",
    pink: "#bf616a",
    accent: "#8fbcbb",
    success: "#a3be8c",
    danger: "#bf616a",
    warning: "#ebcb8b",
  }),
  theme("rose-pine", "Rosé Pine", "dark", {
    background: "#191724",
    surface: "#1f1d2e",
    surface2: "#26233a",
    border: "#403d52",
    text: "#e0def4",
    textMuted: "#908caa",
    primary: "#ebbcba",
    purple: "#c4a7e7",
    blue: "#9ccfd8",
    pink: "#eb6f92",
    accent: "#9ccfd8",
    success: "#3e8fb0",
    danger: "#eb6f92",
    warning: "#f6c177",
  }),
  theme("gruvbox-dark", "Gruvbox Dark", "dark", {
    background: "#282828",
    surface: "#3c3836",
    surface2: "#504945",
    border: "#504945",
    text: "#ebdbb2",
    textMuted: "#a89984",
    primary: "#fe8019",
    purple: "#d3869b",
    blue: "#83a598",
    pink: "#d3869b",
    accent: "#8ec07c",
    success: "#b8bb26",
    danger: "#fb4934",
    warning: "#fabd2f",
  }),
  theme("catppuccin-latte", "Catppuccin Latte", "light", {
    background: "#eff1f5",
    surface: "#e6e9ef",
    surface2: "#dce0e8",
    border: "#ccd0da",
    text: "#4c4f69",
    textMuted: "#6c6f85",
    primary: "#8839ef",
    purple: "#7287fd",
    blue: "#1e66f5",
    pink: "#ea76cb",
    accent: "#179299",
    success: "#40a02b",
    danger: "#d20f39",
    warning: "#df8e1d",
  }),
  theme("solarized-light", "Solarized Light", "light", {
    background: "#fdf6e3",
    surface: "#eee8d5",
    surface2: "#e4ddc8",
    border: "#d6cfb9",
    text: "#073642",
    textMuted: "#657b83",
    primary: "#d33682",
    purple: "#6c71c4",
    blue: "#268bd2",
    pink: "#d33682",
    accent: "#2aa198",
    success: "#859900",
    danger: "#dc322f",
    warning: "#b58900",
  }),
  theme("rose-pine-dawn", "Rosé Pine Dawn", "light", {
    background: "#faf4ed",
    surface: "#fffaf3",
    surface2: "#f2e9e1",
    border: "#dfdad9",
    text: "#575279",
    textMuted: "#797593",
    primary: "#d7827e",
    purple: "#907aa9",
    blue: "#56949f",
    pink: "#b4637a",
    accent: "#56949f",
    success: "#286983",
    danger: "#b4637a",
    warning: "#ea9d34",
  }),
  theme("github-light", "GitHub Light", "light", {
    background: "#ffffff",
    surface: "#f6f8fa",
    surface2: "#eaeef2",
    border: "#d0d7de",
    text: "#1f2328",
    textMuted: "#656d76",
    primary: "#0969da",
    purple: "#8250df",
    blue: "#0969da",
    pink: "#bf3989",
    accent: "#1a7f37",
    success: "#1a7f37",
    danger: "#cf222e",
    warning: "#9a6700",
  }),
  theme("nord-light", "Nord Light", "light", {
    background: "#eceff4",
    surface: "#e5e9f0",
    surface2: "#d8dee9",
    border: "#d8dee9",
    text: "#2e3440",
    textMuted: "#4c566a",
    primary: "#5e81ac",
    purple: "#b48ead",
    blue: "#81a1c1",
    pink: "#bf616a",
    accent: "#8fbcbb",
    success: "#a3be8c",
    danger: "#bf616a",
    warning: "#ebcb8b",
  }),
];

export function findPreset(id: string): Theme | undefined {
  return PRESETS.find((t) => t.id === id);
}
