import gleam/int
import gleam/io
import gleam/javascript/promise
import gleam/list
import rocksky_api/error
import rocksky_api/node/process
import rocksky_api/node/ticketmaster as tm
import rocksky_api/task.{type Task}

pub type Counts {
  Counts(accepted: Int, duplicates: Int, excluded: Int)
}

pub fn markets(selected: String) {
  tm.countries()
  |> list.filter(fn(code) { selected == "" || code == selected })
}

pub fn eligible(info: tm.Match) {
  !info.known && !info.conflict && !info.incomplete
}

fn sweep(
  rows: List(tm.Listing),
  options: tm.Options,
  counts: Counts,
) -> Task(Counts) {
  case rows {
    [] -> task.ok(counts)
    _ if counts.accepted >= options.limit -> task.ok(counts)
    [item, ..rest] -> {
      let info = tm.inspect(item)
      case eligible(info) {
        False -> {
          let next = case info.known {
            True -> Counts(..counts, duplicates: counts.duplicates + 1)
            False -> Counts(..counts, excluded: counts.excluded + 1)
          }
          sweep(rest, options, next)
        }
        True -> {
          use status <- task.then(
            tm.submit(item, options.publish, counts.accepted) |> task.attempt,
          )
          case status {
            tm.Exhausted -> {
              io.println("PDS daily budget reached")
              task.ok(counts)
            }
            tm.Duplicate ->
              sweep(
                rest,
                options,
                Counts(..counts, duplicates: counts.duplicates + 1),
              )
            tm.Accepted ->
              sweep(
                rest,
                options,
                Counts(..counts, accepted: counts.accepted + 1),
              )
          }
        }
      }
    }
  }
}

fn load(
  codes: List(String),
  feeds: List(List(tm.Listing)),
  failed: Bool,
  opts: tm.Options,
) -> Task(Nil) {
  case codes {
    [code, ..rest] -> {
      use result <- promise.await(tm.load(code) |> task.attempt)
      case result {
        Ok(rows) -> load(rest, [rows, ..feeds], failed, opts)
        Error(e) -> {
          io.println(code <> " " <> error.to_string(e))
          load(rest, feeds, True, opts)
        }
      }
    }
    [] ->
      case feeds {
        [] -> task.fail(error.Message("No complete Ticketmaster feeds"))
        _ -> {
          use _ <- task.then(tm.index() |> task.attempt)
          let queue = feeds |> list.reverse |> list.interleave |> tm.prioritize
          use counts <- task.then(sweep(queue, opts, Counts(0, 0, 0)))
          let mode = case opts.publish {
            True -> "Published "
            False -> "Dry run "
          }
          io.println(
            mode
            <> int.to_string(counts.accepted)
            <> " events, "
            <> int.to_string(counts.duplicates)
            <> " duplicates, "
            <> int.to_string(counts.excluded)
            <> " excluded",
          )
          case failed {
            True -> task.fail(error.Message("Partial Ticketmaster run"))
            False -> task.ok(Nil)
          }
        }
      }
  }
}

fn run(opts: tm.Options) -> Task(Nil) {
  use _ <- task.then(tm.open(opts.publish) |> task.attempt)
  load(markets(opts.market), [], False, opts)
}

pub fn main() {
  use result <- promise.await(tm.options() |> task.attempt |> task.then(run))
  use closed <- promise.map(tm.close() |> task.attempt)
  case result, closed {
    Ok(_), Ok(_) -> Nil
    Error(e), _ | _, Error(e) -> {
      io.println(error.to_string(e))
      process.exit(tm.failure_code())
    }
  }
}
