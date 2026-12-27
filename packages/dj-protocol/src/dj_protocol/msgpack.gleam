//// A MessagePack codec for the shapes the DJ protocol uses: maps with string
//// keys, arrays, strings, integers, floats, booleans, nil and byte strings.
//// Integers go out in the smallest format that holds them and floats as
//// float64; any numeric format is read back, so the float32 the Rust engine
//// writes for its `f32` fields lands as a Float.

import gleam/bit_array
import gleam/int
import gleam/list
import gleam/result

pub type Value {
  Null
  Bool(Bool)
  Int(Int)
  Float(Float)
  Str(String)
  Bin(BitArray)
  Array(List(Value))
  Map(List(#(String, Value)))
}

pub fn encode(value: Value) -> BitArray {
  case value {
    Null -> <<0xc0>>
    Bool(True) -> <<0xc3>>
    Bool(False) -> <<0xc2>>
    Int(n) -> encode_int(n)
    Float(f) -> <<0xcb, f:float>>
    Str(s) -> {
      let bytes = <<s:utf8>>
      bit_array.concat([str_head(bit_array.byte_size(bytes)), bytes])
    }
    Bin(bytes) ->
      bit_array.concat([bin_head(bit_array.byte_size(bytes)), bytes])
    Array(items) ->
      bit_array.concat([
        array_head(list.length(items)),
        ..list.map(items, encode)
      ])
    Map(entries) ->
      bit_array.concat([
        map_head(list.length(entries)),
        ..list.flat_map(entries, fn(entry) {
          let #(key, value) = entry
          [encode(Str(key)), encode(value)]
        })
      ])
  }
}

const two_32 = 4_294_967_296

fn encode_int(n: Int) -> BitArray {
  case n {
    _ if n >= 0 && n < 128 -> <<n:size(8)>>
    _ if n >= 0 && n < 256 -> <<0xcc, n:size(8)>>
    _ if n >= 0 && n < 65_536 -> <<0xcd, n:size(16)>>
    _ if n >= 0 && n < two_32 -> <<0xce, n:size(32)>>
    _ if n >= 0 -> <<0xcf, { n / two_32 }:size(32), { n % two_32 }:size(32)>>
    _ if n >= -32 -> <<n:size(8)>>
    _ if n >= -128 -> <<0xd0, n:size(8)>>
    _ if n >= -32_768 -> <<0xd1, n:size(16)>>
    _ if n >= -2_147_483_648 -> <<0xd2, n:size(32)>>
    _ -> {
      let high = floor_div(n, two_32)
      <<0xd3, high:size(32), { n - high * two_32 }:size(32)>>
    }
  }
}

fn floor_div(n: Int, d: Int) -> Int {
  let q = n / d
  case n % d < 0 {
    True -> q - 1
    False -> q
  }
}

fn str_head(n: Int) -> BitArray {
  case n {
    _ if n < 32 -> <<{ 0xa0 + n }:size(8)>>
    _ if n < 256 -> <<0xd9, n:size(8)>>
    _ if n < 65_536 -> <<0xda, n:size(16)>>
    _ -> <<0xdb, n:size(32)>>
  }
}

fn bin_head(n: Int) -> BitArray {
  case n {
    _ if n < 256 -> <<0xc4, n:size(8)>>
    _ if n < 65_536 -> <<0xc5, n:size(16)>>
    _ -> <<0xc6, n:size(32)>>
  }
}

fn array_head(n: Int) -> BitArray {
  case n {
    _ if n < 16 -> <<{ 0x90 + n }:size(8)>>
    _ if n < 65_536 -> <<0xdc, n:size(16)>>
    _ -> <<0xdd, n:size(32)>>
  }
}

fn map_head(n: Int) -> BitArray {
  case n {
    _ if n < 16 -> <<{ 0x80 + n }:size(8)>>
    _ if n < 65_536 -> <<0xde, n:size(16)>>
    _ -> <<0xdf, n:size(32)>>
  }
}

/// Decodes one value; trailing bytes are ignored, as the TypeScript codec did.
pub fn decode(bits: BitArray) -> Result(Value, String) {
  read(bits) |> result.map(fn(pair) { pair.0 })
}

fn read(bits: BitArray) -> Result(#(Value, BitArray), String) {
  case bits {
    <<0xc0, rest:bits>> -> Ok(#(Null, rest))
    <<0xc2, rest:bits>> -> Ok(#(Bool(False), rest))
    <<0xc3, rest:bits>> -> Ok(#(Bool(True), rest))
    <<0xc4, n:size(8), bytes:bytes-size(n), rest:bits>> ->
      Ok(#(Bin(bytes), rest))
    <<0xc5, n:size(16), bytes:bytes-size(n), rest:bits>> ->
      Ok(#(Bin(bytes), rest))
    <<0xc6, n:size(32), bytes:bytes-size(n), rest:bits>> ->
      Ok(#(Bin(bytes), rest))
    <<0xca, f:float-size(32), rest:bits>> -> Ok(#(Float(f), rest))
    <<0xcb, f:float, rest:bits>> -> Ok(#(Float(f), rest))
    <<0xcc, n:size(8), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xcd, n:size(16), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xce, n:size(32), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xcf, high:size(32), low:size(32), rest:bits>> ->
      Ok(#(Int(high * two_32 + low), rest))
    <<0xd0, n:signed-size(8), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xd1, n:signed-size(16), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xd2, n:signed-size(32), rest:bits>> -> Ok(#(Int(n), rest))
    <<0xd3, high:signed-size(32), low:size(32), rest:bits>> ->
      Ok(#(Int(high * two_32 + low), rest))
    <<0xd9, n:size(8), bytes:bytes-size(n), rest:bits>> -> string(bytes, rest)
    <<0xda, n:size(16), bytes:bytes-size(n), rest:bits>> -> string(bytes, rest)
    <<0xdb, n:size(32), bytes:bytes-size(n), rest:bits>> -> string(bytes, rest)
    <<0xdc, n:size(16), rest:bits>> -> read_array(rest, n, [])
    <<0xdd, n:size(32), rest:bits>> -> read_array(rest, n, [])
    <<0xde, n:size(16), rest:bits>> -> read_map(rest, n, [])
    <<0xdf, n:size(32), rest:bits>> -> read_map(rest, n, [])
    <<tag, rest:bits>> if tag < 0x80 -> Ok(#(Int(tag), rest))
    <<tag, rest:bits>> if tag >= 0xe0 -> Ok(#(Int(tag - 256), rest))
    <<tag, rest:bits>> if tag >= 0xa0 && tag < 0xc0 -> {
      let n = tag - 0xa0
      case rest {
        <<bytes:bytes-size(n), rest:bits>> -> string(bytes, rest)
        _ -> Error("msgpack: string runs past the end")
      }
    }
    <<tag, rest:bits>> if tag >= 0x90 && tag < 0xa0 ->
      read_array(rest, tag - 0x90, [])
    <<tag, rest:bits>> if tag >= 0x80 && tag < 0x90 ->
      read_map(rest, tag - 0x80, [])
    <<tag, _:bits>> ->
      Error("msgpack: unsupported tag 0x" <> int.to_base16(tag))
    _ -> Error("msgpack: unexpected end of input")
  }
}

fn string(
  bytes: BitArray,
  rest: BitArray,
) -> Result(#(Value, BitArray), String) {
  case bit_array.to_string(bytes) {
    Ok(s) -> Ok(#(Str(s), rest))
    Error(_) -> Error("msgpack: string is not UTF-8")
  }
}

fn read_array(
  bits: BitArray,
  remaining: Int,
  acc: List(Value),
) -> Result(#(Value, BitArray), String) {
  case remaining {
    0 -> Ok(#(Array(list.reverse(acc)), bits))
    _ -> {
      use #(item, rest) <- result.try(read(bits))
      read_array(rest, remaining - 1, [item, ..acc])
    }
  }
}

fn read_map(
  bits: BitArray,
  remaining: Int,
  acc: List(#(String, Value)),
) -> Result(#(Value, BitArray), String) {
  case remaining {
    0 -> Ok(#(Map(list.reverse(acc)), bits))
    _ -> {
      use #(key, rest) <- result.try(read(bits))
      use key <- result.try(case key {
        Str(key) -> Ok(key)
        Int(n) -> Ok(int.to_string(n))
        _ -> Error("msgpack: map key is not a string")
      })
      use #(value, rest) <- result.try(read(rest))
      read_map(rest, remaining - 1, [#(key, value), ..acc])
    }
  }
}
