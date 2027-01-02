import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode
import gleam/json.{type Json}
import gleam/option.{None, Some}
import rocksky_api/atproto/agent.{type Agent}
import rocksky_api/context.{type Context}
import rocksky_api/drizzle/orm.{eq, field, one, select, where}
import rocksky_api/drizzle/schema/users as u
import rocksky_api/error
import rocksky_api/lib/agent as sessions
import rocksky_api/node/xrpc_server.{type Server}
import rocksky_api/task.{type Task}
import rocksky_api/xrpc/auth
import rocksky_api/xrpc/handler

@external(javascript, "../../../../atproto/event_publisher_ffi.mjs", "canPublish")
fn allowed(did: String, handle: String) -> Bool

@external(javascript, "../../../../atproto/event_publisher_ffi.mjs", "publish")
fn publish(
  agent: Agent,
  did: String,
  handle: String,
  input: Dynamic,
) -> Task(Json)

pub fn register(server: Server, ctx: Context) {
  xrpc_server.method(
    server,
    "app.rocksky.event.createEvent",
    Some(auth.verifier(ctx)),
    fn(req) {
      use input <- handler.procedure_body(
        req,
        handler.options("createEvent")
          |> handler.no_retry
          |> handler.timeout(45_000)
          |> handler.on_error(handler.Propagate),
        decode.dynamic,
      )
      use did <- task.then(handler.authenticated(req) |> task.from_result)
      create(ctx, did, input, sessions.create)
    },
  )
}

pub fn create(ctx: Context, did: String, input: Dynamic, factory) {
  let users = u.table()
  use handle <- task.then(
    select(users, field("handle", u.handle(users)))
    |> where(eq(u.did(users), did))
    |> one(ctx.db),
  )
  let denied = error.Forbidden("Event publishing is restricted.")
  case handle {
    None -> task.fail(denied)
    Some(handle) ->
      case allowed(did, handle) {
        False -> task.fail(denied)
        True -> {
          use session <- task.then(factory(ctx, did))
          case session {
            None ->
              task.fail(error.Unauthorized("Sign in again to publish events."))
            Some(agent) -> publish(agent, did, handle, input)
          }
        }
      }
  }
}
