// A theme as the CSS people edit: one `:root { --token: value; }` block.

import type { Theme } from "./presets";
import { TOKENS, TOKEN_GROUPS, type Token, type TokenValues } from "./tokens";

export type Problem = {
  line: number;
  message: string;
  severity: "error" | "warning";
};

export type ParsedCss = {
  colors: Partial<TokenValues>;
  problems: Problem[];
};

const TOKEN_SET = new Set<string>(TOKENS);

export function themeToCss(theme: Theme): string {
  const body = TOKEN_GROUPS.map((group) =>
    [
      `  /* ${group.label} */`,
      ...group.tokens.map((token) => `  ${token}: ${theme.colors[token]};`),
    ].join("\n"),
  ).join("\n\n");
  return `/* ${theme.name} (${theme.base}) */\n:root {\n${body}\n}\n`;
}

/// The `/* Name (base) */` header `themeToCss` writes, if present.
export function readHeader(
  text: string,
): { name: string; base: "dark" | "light" } | null {
  const match = text.match(/^\s*\/\*\s*(.+?)\s*\((dark|light)\)\s*\*\//);
  return match ? { name: match[1], base: match[2] as "dark" | "light" } : null;
}

/// What CSS property a token's value must be valid for.
function propertyFor(token: Token): string {
  if (token === "--detail-header-text-shadow") return "text-shadow";
  if (token === "--detail-header-artwork-opacity") return "opacity";
  return "color";
}

function supported(token: Token, value: string): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") {
    return true;
  }
  // Values referencing other variables cannot be checked statically.
  if (value.includes("var(")) return true;
  return CSS.supports(propertyFor(token), value);
}

/// Reads every `--token: value;` declaration. Comments are ignored, unknown
/// variables and invalid values are reported with their line, and anything
/// that is not a declaration (the `:root {` wrapper, braces) is skipped.
export function parseThemeCss(text: string): ParsedCss {
  const colors: Partial<TokenValues> = {};
  const problems: Problem[] = [];
  const seen = new Set<string>();

  // Blank out comments but keep newlines, so line numbers stay right.
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  );

  stripped.split("\n").forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (!trimmed || /^[:.#\w-]*\s*\{$/.test(trimmed) || trimmed === "}") {
      return;
    }
    const match = trimmed.match(/^(--[\w-]+)\s*:\s*(.*?)\s*;?\s*$/);
    if (!match) {
      problems.push({
        line,
        message: "Expected a `--variable: value;` declaration",
        severity: "warning",
      });
      return;
    }
    const [, name, value] = match;
    if (!trimmed.endsWith(";")) {
      problems.push({ line, message: "Missing `;`", severity: "warning" });
    }
    if (!TOKEN_SET.has(name)) {
      problems.push({
        line,
        message: `${name} is not a theme variable`,
        severity: "warning",
      });
      return;
    }
    if (!value) {
      problems.push({
        line,
        message: `${name} has no value`,
        severity: "error",
      });
      return;
    }
    const token = name as Token;
    if (!supported(token, value)) {
      problems.push({
        line,
        message: `"${value}" is not a valid ${propertyFor(token)}`,
        severity: "error",
      });
      return;
    }
    if (seen.has(name)) {
      problems.push({
        line,
        message: `${name} is set twice; the last one wins`,
        severity: "warning",
      });
    }
    seen.add(name);
    colors[token] = value;
  });

  return { colors, problems };
}
