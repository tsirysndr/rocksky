import gleam/javascript/promise.{type Promise}

pub type Listing

@external(javascript, "./ticketmaster_ffi.mjs", "countries")
pub fn countries() -> List(String)

pub type Options {
  Options(publish: Bool, limit: Int, market: String)
}

pub type Match {
  Match(known: Bool, conflict: Bool, incomplete: Bool)
}

pub type Status {
  Accepted
  Duplicate
  Exhausted
}

@external(javascript, "./ticketmaster_ffi.mjs", "options")
pub fn options() -> Promise(Options)

@external(javascript, "./ticketmaster_ffi.mjs", "open")
pub fn open(publish: Bool) -> Promise(Nil)

@external(javascript, "./ticketmaster_ffi.mjs", "load")
pub fn load(market: String) -> Promise(List(Listing))

@external(javascript, "./ticketmaster_ffi.mjs", "index")
pub fn index() -> Promise(Nil)

@external(javascript, "./ticketmaster_ffi.mjs", "inspect")
pub fn inspect(item: Listing) -> Match

@external(javascript, "./ticketmaster_ffi.mjs", "submit")
pub fn submit(item: Listing, publish: Bool, count: Int) -> Promise(Status)

@external(javascript, "./ticketmaster_ffi.mjs", "close")
pub fn close() -> Promise(Nil)

@external(javascript, "./ticketmaster_ffi.mjs", "failureCode")
pub fn failure_code() -> Int

@external(javascript, "./ticketmaster_ffi.mjs", "prioritize")
pub fn prioritize(queue: List(Listing)) -> List(Listing)
