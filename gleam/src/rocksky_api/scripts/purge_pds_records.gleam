//// Remove published Rocksky listening records using the account's OAuth grant.

import gleam/int
import gleam/io
import gleam/javascript/promise.{type Promise}
import gleam/list
import gleam/option.{None, Some}
import gleam/set
import gleam/string
import rocksky_api/atproto/agent
import rocksky_api/atproto/oauth
import rocksky_api/context.{type Context}
import rocksky_api/error
import rocksky_api/node/process
import rocksky_api/scripts/common
import rocksky_api/task

const collections = [
  "app.rocksky.scrobble", "app.rocksky.artist", "app.rocksky.album",
  "app.rocksky.song",
]

const usage = "Usage: purge-pds-records <did|handle> [--dry-run]"

@external(javascript, "./purge_pds_records_ffi.mjs", "prompt")
fn prompt(message: String) -> Promise(String)

@external(javascript, "./purge_pds_records_ffi.mjs", "deleteReviewedRecord")
fn delete_reviewed_record(
  agent: agent.Agent,
  did: String,
  collection: String,
  key: String,
  cid: String,
) -> Promise(Nil)

fn read_page(agent, did, collection, cursor, retries) {
  agent.list_records(agent, did, collection, 100, cursor, False)
  |> task.attempt_result
  |> task.rescue(fn(err) {
    case retries {
      0 -> task.fail(err)
      _ -> {
        io.println("Retrying page read for " <> collection)
        use _ <- task.then(task.sleep(1000) |> task.attempt)
        read_page(agent, did, collection, cursor, retries - 1)
      }
    }
  })
}

fn scan(agent, did, collection, cursor, seen, keys) {
  use page <- task.then(read_page(agent, did, collection, cursor, 2))
  let prefix = "at://" <> did <> "/" <> collection <> "/"
  use keys <- task.then(
    list.try_fold(page.records, keys, fn(acc, record) {
      let key = agent.rkey_of(record.uri)
      case record.cid, key != "" && record.uri == prefix <> key {
        Some(cid), True if cid != "" -> Ok([#(key, cid), ..acc])
        _, _ ->
          Error(error.Message("Unexpected record URI or missing CID from PDS"))
      }
    })
    |> task.from_result,
  )
  case page.cursor {
    None -> task.ok(keys)
    Some(next) ->
      case set.contains(seen, next) {
        True -> task.fail(error.Message("PDS repeated a pagination cursor"))
        False ->
          scan(agent, did, collection, Some(next), set.insert(seen, next), keys)
      }
  }
}

fn progress(deleted, total) {
  int.to_string(deleted)
  <> "/"
  <> int.to_string(total)
  <> " ("
  <> int.to_string(deleted * 100 / total)
  <> "%)"
}

fn remove_collection(agent, did, group, state, total) {
  let #(collection, keys) = group
  common.fold(keys, state, fn(record, deleted) {
    let #(key, cid) = record
    use _ <- task.map(
      delete_reviewed_record(agent, did, collection, key, cid)
      |> task.attempt
      |> task.tap_error(fn(_) {
        io.println(
          "Stopped at "
          <> progress(deleted, total)
          <> " confirmed deletions. Run a fresh preview to resume.",
        )
      }),
    )
    let completed = deleted + 1
    io.println("Deleted " <> progress(completed, total) <> "  " <> collection)
    completed
  })
}

fn purge(ctx: Context, target, dry) {
  use did <- task.then(common.actor(ctx, target))
  use session <- task.then(
    oauth.restore(ctx.oauth_client, did) |> task.attempt_result,
  )
  case oauth.session_did(session) == did {
    False ->
      task.fail(error.Message(
        "OAuth session DID differs from requested account",
      ))
    True -> purge_repo(agent.from_session(session), did, dry, prompt)
  }
}

pub fn purge_repo(
  agent: agent.Agent,
  did: String,
  dry: Bool,
  confirm: fn(String) -> Promise(String),
) {
  io.println("Repository " <> did)
  use plan <- task.then(
    task.each(collections, fn(collection) {
      use keys <- task.map(scan(agent, did, collection, None, set.new(), []))
      io.println(collection <> "  " <> int.to_string(list.length(keys)))
      #(collection, keys)
    }),
  )
  let total = list.fold(plan, 0, fn(n, group) { n + list.length(group.1) })
  case dry || total == 0 {
    True -> task.ok(Nil)
    False -> {
      use answer <- task.then(
        confirm(
          "To permanently delete "
          <> int.to_string(total)
          <> " records, type "
          <> did
          <> ": ",
        )
        |> task.attempt,
      )
      case answer == did {
        False -> {
          io.println("Cancelled.")
          task.ok(Nil)
        }
        True -> {
          io.println("Deleted " <> progress(0, total))
          use _ <- task.then(
            common.fold(plan, 0, fn(group, state) {
              remove_collection(agent, did, group, state, total)
            }),
          )
          io.println(
            "Deleted all " <> int.to_string(total) <> " reviewed records.",
          )
          task.ok(Nil)
        }
      }
    }
  }
}

pub fn main() {
  let args = list.drop(process.argv(), 2)
  case args {
    ["--help"] -> io.println(usage)
    [target] | [target, "--dry-run"] if target != "" -> {
      case string.starts_with(target, "-") {
        True -> {
          io.println(usage)
          process.exit(1)
        }
        False -> {
          let _ =
            common.run(fn(ctx, _) {
              purge(
                ctx,
                case target {
                  "@" <> handle -> handle
                  _ -> target
                },
                list.contains(args, "--dry-run"),
              )
            })
          Nil
        }
      }
    }
    _ -> {
      io.println(usage)
      process.exit(1)
    }
  }
}
