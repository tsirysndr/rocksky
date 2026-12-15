//// `GET /now-playing/stream?did=`: the profile bar's two sources as one event
//// stream. The per-profile watcher lives in sse_ffi.mjs; this module only
//// owns the connection: subscribe, heartbeat, tear down.

import gleam/int
import gleam/javascript/promise
import gleam/option.{None, Some}
import rocksky_api/context.{type Context}
import rocksky_api/node/hono
import rocksky_api/node/map

@external(javascript, "./sse_ffi.mjs", "subscribe")
fn subscribe(
  base: String,
  did: String,
  listener: fn(String) -> Nil,
) -> fn() -> Nil

pub fn app(ctx: Context) {
  hono.new()
  |> hono.get("/stream", fn(c) {
    case hono.query(c, "did") {
      None | Some("") -> promise.resolve(hono.text(c, "Missing did", 400))
      Some(did) ->
        promise.resolve(
          hono.stream_sse(c, fn(stream) {
            let state = map.new()
            let closed = fn() { option.unwrap(map.get(state, "closed"), False) }
            let unsubscribe =
              subscribe(
                "http://127.0.0.1:" <> int.to_string(ctx.env.port),
                did,
                fn(json) {
                  let _ = hono.write_sse(stream, "now-playing", json)
                  Nil
                },
              )
            let close = fn() {
              case closed() {
                True -> Nil
                False -> {
                  map.set(state, "closed", True)
                  unsubscribe()
                }
              }
            }
            hono.on_abort(stream, close)
            heartbeat(stream, closed, close)
          }),
        )
    }
  })
}

// Keeps intermediary proxies from dropping an idle connection.
fn heartbeat(stream: hono.Stream, closed: fn() -> Bool, close: fn() -> Nil) {
  case closed() {
    True -> promise.resolve(Nil)
    False -> {
      use _ <- promise.await(hono.stream_sleep(stream, 25_000))
      case closed() {
        True -> promise.resolve(Nil)
        False -> {
          use written <- promise.await(hono.write_sse(stream, "ping", ""))
          case written {
            Error(_) -> {
              close()
              promise.resolve(Nil)
            }
            Ok(_) -> heartbeat(stream, closed, close)
          }
        }
      }
    }
  }
}
