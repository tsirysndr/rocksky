import dj_protocol/msgpack.{Array, Bin, Bool, Float, Int, Map, Null, Str}
import dj_protocol/protocol.{
  DeckFrame, Eq, ErrorEvent, Frame, Load, Peaks, Scrub, TrackRef, Welcome,
}
import gleam/bit_array
import gleam/option.{None, Some}
import gleeunit
import gleeunit/should

pub fn main() {
  gleeunit.main()
}

pub fn compact_formats_test() {
  msgpack.encode(Int(5)) |> should.equal(<<5>>)
  msgpack.encode(Int(-1)) |> should.equal(<<0xff>>)
  msgpack.encode(Int(200)) |> should.equal(<<0xcc, 200>>)
  msgpack.encode(Int(-100)) |> should.equal(<<0xd0, 0x9c>>)
  msgpack.encode(Int(70_000)) |> should.equal(<<0xce, 0, 1, 0x11, 0x70>>)
  msgpack.encode(Int(-40_000)) |> should.equal(<<0xd2, 0xff, 0xff, 0x63, 0xc0>>)
  msgpack.encode(Str("ab")) |> should.equal(<<0xa2, 0x61, 0x62>>)
  msgpack.encode(Map([#("a", Bool(True))]))
  |> bit_array.byte_size
  |> should.equal(4)
  msgpack.encode(Float(-0.5))
  |> should.equal(<<0xcb, 0xbf, 0xe0, 0, 0, 0, 0, 0, 0>>)
}

pub fn round_trip_test() {
  let value =
    Map([
      #("t", Str("eq")),
      #("deck", Str("a")),
      #("band", Int(2)),
      #("value", Float(-0.5)),
      #("on", Bool(True)),
      #("rate", Null),
      #("hotcues", Array([Null, Float(12.25), Int(300_000)])),
      #("big", Int(70_000)),
      #("neg", Int(-40_000)),
      #("bins", Bin(<<0, 128, 255>>)),
      #("long", Str(long_text(300))),
    ])
  msgpack.encode(value) |> msgpack.decode |> should.equal(Ok(value))
}

fn long_text(n: Int) -> String {
  case n {
    0 -> ""
    _ -> "é" <> long_text(n - 1)
  }
}

pub fn sixty_four_bit_integers_test() {
  let big = 4_294_967_296 * 3 + 7
  msgpack.encode(Int(big)) |> msgpack.decode |> should.equal(Ok(Int(big)))
  let negative = -3_000_000_000
  msgpack.encode(Int(negative))
  |> msgpack.decode
  |> should.equal(Ok(Int(negative)))
  msgpack.decode(<<0xcf, 0, 0, 0, 0, 0, 0, 1, 0>>) |> should.equal(Ok(Int(256)))
  msgpack.decode(<<0xd3, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfe>>)
  |> should.equal(Ok(Int(-2)))
}

pub fn reads_every_numeric_format_test() {
  msgpack.decode(<<0xca, 0x3f, 0x80, 0, 0>>) |> should.equal(Ok(Float(1.0)))
  msgpack.decode(<<0xcd, 1, 0>>) |> should.equal(Ok(Int(256)))
  msgpack.decode(<<0xd1, 0xff, 0x00>>) |> should.equal(Ok(Int(-256)))
}

pub fn rejects_rubbish_test() {
  msgpack.decode(<<>>) |> should.be_error
  msgpack.decode(<<0xc1>>) |> should.be_error
  msgpack.decode(<<0xa5, 0x61>>) |> should.be_error
}

/// Exactly what rmp_serde's `to_vec_named` writes for
/// `Command::Eq { deck: "a", band: 2, value: -0.5 }` (an f32 field).
pub fn reads_a_frame_from_the_rust_engine_test() {
  let bytes = <<
    0x84, 0xa1, 0x74, 0xa2, 0x65, 0x71, 0xa4, 0x64, 0x65, 0x63, 0x6b, 0xa1, 0x61,
    0xa4, 0x62, 0x61, 0x6e, 0x64, 0x02, 0xa5, 0x76, 0x61, 0x6c, 0x75, 0x65, 0xca,
    0xbf, 0x00, 0x00, 0x00,
  >>
  protocol.decode_command(bytes) |> should.equal(Ok(Eq("a", 2, -0.5)))
}

pub fn effect_controls_round_trip_test() {
  let cmd = protocol.Fx("a", "echo", True, 0.5, 0.75, [0.6, 1.0, 3200.0])
  protocol.encode_command(cmd)
  |> protocol.decode_command
  |> should.equal(Ok(cmd))
}

pub fn commands_round_trip_test() {
  let track =
    TrackRef(
      id: "t1",
      url: "https://x/t1",
      upload_id: "u1",
      track_id: "",
      title: "Think Twice",
      artist: "DRAMA",
      album: "",
      art: None,
      duration: 241.5,
      key: Some("8A"),
      bpm: Some(122.0),
    )
  let load = Load("b", track)
  protocol.encode_command(load)
  |> protocol.decode_command
  |> should.equal(Ok(load))
  let scrub = Scrub("a", None)
  protocol.encode_command(scrub)
  |> protocol.decode_command
  |> should.equal(Ok(scrub))
  protocol.command_to_value(scrub)
  |> should.equal(
    Map([#("t", Str("scrub")), #("deck", Str("a")), #("rate", Null)]),
  )
}

pub fn broadcast_commands_round_trip_test() {
  let profile =
    protocol.BroadcastProfile(
      name: "Radio",
      enabled: True,
      server_type: "icecast2",
      host: "radio.example.org",
      port: 8000,
      mount: "/live",
      login: "source",
      password: "hackme",
      stream_name: "Rocksky",
      stream_description: "",
      stream_genre: "Live Mix",
      stream_website: "https://rocksky.app",
      stream_public: False,
      format: "mp3",
      bitrate: 128,
      channels: "stereo",
      reconnect: True,
      reconnect_first_delay: 0.0,
      reconnect_period: 5.0,
      limit_reconnects: True,
      maximum_retries: 10,
      metadata_format: "$artist - $title",
      static_metadata: False,
      custom_artist: "",
      custom_title: "",
      ogg_dynamic_update: False,
    )
  let profiles = protocol.BroadcastProfiles([profile])
  protocol.encode_command(profiles)
  |> protocol.decode_command
  |> should.equal(Ok(profiles))
  protocol.encode_command(protocol.Broadcast(True))
  |> protocol.decode_command
  |> should.equal(Ok(protocol.Broadcast(True)))
  let value = protocol.profile_to_value(profile)
  protocol.profile_from_value(value) |> should.equal(Ok(profile))
}

pub fn a_mixer_without_broadcast_takes_the_default_test() {
  let mixer =
    Map([
      #("crossfader", Float(0.5)),
      #("master", Float(1.0)),
      #("masterBpm", Null),
      #("masterMode", Str("auto")),
      #("masterManualBpm", Float(128.0)),
      #("headphoneDevice", Null),
      #("headphoneDevices", Array([])),
    ])
  let deck = protocol.deck_to_value(protocol.default_deck())
  let state = Map([#("a", deck), #("b", deck), #("mixer", mixer)])
  case protocol.state_from_value(state) {
    Ok(s) -> s.mixer.broadcast |> should.equal(protocol.no_broadcast)
    Error(e) -> panic as e
  }
}

pub fn a_track_missing_optional_fields_takes_defaults_test() {
  Map([
    #("t", Str("load")),
    #("deck", Str("a")),
    #("track", Map([#("url", Str("u"))])),
  ])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.equal(
    Ok(Load(
      "a",
      TrackRef(
        id: "",
        url: "u",
        upload_id: "",
        track_id: "",
        title: "",
        artist: "",
        album: "",
        art: None,
        duration: 0.0,
        key: None,
        bpm: None,
      ),
    )),
  )
}

pub fn events_round_trip_test() {
  let welcome = Welcome(1, "pi", 48_000)
  protocol.encode_event(welcome)
  |> protocol.decode_event
  |> should.equal(Ok(welcome))
  let peaks = Peaks("a", 44_100, 3, 0, <<1, 2, 3>>)
  protocol.encode_event(peaks)
  |> protocol.decode_event
  |> should.equal(Ok(peaks))
  let frame =
    Frame(
      12.5,
      DeckFrame(3.25, True, 1.02, #(0.5, 0.4)),
      DeckFrame(0.0, False, 0.0, #(0.0, 0.0)),
      0.7,
    )
  protocol.encode_event(frame)
  |> protocol.decode_event
  |> should.equal(Ok(frame))
  protocol.encode_event(ErrorEvent("no audio output"))
  |> protocol.decode_event
  |> should.equal(Ok(ErrorEvent("no audio output")))
}

pub fn integral_floats_and_ints_are_interchangeable_test() {
  Map([#("t", Str("master")), #("value", Int(1))])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.equal(Ok(protocol.Master(1.0)))
  Map([#("t", Str("hello")), #("v", Float(1.0))])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.equal(Ok(protocol.Hello(1)))
  Map([#("t", Str("hello")), #("v", Float(1.5))])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.be_error
}

pub fn unknown_messages_are_refused_test() {
  Map([#("t", Str("dance"))])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.equal(Error("protocol: unknown command dance"))
  Map([#("t", Str("eq")), #("deck", Str("a"))])
  |> msgpack.encode
  |> protocol.decode_command
  |> should.equal(Error("protocol: missing field band"))
}
