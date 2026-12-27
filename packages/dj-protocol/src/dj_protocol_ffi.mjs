// Plain JavaScript values to and from the codec's Value type. Integers that
// fit the 32-bit formats travel as ints, every other number as a float, as
// the TypeScript codec did.

import {
  Array as Arr,
  Bin,
  Bool,
  Float,
  Int,
  Map as Mp,
  Null,
  Str,
} from "./dj_protocol/msgpack.mjs";
import { toBitArray, toList } from "./gleam.mjs";

export function fromJs(value) {
  if (value === null || value === undefined) return new Null();
  if (typeof value === "boolean") return new Bool(value);
  if (typeof value === "number") {
    if (Number.isInteger(value) && value >= -(2 ** 31) && value < 2 ** 32)
      return new Int(value);
    return new Float(value);
  }
  if (typeof value === "string") return new Str(value);
  if (value instanceof Uint8Array) return new Bin(toBitArray([value]));
  if (Array.isArray(value)) return new Arr(toList(value.map(fromJs)));
  const entries = [];
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) entries.push([key, fromJs(item)]);
  }
  return new Mp(toList(entries));
}

const bytesOf = (bits) => (bits.rawBuffer ?? bits.buffer).slice();

export function toJs(value) {
  if (value instanceof Null) return null;
  if (value instanceof Bool) return value[0];
  if (value instanceof Int) return value[0];
  if (value instanceof Float) return value[0];
  if (value instanceof Str) return value[0];
  if (value instanceof Bin) return bytesOf(value[0]);
  if (value instanceof Arr) return value[0].toArray().map(toJs);
  const out = {};
  for (const [key, item] of value[0].toArray()) out[key] = toJs(item);
  return out;
}
