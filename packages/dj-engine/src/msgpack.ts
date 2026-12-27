// The wire codec lives in @rocksky/dj-protocol (Gleam, bundled to JS): plain
// maps with string keys, arrays, strings, numbers, booleans, null and byte
// strings. Integers go out in the smallest int format and other numbers as
// float64; any numeric format is read back. `decodeCommand`/`decodeEvent`
// also check a frame against the typed schema shared with playerd.

import {
  decode as decodeAny,
  decodeCommand as decodeTypedCommand,
  decodeEvent as decodeTypedEvent,
  encode as encodeAny,
  type Packable,
} from "@rocksky/dj-protocol";

export type { Packable };

export function encode(value: Packable): Uint8Array {
  return encodeAny(value);
}

export function decode(bytes: ArrayBuffer | Uint8Array): Packable {
  return decodeAny(bytes);
}

export function decodeCommand(bytes: ArrayBuffer | Uint8Array) {
  return decodeTypedCommand(bytes);
}

export function decodeEvent(bytes: ArrayBuffer | Uint8Array) {
  return decodeTypedEvent(bytes);
}
