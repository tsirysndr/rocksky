//// The messages between a console and an engine, as `playerd/src/dj/protocol.rs`
//// defines them: every message is a map with a `t` tag, deck ids are "a" and
//// "b", positions are seconds and EQ bands are [high, mid, low]. The Rust side
//// is the reference; this module is its typed mirror for the browser, so a
//// frame can be checked before anything acts on it.

import dj_protocol/msgpack.{
  type Value, Array, Bin, Bool, Float, Int, Map, Null, Str,
}
import gleam/float
import gleam/int
import gleam/list
import gleam/option.{type Option, None, Some}
import gleam/result

pub const version = 1

pub type TrackRef {
  TrackRef(
    id: String,
    url: String,
    upload_id: String,
    track_id: String,
    title: String,
    artist: String,
    album: String,
    art: Option(String),
    duration: Float,
    key: Option(String),
    bpm: Option(Float),
  )
}

pub type Command {
  Hello(v: Int)
  Load(deck: String, track: TrackRef)
  Unload(deck: String)
  Play(deck: String)
  Pause(deck: String)
  Toggle(deck: String)
  CuePress(deck: String)
  CueRelease(deck: String)
  Seek(deck: String, seconds: Float)
  Pitch(deck: String, percent: Float)
  Bend(deck: String, direction: Int)
  Scrub(deck: String, rate: Option(Float))
  Backspin(deck: String)
  Hotcue(deck: String, index: Int)
  HotcueClear(deck: String, index: Int)
  LoopToggle(deck: String)
  LoopResize(deck: String, double: Bool)
  JumpCycle(deck: String)
  BeatJump(deck: String, direction: Int)
  DownbeatHere(deck: String)
  Sync(deck: String, on: Bool)
  Keylock(deck: String, on: Bool)
  Fx(
    deck: String,
    kind: String,
    on: Bool,
    amount: Float,
    param: Float,
    controls: List(Float),
  )
  Headphones(deck: String, on: Bool)
  HeadphoneDevice(name: Option(String))
  MasterMode(mode: String, bpm: Float)
  Eq(deck: String, band: Int, value: Float)
  Kill(deck: String, band: Int, on: Bool)
  Gain(deck: String, value: Float)
  Filter(deck: String, value: Float)
  Fader(deck: String, value: Float)
  Crossfader(value: Float)
  Master(value: Float)
  BroadcastProfiles(profiles: List(BroadcastProfile))
  Broadcast(on: Bool)
  Ping(sent: Float)
}

/// A live broadcasting source connection as the DJ set it up.
pub type BroadcastProfile {
  BroadcastProfile(
    name: String,
    enabled: Bool,
    server_type: String,
    host: String,
    port: Int,
    mount: String,
    login: String,
    password: String,
    stream_name: String,
    stream_description: String,
    stream_genre: String,
    stream_website: String,
    stream_public: Bool,
    format: String,
    bitrate: Int,
    channels: String,
    reconnect: Bool,
    reconnect_first_delay: Float,
    reconnect_period: Float,
    limit_reconnects: Bool,
    maximum_retries: Int,
    metadata_format: String,
    static_metadata: Bool,
    custom_artist: String,
    custom_title: String,
    ogg_dynamic_update: Bool,
  )
}

pub type BroadcastConnection {
  BroadcastConnection(
    name: String,
    status: String,
    error: Option(String),
    retries: Int,
  )
}

/// Live broadcasting as the engine reports it; `status` is the overall
/// state (unconnected, connecting, connected, failure, warning).
/// The engine's built-in Icecast server, when it runs one.
pub type BroadcastServer {
  BroadcastServer(url: String, listeners: Int)
}

pub type BroadcastState {
  BroadcastState(
    enabled: Bool,
    status: String,
    connections: List(BroadcastConnection),
    profiles: List(BroadcastProfile),
    server: Option(BroadcastServer),
  )
}

pub const no_broadcast =
  BroadcastState(
    enabled: False,
    status: "unconnected",
    connections: [],
    profiles: [],
    server: None,
  )

pub type LoopState {
  LoopState(start: Float, end: Float, beats: Float)
}

pub type FxState {
  FxState(
    kind: String,
    on: Bool,
    amount: Float,
    param: Float,
    controls: List(Float),
  )
}

pub type DeckState {
  DeckState(
    track: Option(TrackRef),
    loading: Bool,
    error: Option(String),
    duration: Float,
    playing: Bool,
    pitch: Float,
    bpm: Option(Float),
    key: Option(String),
    beat_offset: Float,
    sync: Bool,
    keylock: Bool,
    cue: Float,
    hotcues: List(Option(Float)),
    loop: Option(LoopState),
    loop_beats: Float,
    jump_beats: Int,
    gain: Float,
    eq: #(Float, Float, Float),
    kills: #(Bool, Bool, Bool),
    filter: Float,
    fader: Float,
    fx: FxState,
    headphones: Bool,
    replay_gain: Option(Float),
  )
}

