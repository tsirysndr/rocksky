//// The JavaScript face of the protocol: plain values in, plain values out.
//// `encode`/`decode` are the bare codec; `decode_command`/`decode_event`
//// also check the message against the typed schema and hand back the
//// normalised shape, with every optional field present (nil when absent).

import dj_protocol/msgpack.{type Value}
import dj_protocol/protocol
import gleam/dynamic.{type Dynamic}
import gleam/result

@external(javascript, "./dj_protocol_ffi.mjs", "fromJs")
fn from_js(value: Dynamic) -> Value

@external(javascript, "./dj_protocol_ffi.mjs", "toJs")
fn to_js(value: Value) -> Dynamic

pub fn encode(value: Dynamic) -> BitArray {
  msgpack.encode(from_js(value))
}

pub fn decode(bits: BitArray) -> Result(Dynamic, String) {
  msgpack.decode(bits) |> result.map(to_js)
}

pub fn decode_command(bits: BitArray) -> Result(Dynamic, String) {
  protocol.decode_command(bits)
  |> result.map(protocol.command_to_value)
  |> result.map(to_js)
}

pub fn decode_event(bits: BitArray) -> Result(Dynamic, String) {
  protocol.decode_event(bits)
  |> result.map(protocol.event_to_value)
  |> result.map(to_js)
}
