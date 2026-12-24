import gleam/option.{Some}
import rocksky_api/context.{type Context}
import rocksky_api/lexicon/models
import rocksky_api/lib/auth as users
import rocksky_api/lib/repo_settings as repo
import rocksky_api/node/xrpc_server.{type Server}
import rocksky_api/task
import rocksky_api/xrpc/app/rocksky/theme/settings
import rocksky_api/xrpc/auth
import rocksky_api/xrpc/handler

pub fn register(server: Server, ctx: Context) -> Nil {
  xrpc_server.method(
    server,
    "app.rocksky.theme.putThemeSettings",
    Some(auth.verifier(ctx)),
    fn(req) {
      let fallback =
        models.new_theme_settings_view([], repo.now())
        |> models.encode_theme_settings_view
      let options =
        handler.options("putThemeSettings")
        |> handler.no_retry
        |> handler.on_error(handler.Fallback(fallback))
      use input <- handler.procedure_body(
        req,
        options,
        models.put_theme_settings_input_decoder(),
      )
      use did <- task.then(task.from_result(handler.authenticated(req)))
      use user <- task.then(users.require_user(ctx, did))
      use view <- task.map(settings.save(ctx, user.id, input))
      models.encode_theme_settings_view(view)
    },
  )
}
