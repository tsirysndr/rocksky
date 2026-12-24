/**
 * GENERATED CODE - DO NOT MODIFY
 */
import { type ValidationResult, BlobRef } from "@atproto/lexicon";
import { lexicons } from "../../../../lexicons";
import { isObj, hasProp } from "../../../../util";
import { CID } from "multiformats/cid";

/** One CSS custom property of a theme. */
export interface Variable {
  /** The custom property, including the leading `--` (e.g. `--color-background`). */
  name: string;
  /** Any CSS colour or value accepted by the property. */
  value: string;
  [k: string]: unknown;
}

export function isVariable(v: unknown): v is Variable {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.theme.defs#variable"
  );
}

export function validateVariable(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.theme.defs#variable", v);
}

/** A theme the user wrote: a name, whether it is dark or light, and its variables. */
export interface CustomTheme {
  /** Stable identifier, unique within the user's themes. */
  id: string;
  name: string;
  /** Whether the theme is dark or light, derived from its background. */
  base: "dark" | "light" | (string & {});
  variables: Variable[];
  [k: string]: unknown;
}

export function isCustomTheme(v: unknown): v is CustomTheme {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.theme.defs#customTheme"
  );
}

export function validateCustomTheme(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.theme.defs#customTheme", v);
}

export interface SettingsView {
  /** Identifier of the theme in use: a built-in preset id or one of `themes`. */
  currentTheme?: string;
  themes: CustomTheme[];
  /** When this settings record was first created. */
  createdAt: string;
  /** When this settings record was last updated. */
  updatedAt?: string;
  [k: string]: unknown;
}

export function isSettingsView(v: unknown): v is SettingsView {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.theme.defs#settingsView"
  );
}

export function validateSettingsView(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.theme.defs#settingsView", v);
}