pub type MixerState {
  MixerState(
    crossfader: Float,
    master: Float,
    master_bpm: Option(Float),
    master_mode: String,
    master_manual_bpm: Float,
    headphone_device: Option(String),
    headphone_devices: List(String),
    broadcast: BroadcastState,
  )
}

pub type State {
  State(a: DeckState, b: DeckState, mixer: MixerState)
}

/// An empty deck, as a fresh engine reports it.
pub fn default_deck() -> DeckState {
  DeckState(
    track: None,
    loading: False,
    error: None,
    duration: 0.0,
    playing: False,
    pitch: 0.0,
    bpm: None,
    key: None,
    beat_offset: 0.0,
    sync: False,
    keylock: False,
    cue: 0.0,
    hotcues: [None, None, None, None, None, None, None, None],
    loop: None,
    loop_beats: 4.0,
    jump_beats: 4,
    gain: 0.0,
    eq: #(0.0, 0.0, 0.0),
    kills: #(False, False, False),
    filter: 0.0,
    fader: 1.0,
    fx: FxState(kind: "echo", on: False, amount: 0.5, param: 0.4, controls: []),
    headphones: False,
    replay_gain: None,
  )
}

pub type DeckFrame {
  DeckFrame(pos: Float, playing: Bool, rate: Float, levels: #(Float, Float))
}

pub type Event {
  Welcome(v: Int, name: String, sample_rate: Int)
  StateEvent(state: State)
  Peaks(deck: String, sample_rate: Int, total: Int, offset: Int, bins: BitArray)
  Frame(clock: Float, a: DeckFrame, b: DeckFrame, master: Float)
  Pong(sent: Float, clock: Float)
  ErrorEvent(message: String)
}

// ── Encoding ────────────────────────────────────────────────────────────────

pub fn encode_command(command: Command) -> BitArray {
  msgpack.encode(command_to_value(command))
}

pub fn encode_event(event: Event) -> BitArray {
  msgpack.encode(event_to_value(event))
}

pub fn decode_command(bits: BitArray) -> Result(Command, String) {
  use value <- result.try(msgpack.decode(bits))
  command_from_value(value)
}

pub fn decode_event(bits: BitArray) -> Result(Event, String) {
  use value <- result.try(msgpack.decode(bits))
  event_from_value(value)
}

fn opt(value: Option(a), wrap: fn(a) -> Value) -> Value {
  case value {
    Some(v) -> wrap(v)
    None -> Null
  }
}

fn tagged(t: String, fields: List(#(String, Value))) -> Value {
  Map([#("t", Str(t)), ..fields])
}

fn deck_only(t: String, deck: String) -> Value {
  tagged(t, [#("deck", Str(deck))])
}

pub fn command_to_value(command: Command) -> Value {
  case command {
    Hello(v) -> tagged("hello", [#("v", Int(v))])
    Load(deck, track) ->
      tagged("load", [#("deck", Str(deck)), #("track", track_to_value(track))])
    Unload(deck) -> deck_only("unload", deck)
    Play(deck) -> deck_only("play", deck)
    Pause(deck) -> deck_only("pause", deck)
    Toggle(deck) -> deck_only("toggle", deck)
    CuePress(deck) -> deck_only("cue_press", deck)
    CueRelease(deck) -> deck_only("cue_release", deck)
    Seek(deck, seconds) ->
      tagged("seek", [#("deck", Str(deck)), #("seconds", Float(seconds))])
    Pitch(deck, percent) ->
      tagged("pitch", [#("deck", Str(deck)), #("percent", Float(percent))])
    Bend(deck, direction) ->
      tagged("bend", [#("deck", Str(deck)), #("direction", Int(direction))])
    Scrub(deck, rate) ->
      tagged("scrub", [#("deck", Str(deck)), #("rate", opt(rate, Float))])
    Backspin(deck) -> deck_only("backspin", deck)
    Hotcue(deck, index) ->
      tagged("hotcue", [#("deck", Str(deck)), #("index", Int(index))])
    HotcueClear(deck, index) ->
      tagged("hotcue_clear", [#("deck", Str(deck)), #("index", Int(index))])
    LoopToggle(deck) -> deck_only("loop_toggle", deck)
    LoopResize(deck, double) ->
      tagged("loop_resize", [#("deck", Str(deck)), #("double", Bool(double))])
    JumpCycle(deck) -> deck_only("jump_cycle", deck)
    BeatJump(deck, direction) ->
      tagged("beat_jump", [#("deck", Str(deck)), #("direction", Int(direction))])
    DownbeatHere(deck) -> deck_only("downbeat_here", deck)
    Sync(deck, on) -> tagged("sync", [#("deck", Str(deck)), #("on", Bool(on))])
    Keylock(deck, on) ->
      tagged("keylock", [#("deck", Str(deck)), #("on", Bool(on))])
    Fx(deck, kind, on, amount, param, controls) ->
      tagged("fx", [
        #("deck", Str(deck)),
        #("kind", Str(kind)),
        #("on", Bool(on)),
        #("amount", Float(amount)),
        #("param", Float(param)),
        #("controls", Array(list.map(controls, Float))),
      ])
    Headphones(deck, on) ->
      tagged("headphones", [#("deck", Str(deck)), #("on", Bool(on))])
    HeadphoneDevice(name) ->
      tagged("headphone_device", [#("name", opt(name, Str))])
    MasterMode(mode, bpm) ->
      tagged("master_mode", [#("mode", Str(mode)), #("bpm", Float(bpm))])
    Eq(deck, band, value) ->
      tagged("eq", [
        #("deck", Str(deck)),
        #("band", Int(band)),
        #("value", Float(value)),
      ])
    Kill(deck, band, on) ->
      tagged("kill", [
        #("deck", Str(deck)),
        #("band", Int(band)),
        #("on", Bool(on)),
      ])
    Gain(deck, value) ->
      tagged("gain", [#("deck", Str(deck)), #("value", Float(value))])
    Filter(deck, value) ->
      tagged("filter", [#("deck", Str(deck)), #("value", Float(value))])
    Fader(deck, value) ->
      tagged("fader", [#("deck", Str(deck)), #("value", Float(value))])
    Crossfader(value) -> tagged("crossfader", [#("value", Float(value))])
    Master(value) -> tagged("master", [#("value", Float(value))])
    BroadcastProfiles(profiles) ->
      tagged("broadcast_profiles", [
        #("profiles", Array(list.map(profiles, profile_to_value))),
      ])
    Broadcast(on) -> tagged("broadcast", [#("on", Bool(on))])
    Ping(sent) -> tagged("ping", [#("sent", Float(sent))])
  }
}

pub fn profile_to_value(p: BroadcastProfile) -> Value {
  Map([
    #("name", Str(p.name)),
    #("enabled", Bool(p.enabled)),
    #("serverType", Str(p.server_type)),
    #("host", Str(p.host)),
    #("port", Int(p.port)),
    #("mount", Str(p.mount)),
    #("login", Str(p.login)),
    #("password", Str(p.password)),
    #("streamName", Str(p.stream_name)),
    #("streamDescription", Str(p.stream_description)),
    #("streamGenre", Str(p.stream_genre)),
    #("streamWebsite", Str(p.stream_website)),
    #("streamPublic", Bool(p.stream_public)),
    #("format", Str(p.format)),
    #("bitrate", Int(p.bitrate)),
    #("channels", Str(p.channels)),
    #("reconnect", Bool(p.reconnect)),
    #("reconnectFirstDelay", Float(p.reconnect_first_delay)),
    #("reconnectPeriod", Float(p.reconnect_period)),
    #("limitReconnects", Bool(p.limit_reconnects)),
    #("maximumRetries", Int(p.maximum_retries)),
    #("metadataFormat", Str(p.metadata_format)),
    #("staticMetadata", Bool(p.static_metadata)),
    #("customArtist", Str(p.custom_artist)),
    #("customTitle", Str(p.custom_title)),
    #("oggDynamicUpdate", Bool(p.ogg_dynamic_update)),
  ])
}

fn connection_to_value(c: BroadcastConnection) -> Value {
  Map([
    #("name", Str(c.name)),
    #("status", Str(c.status)),
    #("error", opt(c.error, Str)),
    #("retries", Int(c.retries)),
  ])
}

fn server_to_value(s: BroadcastServer) -> Value {
  Map([#("url", Str(s.url)), #("listeners", Int(s.listeners))])
}

fn broadcast_to_value(b: BroadcastState) -> Value {
  Map([
    #("enabled", Bool(b.enabled)),
    #("status", Str(b.status)),
    #("connections", Array(list.map(b.connections, connection_to_value))),
    #("profiles", Array(list.map(b.profiles, profile_to_value))),
    #("server", opt(b.server, server_to_value)),
  ])
}

pub fn track_to_value(track: TrackRef) -> Value {
  Map([
    #("id", Str(track.id)),
    #("url", Str(track.url)),
    #("uploadId", Str(track.upload_id)),
    #("trackId", Str(track.track_id)),
    #("title", Str(track.title)),
    #("artist", Str(track.artist)),
    #("album", Str(track.album)),
    #("art", opt(track.art, Str)),
    #("duration", Float(track.duration)),
    #("key", opt(track.key, Str)),
    #("bpm", opt(track.bpm, Float)),
  ])
}

fn loop_to_value(loop: LoopState) -> Value {
  Map([
    #("start", Float(loop.start)),
    #("end", Float(loop.end)),
    #("beats", Float(loop.beats)),
  ])
}

fn fx_to_value(fx: FxState) -> Value {
  Map([
    #("kind", Str(fx.kind)),
    #("on", Bool(fx.on)),
    #("amount", Float(fx.amount)),
    #("param", Float(fx.param)),
    #("controls", Array(list.map(fx.controls, Float))),
  ])
}

pub fn deck_to_value(deck: DeckState) -> Value {
  let #(eq_high, eq_mid, eq_low) = deck.eq
  let #(kill_high, kill_mid, kill_low) = deck.kills
  Map([
    #("track", opt(deck.track, track_to_value)),
    #("loading", Bool(deck.loading)),
    #("error", opt(deck.error, Str)),
    #("duration", Float(deck.duration)),
    #("playing", Bool(deck.playing)),
    #("pitch", Float(deck.pitch)),
    #("bpm", opt(deck.bpm, Float)),
    #("key", opt(deck.key, Str)),
    #("beatOffset", Float(deck.beat_offset)),
    #("sync", Bool(deck.sync)),
    #("keylock", Bool(deck.keylock)),
    #("cue", Float(deck.cue)),
    #("hotcues", Array(list.map(deck.hotcues, opt(_, Float)))),
    #("loop", opt(deck.loop, loop_to_value)),
    #("loopBeats", Float(deck.loop_beats)),
    #("jumpBeats", Int(deck.jump_beats)),
    #("gain", Float(deck.gain)),
    #("eq", Array([Float(eq_high), Float(eq_mid), Float(eq_low)])),
    #("kills", Array([Bool(kill_high), Bool(kill_mid), Bool(kill_low)])),
    #("filter", Float(deck.filter)),
    #("fader", Float(deck.fader)),
    #("fx", fx_to_value(deck.fx)),
    #("headphones", Bool(deck.headphones)),
    #("replayGain", opt(deck.replay_gain, Float)),
  ])
}

fn mixer_to_value(mixer: MixerState) -> Value {
  Map([
    #("crossfader", Float(mixer.crossfader)),
    #("master", Float(mixer.master)),
    #("masterBpm", opt(mixer.master_bpm, Float)),
    #("masterMode", Str(mixer.master_mode)),
    #("masterManualBpm", Float(mixer.master_manual_bpm)),
    #("headphoneDevice", opt(mixer.headphone_device, Str)),
    #("headphoneDevices", Array(list.map(mixer.headphone_devices, Str))),
    #("broadcast", broadcast_to_value(mixer.broadcast)),
  ])
}

pub fn state_to_value(state: State) -> Value {
  Map([
    #("a", deck_to_value(state.a)),
    #("b", deck_to_value(state.b)),
    #("mixer", mixer_to_value(state.mixer)),
  ])
}

fn frame_to_value(frame: DeckFrame) -> Value {
  let #(left, right) = frame.levels
  Map([
    #("pos", Float(frame.pos)),
    #("playing", Bool(frame.playing)),
    #("rate", Float(frame.rate)),
    #("levels", Array([Float(left), Float(right)])),
  ])
}

pub fn event_to_value(event: Event) -> Value {
  case event {
    Welcome(v, name, sample_rate) ->
      tagged("welcome", [
        #("v", Int(v)),
        #("name", Str(name)),
        #("sampleRate", Int(sample_rate)),
      ])
    StateEvent(state) -> tagged("state", [#("state", state_to_value(state))])
    Peaks(deck, sample_rate, total, offset, bins) ->
      tagged("peaks", [
        #("deck", Str(deck)),
        #("sampleRate", Int(sample_rate)),
        #("total", Int(total)),
        #("offset", Int(offset)),
        #("bins", Bin(bins)),
      ])
    Frame(clock, a, b, master) ->
      tagged("frame", [
        #("clock", Float(clock)),
        #("a", frame_to_value(a)),
        #("b", frame_to_value(b)),
        #("master", Float(master)),
      ])
    Pong(sent, clock) ->
      tagged("pong", [#("sent", Float(sent)), #("clock", Float(clock))])
    ErrorEvent(message) -> tagged("error", [#("message", Str(message))])
  }
}

// ── Decoding ────────────────────────────────────────────────────────────────

type Fields =
  List(#(String, Value))

fn fields(value: Value) -> Result(Fields, String) {
  case value {
    Map(entries) -> Ok(entries)
    _ -> Error("protocol: expected a map")
  }
}

fn get(fields: Fields, key: String) -> Result(Value, String) {
  case list.key_find(fields, key) {
    Ok(value) -> Ok(value)
    Error(_) -> Error("protocol: missing field " <> key)
  }
}

fn as_string(value: Value, key: String) -> Result(String, String) {
  case value {
    Str(s) -> Ok(s)
    _ -> Error("protocol: " <> key <> " is not a string")
  }
}

/// Numbers may arrive in any MessagePack format: a console writes integral
/// floats as ints, the engine writes float32.
fn as_float(value: Value, key: String) -> Result(Float, String) {
  case value {
    Float(f) -> Ok(f)
    Int(n) -> Ok(int.to_float(n))
    _ -> Error("protocol: " <> key <> " is not a number")
  }
}

fn as_int(value: Value, key: String) -> Result(Int, String) {
  case value {
    Int(n) -> Ok(n)
    Float(f) -> {
      let n = float.truncate(f)
      case int.to_float(n) == f {
        True -> Ok(n)
        False -> Error("protocol: " <> key <> " is not an integer")
      }
    }
    _ -> Error("protocol: " <> key <> " is not an integer")
  }
}

fn as_bool(value: Value, key: String) -> Result(Bool, String) {
  case value {
    Bool(b) -> Ok(b)
    _ -> Error("protocol: " <> key <> " is not a boolean")
  }
}

fn as_bin(value: Value, key: String) -> Result(BitArray, String) {
  case value {
    Bin(b) -> Ok(b)
    _ -> Error("protocol: " <> key <> " is not a byte string")
  }
}

fn as_list(value: Value, key: String) -> Result(List(Value), String) {
  case value {
    Array(items) -> Ok(items)
    _ -> Error("protocol: " <> key <> " is not an array")
  }
}

fn string(fields: Fields, key: String) -> Result(String, String) {
  get(fields, key) |> result.try(as_string(_, key))
}

fn float_field(fields: Fields, key: String) -> Result(Float, String) {
  get(fields, key) |> result.try(as_float(_, key))
}

fn int_field(fields: Fields, key: String) -> Result(Int, String) {
  get(fields, key) |> result.try(as_int(_, key))
}

fn bool_field(fields: Fields, key: String) -> Result(Bool, String) {
  get(fields, key) |> result.try(as_bool(_, key))
}

/// A field that may be absent or nil.
fn optional(
  fields: Fields,
  key: String,
  parse: fn(Value, String) -> Result(a, String),
) -> Result(Option(a), String) {
  case list.key_find(fields, key) {
    Error(_) | Ok(Null) -> Ok(None)
    Ok(value) -> parse(value, key) |> result.map(Some)
  }
}

/// A string the Rust side fills with "" when absent (`serde(default)`).
fn string_or_empty(fields: Fields, key: String) -> Result(String, String) {
  case list.key_find(fields, key) {
    Error(_) | Ok(Null) -> Ok("")
    Ok(value) -> as_string(value, key)
  }
}

pub fn track_from_value(value: Value) -> Result(TrackRef, String) {
  use f <- result.try(fields(value))
  use id <- result.try(string_or_empty(f, "id"))
  use url <- result.try(string_or_empty(f, "url"))
  use upload_id <- result.try(string_or_empty(f, "uploadId"))
  use track_id <- result.try(string_or_empty(f, "trackId"))
  use title <- result.try(string_or_empty(f, "title"))
  use artist <- result.try(string_or_empty(f, "artist"))
  use album <- result.try(string_or_empty(f, "album"))
  use art <- result.try(optional(f, "art", as_string))
  use duration <- result.try(
    optional(f, "duration", as_float) |> result.map(option.unwrap(_, 0.0)),
  )
  use key <- result.try(optional(f, "key", as_string))
  use bpm <- result.try(optional(f, "bpm", as_float))
  Ok(TrackRef(
    id:,
    url:,
    upload_id:,
    track_id:,
    title:,
    artist:,
    album:,
    art:,
    duration:,
    key:,
    bpm:,
  ))
}

pub fn command_from_value(value: Value) -> Result(Command, String) {
  use f <- result.try(fields(value))
  use t <- result.try(string(f, "t"))
  let deck = fn() { string(f, "deck") }
  case t {
    "hello" -> int_field(f, "v") |> result.map(Hello)
    "load" -> {
      use deck <- result.try(deck())
      use track <- result.try(get(f, "track") |> result.try(track_from_value))
      Ok(Load(deck, track))
    }
    "unload" -> deck() |> result.map(Unload)
    "play" -> deck() |> result.map(Play)
    "pause" -> deck() |> result.map(Pause)
    "toggle" -> deck() |> result.map(Toggle)
    "cue_press" -> deck() |> result.map(CuePress)
    "cue_release" -> deck() |> result.map(CueRelease)
    "seek" -> {
      use deck <- result.try(deck())
      use seconds <- result.try(float_field(f, "seconds"))
      Ok(Seek(deck, seconds))
    }
    "pitch" -> {
      use deck <- result.try(deck())
      use percent <- result.try(float_field(f, "percent"))
      Ok(Pitch(deck, percent))
    }
    "bend" -> {
      use deck <- result.try(deck())
      use direction <- result.try(int_field(f, "direction"))
      Ok(Bend(deck, direction))
    }
    "scrub" -> {
      use deck <- result.try(deck())
      use rate <- result.try(optional(f, "rate", as_float))
      Ok(Scrub(deck, rate))
    }
    "backspin" -> deck() |> result.map(Backspin)
    "hotcue" -> {
      use deck <- result.try(deck())
      use index <- result.try(int_field(f, "index"))
      Ok(Hotcue(deck, index))
    }
    "hotcue_clear" -> {
      use deck <- result.try(deck())
      use index <- result.try(int_field(f, "index"))
      Ok(HotcueClear(deck, index))
    }
    "loop_toggle" -> deck() |> result.map(LoopToggle)
    "loop_resize" -> {
      use deck <- result.try(deck())
      use double <- result.try(bool_field(f, "double"))
      Ok(LoopResize(deck, double))
    }
    "jump_cycle" -> deck() |> result.map(JumpCycle)
    "beat_jump" -> {
      use deck <- result.try(deck())
      use direction <- result.try(int_field(f, "direction"))
      Ok(BeatJump(deck, direction))
    }
    "downbeat_here" -> deck() |> result.map(DownbeatHere)
    "sync" -> {
      use deck <- result.try(deck())
      use on <- result.try(bool_field(f, "on"))
      Ok(Sync(deck, on))
    }
    "keylock" -> {
      use deck <- result.try(deck())
      use on <- result.try(bool_field(f, "on"))
      Ok(Keylock(deck, on))
    }
    "fx" -> {
      use deck <- result.try(deck())
      use kind <- result.try(string(f, "kind"))
      use on <- result.try(bool_field(f, "on"))
      use amount <- result.try(float_field(f, "amount"))
      use param <- result.try(float_field(f, "param"))
      use controls <- result.try(fx_controls(f))
      Ok(Fx(deck, kind, on, amount, param, controls))
    }
    "headphones" -> {
      use deck <- result.try(deck())
      use on <- result.try(bool_field(f, "on"))
      Ok(Headphones(deck, on))
    }
    "headphone_device" ->
      optional(f, "name", as_string) |> result.map(HeadphoneDevice)
    "broadcast_profiles" ->
      get(f, "profiles")
      |> result.try(as_list(_, "profiles"))
      |> result.try(list.try_map(_, profile_from_value))
      |> result.map(BroadcastProfiles)
    "broadcast" -> bool_field(f, "on") |> result.map(Broadcast)
    "master_mode" -> {
      use mode <- result.try(string(f, "mode"))
      use bpm <- result.try(float_field(f, "bpm"))
      Ok(MasterMode(mode, bpm))
    }
    "eq" -> {
      use deck <- result.try(deck())
      use band <- result.try(int_field(f, "band"))
      use value <- result.try(float_field(f, "value"))
      Ok(Eq(deck, band, value))
    }
    "kill" -> {
      use deck <- result.try(deck())
      use band <- result.try(int_field(f, "band"))
      use on <- result.try(bool_field(f, "on"))
      Ok(Kill(deck, band, on))
    }
    "gain" -> {
      use deck <- result.try(deck())
      use value <- result.try(float_field(f, "value"))
      Ok(Gain(deck, value))
    }
    "filter" -> {
      use deck <- result.try(deck())
      use value <- result.try(float_field(f, "value"))
      Ok(Filter(deck, value))
    }
    "fader" -> {
      use deck <- result.try(deck())
      use value <- result.try(float_field(f, "value"))
      Ok(Fader(deck, value))
    }
    "crossfader" -> float_field(f, "value") |> result.map(Crossfader)
    "master" -> float_field(f, "value") |> result.map(Master)
    "ping" -> float_field(f, "sent") |> result.map(Ping)
    other -> Error("protocol: unknown command " <> other)
  }
}

fn loop_from_value(value: Value, _key: String) -> Result(LoopState, String) {
  use f <- result.try(fields(value))
  use start <- result.try(float_field(f, "start"))
  use end <- result.try(float_field(f, "end"))
  use beats <- result.try(float_field(f, "beats"))
  Ok(LoopState(start:, end:, beats:))
}

fn fx_controls(f: Fields) -> Result(List(Float), String) {
  use values <- result.try(optional(f, "controls", as_list))
  option.unwrap(values, [])
  |> list.take(8)
  |> list.try_map(as_float(_, "controls"))
}

fn fx_from_value(value: Value) -> Result(FxState, String) {
  use f <- result.try(fields(value))
  use kind <- result.try(string(f, "kind"))
  use on <- result.try(bool_field(f, "on"))
  use amount <- result.try(float_field(f, "amount"))
  use param <- result.try(float_field(f, "param"))
  use controls <- result.try(fx_controls(f))
  Ok(FxState(kind:, on:, amount:, param:, controls:))
}

fn three(
  value: Value,
  key: String,
  parse: fn(Value, String) -> Result(a, String),
) -> Result(#(a, a, a), String) {
  use items <- result.try(as_list(value, key))
  case items {
    [x, y, z] -> {
      use x <- result.try(parse(x, key))
      use y <- result.try(parse(y, key))
      use z <- result.try(parse(z, key))
      Ok(#(x, y, z))
    }
    _ -> Error("protocol: " <> key <> " needs three entries")
  }
}

fn two(
  value: Value,
  key: String,
  parse: fn(Value, String) -> Result(a, String),
) -> Result(#(a, a), String) {
  use items <- result.try(as_list(value, key))
  case items {
    [x, y] -> {
      use x <- result.try(parse(x, key))
      use y <- result.try(parse(y, key))
      Ok(#(x, y))
    }
    _ -> Error("protocol: " <> key <> " needs two entries")
  }
}

pub fn deck_from_value(value: Value) -> Result(DeckState, String) {
  use f <- result.try(fields(value))
  use track <- result.try(
    optional(f, "track", fn(v, _) { track_from_value(v) }),
  )
  use loading <- result.try(bool_field(f, "loading"))
  use error <- result.try(optional(f, "error", as_string))
  use duration <- result.try(float_field(f, "duration"))
  use playing <- result.try(bool_field(f, "playing"))
  use pitch <- result.try(float_field(f, "pitch"))
  use bpm <- result.try(optional(f, "bpm", as_float))
  use key <- result.try(optional(f, "key", as_string))
  use beat_offset <- result.try(float_field(f, "beatOffset"))
  use sync <- result.try(bool_field(f, "sync"))
  use keylock <- result.try(bool_field(f, "keylock"))
  use cue <- result.try(float_field(f, "cue"))
  use hotcues <- result.try(
    get(f, "hotcues")
    |> result.try(as_list(_, "hotcues"))
    |> result.try(
      list.try_map(_, fn(v) {
        case v {
          Null -> Ok(None)
          other -> as_float(other, "hotcues") |> result.map(Some)
        }
      }),
    ),
  )
  use loop <- result.try(optional(f, "loop", loop_from_value))
  use loop_beats <- result.try(float_field(f, "loopBeats"))
  use jump_beats <- result.try(int_field(f, "jumpBeats"))
  use gain <- result.try(float_field(f, "gain"))
  use eq <- result.try(get(f, "eq") |> result.try(three(_, "eq", as_float)))
  use kills <- result.try(
    get(f, "kills") |> result.try(three(_, "kills", as_bool)),
  )
  use filter <- result.try(float_field(f, "filter"))
  use fader <- result.try(float_field(f, "fader"))
  use fx <- result.try(get(f, "fx") |> result.try(fx_from_value))
  use headphones <- result.try(bool_field(f, "headphones"))
  use replay_gain <- result.try(optional(f, "replayGain", as_float))
  Ok(DeckState(
    track:,
    loading:,
    error:,
    duration:,
    playing:,
    pitch:,
    bpm:,
    key:,
    beat_offset:,
    sync:,
    keylock:,
    cue:,
    hotcues:,
    loop:,
    loop_beats:,
    jump_beats:,
    gain:,
    eq:,
    kills:,
    filter:,
    fader:,
    fx:,
    headphones:,
    replay_gain:,
  ))
}

pub fn profile_from_value(value: Value) -> Result(BroadcastProfile, String) {
  use f <- result.try(fields(value))
  use name <- result.try(string(f, "name"))
  use enabled <- result.try(bool_field(f, "enabled"))
  use server_type <- result.try(string(f, "serverType"))
  use host <- result.try(string(f, "host"))
  use port <- result.try(int_field(f, "port"))
  use mount <- result.try(string(f, "mount"))
  use login <- result.try(string(f, "login"))
  use password <- result.try(string(f, "password"))
  use stream_name <- result.try(string(f, "streamName"))
  use stream_description <- result.try(string(f, "streamDescription"))
  use stream_genre <- result.try(string(f, "streamGenre"))
  use stream_website <- result.try(string(f, "streamWebsite"))
  use stream_public <- result.try(bool_field(f, "streamPublic"))
  use format <- result.try(string(f, "format"))
  use bitrate <- result.try(int_field(f, "bitrate"))
  use channels <- result.try(string(f, "channels"))
  use reconnect <- result.try(bool_field(f, "reconnect"))
  use reconnect_first_delay <- result.try(float_field(f, "reconnectFirstDelay"))
  use reconnect_period <- result.try(float_field(f, "reconnectPeriod"))
  use limit_reconnects <- result.try(bool_field(f, "limitReconnects"))
  use maximum_retries <- result.try(int_field(f, "maximumRetries"))
  use metadata_format <- result.try(string(f, "metadataFormat"))
  use static_metadata <- result.try(bool_field(f, "staticMetadata"))
  use custom_artist <- result.try(string(f, "customArtist"))
  use custom_title <- result.try(string(f, "customTitle"))
  use ogg_dynamic_update <- result.try(bool_field(f, "oggDynamicUpdate"))
  Ok(BroadcastProfile(
    name:,
    enabled:,
    server_type:,
    host:,
    port:,
    mount:,
    login:,
    password:,
    stream_name:,
    stream_description:,
    stream_genre:,
    stream_website:,
    stream_public:,
    format:,
    bitrate:,
    channels:,
    reconnect:,
    reconnect_first_delay:,
    reconnect_period:,
    limit_reconnects:,
    maximum_retries:,
    metadata_format:,
    static_metadata:,
    custom_artist:,
    custom_title:,
    ogg_dynamic_update:,
  ))
}

fn connection_from_value(value: Value) -> Result(BroadcastConnection, String) {
  use f <- result.try(fields(value))
  use name <- result.try(string(f, "name"))
  use status <- result.try(string(f, "status"))
  use error <- result.try(optional(f, "error", as_string))
  use retries <- result.try(int_field(f, "retries"))
  Ok(BroadcastConnection(name:, status:, error:, retries:))
}

fn broadcast_from_value(value: Value) -> Result(BroadcastState, String) {
  use f <- result.try(fields(value))
  use enabled <- result.try(bool_field(f, "enabled"))
  use status <- result.try(string(f, "status"))
  use connections <- result.try(
    get(f, "connections")
    |> result.try(as_list(_, "connections"))
    |> result.try(list.try_map(_, connection_from_value)),
  )
  use profiles <- result.try(
    get(f, "profiles")
    |> result.try(as_list(_, "profiles"))
    |> result.try(list.try_map(_, profile_from_value)),
  )
  use server <- result.try(
    optional(f, "server", fn(v, _) { server_from_value(v) }),
  )
  Ok(BroadcastState(enabled:, status:, connections:, profiles:, server:))
}

fn server_from_value(value: Value) -> Result(BroadcastServer, String) {
  use f <- result.try(fields(value))
  use url <- result.try(string(f, "url"))
  use listeners <- result.try(int_field(f, "listeners"))
  Ok(BroadcastServer(url:, listeners:))
}

fn mixer_from_value(value: Value) -> Result(MixerState, String) {
  use f <- result.try(fields(value))
  use crossfader <- result.try(float_field(f, "crossfader"))
  use master <- result.try(float_field(f, "master"))
  use master_bpm <- result.try(optional(f, "masterBpm", as_float))
  use master_mode <- result.try(string(f, "masterMode"))
  use master_manual_bpm <- result.try(float_field(f, "masterManualBpm"))
  use headphone_device <- result.try(optional(f, "headphoneDevice", as_string))
  use headphone_devices <- result.try(
    get(f, "headphoneDevices")
    |> result.try(as_list(_, "headphoneDevices"))
    |> result.try(list.try_map(_, as_string(_, "headphoneDevices"))),
  )
  // Engines from before live broadcasting send no `broadcast`.
  use broadcast <- result.try(
    optional(f, "broadcast", fn(v, _) { broadcast_from_value(v) })
    |> result.map(option.unwrap(_, no_broadcast)),
  )
  Ok(MixerState(
    crossfader:,
    master:,
    master_bpm:,
    master_mode:,
    master_manual_bpm:,
    headphone_device:,
    headphone_devices:,
    broadcast:,
  ))
}

pub fn state_from_value(value: Value) -> Result(State, String) {
  use f <- result.try(fields(value))
  use a <- result.try(get(f, "a") |> result.try(deck_from_value))
  use b <- result.try(get(f, "b") |> result.try(deck_from_value))
  use mixer <- result.try(get(f, "mixer") |> result.try(mixer_from_value))
  Ok(State(a:, b:, mixer:))
}

fn frame_from_value(value: Value) -> Result(DeckFrame, String) {
  use f <- result.try(fields(value))
  use pos <- result.try(float_field(f, "pos"))
  use playing <- result.try(bool_field(f, "playing"))
  use rate <- result.try(float_field(f, "rate"))
  use levels <- result.try(
    get(f, "levels") |> result.try(two(_, "levels", as_float)),
  )
  Ok(DeckFrame(pos:, playing:, rate:, levels:))
}

pub fn event_from_value(value: Value) -> Result(Event, String) {
  use f <- result.try(fields(value))
  use t <- result.try(string(f, "t"))
  case t {
    "welcome" -> {
      use v <- result.try(int_field(f, "v"))
      use name <- result.try(string(f, "name"))
      use sample_rate <- result.try(int_field(f, "sampleRate"))
      Ok(Welcome(v, name, sample_rate))
    }
    "state" ->
      get(f, "state") |> result.try(state_from_value) |> result.map(StateEvent)
    "peaks" -> {
      use deck <- result.try(string(f, "deck"))
      use sample_rate <- result.try(int_field(f, "sampleRate"))
      use total <- result.try(int_field(f, "total"))
      use offset <- result.try(int_field(f, "offset"))
      use bins <- result.try(get(f, "bins") |> result.try(as_bin(_, "bins")))
      Ok(Peaks(deck, sample_rate, total, offset, bins))
    }
    "frame" -> {
      use clock <- result.try(float_field(f, "clock"))
      use a <- result.try(get(f, "a") |> result.try(frame_from_value))
      use b <- result.try(get(f, "b") |> result.try(frame_from_value))
      use master <- result.try(float_field(f, "master"))
      Ok(Frame(clock, a, b, master))
    }
    "pong" -> {
      use sent <- result.try(float_field(f, "sent"))
      use clock <- result.try(float_field(f, "clock"))
      Ok(Pong(sent, clock))
    }
    "error" -> string(f, "message") |> result.map(ErrorEvent)
    other -> Error("protocol: unknown event " <> other)
  }
}
