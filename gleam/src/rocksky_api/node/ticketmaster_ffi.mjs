import { toList } from "../../gleam.mjs";
import { Options, Match, Accepted, Duplicate, Exhausted } from "./ticketmaster.mjs";
import * as io from "../../../../../../../apps/api/src/scripts/lib/ticketmaster-io.ts";

export const countries = () => toList(io.markets);
export async function options() {
  const { publish, limit, market } = io.options(process.argv.slice(2));
  return new Options(publish, limit, market);
}
export const open = publish => io.guarded(() => io.open(publish));
export const load = async code => toList(await io.load(code));
export const index = () => io.guarded(io.index);
export const inspect = item => {
  const { known, conflict, incomplete } = io.inspect(item);
  return new Match(known, conflict, incomplete);
};
export async function submit(item, publish, count) {
  switch (await io.guarded(() => io.submit(item, publish, count))) {
    case "accepted": return new Accepted();
    case "duplicate": return new Duplicate();
    case "budget": return new Exhausted();
    default: throw Error("Unknown publication result");
  }
}
export const close = io.close;
export const failureCode = io.failureCode;
export const prioritize = rows => toList(io.prioritize(Array.from(rows)));
