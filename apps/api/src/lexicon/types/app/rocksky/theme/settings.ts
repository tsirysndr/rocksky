/**
 * GENERATED CODE - DO NOT MODIFY
 */
import { type ValidationResult, BlobRef } from "@atproto/lexicon";
import { lexicons } from "../../../../lexicons";
import { isObj, hasProp } from "../../../../util";
import { CID } from "multiformats/cid";
import type * as AppRockskyThemeDefs from "./defs";

export interface Record {
  /** Identifier of the theme in use: a built-in preset id or one of `themes`. */
  currentTheme?: string;
  themes: AppRockskyThemeDefs.CustomTheme[];
  /** When this settings record was first created. */
  createdAt: string;
  /** When this settings record was last updated. */
  updatedAt?: string;
  [k: string]: unknown;
}

export function isRecord(v: unknown): v is Record {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    (v.$type === "app.rocksky.theme.settings#main" ||
      v.$type === "app.rocksky.theme.settings")
  );
}

export function validateRecord(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.theme.settings#main", v);
}
