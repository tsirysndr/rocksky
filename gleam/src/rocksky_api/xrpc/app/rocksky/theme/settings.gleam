//// Appearance settings are rows in `user_theme_settings`: one per user, the
//// theme in use and their custom themes as JSON. Kept in the database rather
//// than in a repo record so no extra OAuth scope is needed and every signed-in
//// session can read and write them.

import gleam/dynamic/decode
import gleam/json
import gleam/option.{type Option, None, Some}
import gleam/result
import rocksky_api/context.{type Context}
import rocksky_api/db/row
import rocksky_api/drizzle/orm.{
  eq, from, insert, one, returning_one, set, update, where,
}
import rocksky_api/drizzle/schema/user_theme_settings as t
import rocksky_api/lexicon/models.{type ThemeSettingsView, ThemeSettingsView}
import rocksky_api/lib/repo_settings as repo
import rocksky_api/node/js
import rocksky_api/schema/user_theme_settings.{type UserThemeSetting}
import rocksky_api/task.{type Task}

fn themes_of(row: UserThemeSetting) -> List(models.ThemeCustomTheme) {
  decode.run(row.themes, decode.list(models.theme_custom_theme_decoder()))
  |> result.unwrap([])
}

fn view(row: UserThemeSetting) -> ThemeSettingsView {
  ThemeSettingsView(
    current_theme: row.current_theme,
    themes: themes_of(row),
    created_at: row.iso8601(row.created_at),
    updated_at: Some(row.iso8601(row.updated_at)),
  )
}

fn themes_json(themes: List(models.ThemeCustomTheme)) {
  json.array(themes, models.encode_theme_custom_theme) |> js.coerce
}

fn existing(ctx: Context, user_id: String) -> Task(Option(UserThemeSetting)) {
  let table = t.table()
  from(table) |> where(eq(t.user_id(table), user_id)) |> one(ctx.db)
}

/// The stored settings, or an empty view for a user who never saved any.
pub fn load(ctx: Context, user_id: String) -> Task(ThemeSettingsView) {
  use row <- task.map(existing(ctx, user_id))
  case row {
    Some(row) -> view(row)
    None -> models.new_theme_settings_view([], repo.now())
  }
}

/// Fields the client sent replace the stored ones; the rest stay.
pub fn save(
  ctx: Context,
  user_id: String,
  input: models.PutThemeSettingsInput,
) -> Task(ThemeSettingsView) {
  let table = t.table()
  use stored <- task.then(existing(ctx, user_id))
  let current =
    repo.prefer(
      input.current_theme,
      option.then(stored, fn(r) { r.current_theme }),
    )
  let themes =
    option.lazy_unwrap(input.themes, fn() {
      option.map(stored, themes_of) |> option.unwrap([])
    })
  let assignments = [
    set(t.current_theme(table), current),
    set(t.themes(table), themes_json(themes)),
    set(t.updated_at(table), row.from_unix_ms(js.now_ms())),
  ]
  use row <- task.map(case stored {
    Some(_) ->
      update(table, assignments, eq(t.user_id(table), user_id))
      |> returning_one(ctx.db, "Theme settings update failed")
    None ->
      insert(table, [set(t.user_id(table), user_id), ..assignments])
      |> returning_one(ctx.db, "Theme settings insert failed")
  })
  view(row)
}
