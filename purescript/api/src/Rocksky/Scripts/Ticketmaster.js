import * as io from "../../../apps/api/src/scripts/lib/ticketmaster-io.ts";

export const countries = io.markets;
export const options = async () => io.options(process.argv.slice(process.argv[2] === "Rocksky.Scripts.Ticketmaster" ? 3 : 2));
export const open = publish => () => io.guarded(() => io.open(publish));
export const close = io.close;
export const load = code => () => io.load(code);
export const index = () => io.guarded(io.index);
export const inspect = item => () => io.inspect(item);
export const submit = item => publish => count => () =>
  io.guarded(() => io.submit(item, publish, count));
export const prioritize = io.prioritize;
