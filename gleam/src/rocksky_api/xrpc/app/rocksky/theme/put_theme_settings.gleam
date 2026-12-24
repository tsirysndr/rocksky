import gleam/option.{Some}
import rocksky_api/atproto/agent as atp
import rocksky_api/context.{type Context}
import rocksky_api/lexicon/models.{type ThemeSettingsView, ThemeSettingsView}
import rocksky_api/lib/agent
import rocksky_api/lib/repo_settings as repo
import rocksky_api/node/xrpc_server.{type Server}
import rocksky_api/task
import rocksky_api/xrpc/auth
import rocksky_api/xrpc/handler

const collection = "app.rocksky.theme.settings"

/// Fields the client sent replace the stored ones; the rest stay as they were.
fn patch(
  input: models.PutThemeSettingsInput,
  stored: ThemeSettingsView,
  now: String,
) -> ThemeSettingsView {
  ThemeSettingsView(
    ..stored,
    current_theme: repo.prefer(input.current_theme, stored.current_theme),
    themes: option.unwrap(input.themes, stored.themes),
    updated_at: Some(now),
  )
}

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
      use agent <- task.then(agent.require(ctx, did))
      use existing <- task.then(repo.existing(agent, did, collection, "self"))
      let stored =
        repo.decoded(existing, models.theme_settings_view_decoder())
        |> option.unwrap(models.new_theme_settings_view([], repo.now()))
      let record = patch(input, stored, repo.now())
      let body = models.encode_theme_settings_view(record)
      use _ <- task.map(
        task.attempt_result(atp.put_record_unchecked(
          agent,
          did,
          collection,
          "self",
          repo.record(collection, body),
          option.then(existing, fn(r) { r.cid }),
        )),
      )
      body
    },
  )
}
