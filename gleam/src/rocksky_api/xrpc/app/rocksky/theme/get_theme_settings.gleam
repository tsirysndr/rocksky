import gleam/javascript/promise
import gleam/option.{None, Some}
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
    "app.rocksky.theme.getThemeSettings",
    Some(auth.verifier(ctx)),
    fn(req) {
      case handler.params(req, models.get_theme_settings_params_decoder()) {
        Error(e) -> promise.resolve(xrpc_server.fail(e))
        Ok(params) ->
          case params.did, handler.caller(req) {
            None, None ->
              promise.resolve(xrpc_server.Fail(
                401,
                "AuthRequired",
                "Provide a `did` param for public access or include an auth token.",
              ))
            requested, caller -> {
              let empty = models.new_theme_settings_view([], repo.now())
              let options =
                handler.options("getThemeSettings")
                |> handler.no_retry
                |> handler.on_error(
                  handler.Fallback(models.encode_theme_settings_view(empty)),
                )
              use <- handler.run(options)
              let actor = option.unwrap(option.or(requested, caller), "")
              use user <- task.then(users.user_by_did_or_handle(ctx, actor))
              use view <- task.map(case user {
                None -> task.ok(empty)
                Some(user) -> settings.load(ctx, user.id)
              })
              models.encode_theme_settings_view(view)
            }
          }
      }
    },
  )
}
