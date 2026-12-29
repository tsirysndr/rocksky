/**
 * GENERATED CODE - DO NOT MODIFY
 */
import { type ValidationResult, BlobRef } from "@atproto/lexicon";
import { lexicons } from "../../../../lexicons";
import { isObj, hasProp } from "../../../../util";
import { CID } from "multiformats/cid";

export interface Record {
  liveRadio?: LiveRadio;
  /** Selected built-in or custom theme identifier. */
  theme?: string;
  djEq?: DjEq;
  [k: string]: unknown;
}

export function isRecord(v: unknown): v is Record {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    (v.$type === "app.rocksky.actor.profile#main" ||
      v.$type === "app.rocksky.actor.profile")
  );
}

export function validateRecord(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.actor.profile#main", v);
}

/** A live radio station linked from the actor's profile. */
export interface LiveRadio {
  title?: string;
  url: string;
  [k: string]: unknown;
}

export function isLiveRadio(v: unknown): v is LiveRadio {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.actor.profile#liveRadio"
  );
}

export function validateLiveRadio(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.actor.profile#liveRadio", v);
}

export interface DjEq {
  a: ChannelEq;
  b: ChannelEq;
  [k: string]: unknown;
}

export function isDjEq(v: unknown): v is DjEq {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.actor.profile#djEq"
  );
}

export function validateDjEq(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.actor.profile#djEq", v);
}

/** High, mid and low bands in order. EQ values are thousandths of normalized knob travel. */
export interface ChannelEq {
  eq: number[];
  kills: boolean[];
  [k: string]: unknown;
}

export function isChannelEq(v: unknown): v is ChannelEq {
  return (
    isObj(v) &&
    hasProp(v, "$type") &&
    v.$type === "app.rocksky.actor.profile#channelEq"
  );
}

export function validateChannelEq(v: unknown): ValidationResult {
  return lexicons.validate("app.rocksky.actor.profile#channelEq", v);
}
