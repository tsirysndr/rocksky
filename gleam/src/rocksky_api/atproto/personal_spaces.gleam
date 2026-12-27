import gleam/javascript/promise.{type Promise}
import gleam/option.{Some, is_some}
import rocksky_api/atproto/agent.{type Agent}
import rocksky_api/auth/store.{type Store}
import rocksky_api/context.{type Context}
import rocksky_api/drizzle/orm.{eq, field, one, select, where}
import rocksky_api/drizzle/schema/navidrome_playlists as np
import rocksky_api/lib/agent as sessions
import rocksky_api/lib/track.{type Track}
import rocksky_api/node/hono
import rocksky_api/node/js.{type Exception}
import rocksky_api/task.{type Task}

@external(javascript, "./personal_spaces_ffi.mjs", "app")
fn routes(
  store: Store,
  secret: String,
  factory: fn(String) -> Task(Agent),
  mirrored: fn(String) -> Task(Bool),
) -> hono.App

pub fn app(ctx: Context) {
  routes(ctx.sqlite, ctx.env.jwt_secret, sessions.require(ctx, _), fn(uri) {
    let table = np.table()
    select(table, field("id", np.id(table)))
    |> where(eq(np.uri(table), Some(uri)))
    |> one(ctx.db)
    |> task.map(is_some)
  })
}

@external(javascript, "./personal_spaces_ffi.mjs", "enabled")
fn enabled(
  store: Store,
  did: String,
  key: String,
) -> Promise(Result(Bool, Exception))

pub fn private_at(ctx: Context, did: String, key: String) {
  enabled(ctx.sqlite, did, key) |> task.attempt_result
}

pub fn public_playback(
  ctx: Context,
  did: String,
  hidden: a,
  show: fn() -> Task(a),
) {
  use private <- task.then(private_at(ctx, did, ""))
  case private {
    True -> task.ok(hidden)
    False -> show()
  }
}

@external(javascript, "./personal_spaces_ffi.mjs", "save")
fn save(
  agent: Agent,
  did: String,
  track: Track,
  timestamp: Int,
  key: String,
) -> Promise(Result(Nil, Exception))

pub fn save_listen(agent: Agent, did: String, track: Track, key: String) {
  save(agent, did, track, option.unwrap(track.timestamp, 0), key)
  |> task.attempt_result
}
