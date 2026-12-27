// The bundle's entry: Uint8Array in, Uint8Array out, errors thrown.

import * as proto from "./dj_protocol.mjs";
import { toBitArray } from "./gleam.mjs";

const bits = (data) =>
  toBitArray([data instanceof Uint8Array ? data : new Uint8Array(data)]);

const bytes = (bitArray) => (bitArray.rawBuffer ?? bitArray.buffer).slice();

const unwrap = (result) => {
  if (result.isOk()) return result[0];
  throw new Error(result[0]);
};

export const PROTOCOL_VERSION = 1;

export const encode = (value) => bytes(proto.encode(value));

export const decode = (data) => unwrap(proto.decode(bits(data)));

export const decodeCommand = (data) => unwrap(proto.decode_command(bits(data)));

export const decodeEvent = (data) => unwrap(proto.decode_event(bits(data)));
