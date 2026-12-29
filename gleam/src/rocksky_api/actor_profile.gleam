import rocksky_api/atproto/agent.{type Agent}
import rocksky_api/atproto/identity.{type Resolver}
import rocksky_api/context.{type Context}
import rocksky_api/lib/agent as sessions
import rocksky_api/node/hono
import rocksky_api/task.{type Task}

@external(javascript, "./actor_profile_ffi.mjs", "routes")
fn routes(
  resolver: Resolver,
  secret: String,
  agent: fn(String) -> Task(Agent),
) -> hono.App

pub fn app(ctx: Context) {
  routes(ctx.resolver, ctx.env.jwt_secret, sessions.require(ctx, _))
}
