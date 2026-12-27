export type Packable =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | Packable[]
  | { [key: string]: Packable };

export const PROTOCOL_VERSION: 1;

/** MessagePack-encodes a plain value; `undefined` fields are left out. */
export function encode(value: Packable | { [key: string]: unknown }): Uint8Array;

/** Decodes one MessagePack value; throws on malformed input. */
export function decode(data: Uint8Array | ArrayBuffer): Packable;

/**
 * Decodes and validates a console → engine command against the typed
 * schema, returning it with every optional field present (null when absent).
 * Throws with the reason when the message does not fit the protocol.
 */
export function decodeCommand(
  data: Uint8Array | ArrayBuffer,
): { t: string } & { [key: string]: Packable };

/** The engine → console counterpart of `decodeCommand`. */
export function decodeEvent(
  data: Uint8Array | ArrayBuffer,
): { t: string } & { [key: string]: Packable };
