import gleam/bool
import gleam/json
import gleam/list
import gleam/option.{None, Some}
import gleam/result
import gleam/string
import gleam/uri
import rocksky_api/context.{type Context}
import rocksky_api/error
import rocksky_api/lexicon/models.{type EventView}
import rocksky_api/lib/event_view
import rocksky_api/task

@external(javascript, "./event_ffi.mjs", "validEventPath")
fn valid_path(authority: String, key: String) -> Bool

@external(javascript, "./event_ffi.mjs", "eventDate")
fn event_date(value: String) -> String

@external(javascript, "./event_ffi.mjs", "cardImage")
fn card_image(sources: List(String)) -> String

pub fn retrieve(ctx: Context, authority: String, key: String) {
  use <- bool.guard(
    !valid_path(authority, key),
    task.fail(error.InvalidRequest("Invalid event path")),
  )
  let uri = "at://" <> authority <> "/community.lexicon.calendar.event/" <> key
  let missing = error.NotFound("OG Service: event not found.")
  use row <- task.then(event_view.find(ctx, uri))
  case row {
    None -> task.fail(missing)
    Some(row) -> {
      use events <- task.then(event_view.hydrate(ctx, [row], None))
      case events {
        [event, ..] -> task.ok(metadata(event))
        [] -> task.fail(missing)
      }
    }
  }
}

pub fn metadata(event: EventView) {
  let place =
    event.locations
    |> list.find(fn(p) { p.locality != None })
    |> result.or(list.first(event.locations))
  let venue = case event.mode, place {
    Some("community.lexicon.calendar.event#virtual"), _ -> "Online"
    _, Ok(p) ->
      option.values([p.name, p.locality, p.region, p.country])
      |> string.join(", ")
    _, _ -> ""
  }
  let status = case event.status {
    Some("community.lexicon.calendar.event#cancelled") -> "CANCELLED"
    Some("community.lexicon.calendar.event#postponed") -> "POSTPONED"
    Some("community.lexicon.calendar.event#rescheduled") -> "RESCHEDULED"
    _ -> ""
  }
  let description =
    [status, event_date(option.unwrap(event.starts_at, "")), venue]
    |> list.filter(fn(x) { x != "" })
    |> string.join(" · ")
  let media = option.unwrap(event.media, [])
  let headers = list.filter(media, fn(m) { m.role == "header" })
  let image =
    list.flatten([
      list.map(headers, fn(m) { m.url }),
      option.values([event.image_url]),
      list.map(media, fn(m) { m.url }),
      list.map(event.artists, fn(a) { a.picture }) |> option.values,
    ])
    |> card_image
  let authority = option.unwrap(event.organizer_handle, event.organizer_did)
  let key = string.split(event.uri, "/") |> list.last |> result.unwrap("")
  let url =
    "https://rocksky.app/p/"
    <> uri.percent_encode(authority)
    <> "/e/"
    <> uri.percent_encode(key)
  let #(poster, card) = case image {
    "" -> #("https://rocksky.app/icon-512x512.png", "summary")
    _ -> #(image, "summary_large_image")
  }
  json.object([
    #("title", json.string(event.name <> " on Rocksky")),
    #("description", json.string(description)),
    #("url", json.string(url)),
    #("image", json.string(poster)),
    #("type", json.string("website")),
    #("twitterCard", json.string(card)),
  ])
}
