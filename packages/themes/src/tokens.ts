// Every CSS custom property a theme sets. Components only ever read these
// (`var(--color-…)`), so a theme is nothing more than one value per token.

export const TOKENS = [
  "--color-background",
  "--color-input-background",
  "--color-menu-hover",
  "--color-border",
  "--color-default-button",
  "--color-play-button",
  "--color-toggle-track",
  "--color-skeleton-background",
  "--color-skeleton-foreground",
  "--color-text",
  "--color-text-muted",
  "--color-placeholder",
  "--color-clear-input",
  "--color-button-text",
  "--color-on-primary",
  "--color-primary",
  "--color-purple",
  "--color-blue",
  "--color-pink",
  "--color-bar",
  "--color-genre",
  "--color-avatar-background",
  "--color-on-avatar",
  "--color-success",
  "--color-danger",
  "--color-warning",
  "--detail-header-text-muted",
  "--detail-header-text-shadow",
  "--detail-header-artwork-opacity",
] as const;

export type Token = (typeof TOKENS)[number];

export type TokenValues = Record<Token, string>;

/// The swatches shown in a theme's palette strip, in display order.
export const SWATCHES: Token[] = [
  "--color-background",
  "--color-input-background",
  "--color-border",
  "--color-text-muted",
  "--color-text",
  "--color-primary",
  "--color-pink",
  "--color-purple",
  "--color-blue",
  "--color-genre",
  "--color-success",
  "--color-warning",
  "--color-danger",
];

export const TOKEN_GROUPS: { label: string; tokens: Token[] }[] = [
  {
    label: "Surfaces",
    tokens: [
      "--color-background",
      "--color-input-background",
      "--color-menu-hover",
      "--color-border",
      "--color-default-button",
      "--color-play-button",
      "--color-toggle-track",
      "--color-skeleton-background",
      "--color-skeleton-foreground",
    ],
  },
  {
    label: "Text",
    tokens: [
      "--color-text",
      "--color-text-muted",
      "--color-placeholder",
      "--color-clear-input",
      "--color-button-text",
      "--color-on-primary",
      "--detail-header-text-muted",
      "--detail-header-text-shadow",
      "--detail-header-artwork-opacity",
    ],
  },
  {
    label: "Accents",
    tokens: [
      "--color-primary",
      "--color-purple",
      "--color-blue",
      "--color-pink",
      "--color-bar",
      "--color-genre",
      "--color-avatar-background",
      "--color-on-avatar",
      "--color-success",
      "--color-danger",
      "--color-warning",
    ],
  },
];
