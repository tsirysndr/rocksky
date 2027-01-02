import * as io from "./lib/ticketmaster-io";
import { markets } from "./lib/ticketmaster-worker";
import type { Listing } from "./lib/concert-feeds";
async function main() {
  const opts = io.options(process.argv.slice(2));
  await io.open(opts.publish);
  const queues: Listing[][] = [];
  let failed = false,
    count = 0,
    skipped = 0;
  for (const code of markets) {
    if (opts.market && opts.market !== code) continue;
    try {
      queues.push(await io.load(code));
    } catch (error) {
      console.error(code, error.message);
      failed = true;
    }
  }
  if (!queues.length) throw Error("No complete feeds");
  await io.index();
  const queue: Listing[] = [];
  for (let i = 0; i < Math.max(...queues.map((q) => q.length)); i++) {
    for (const q of queues) {
      if (q[i]) queue.push(q[i]);
    }
  }
  for (const item of io.prioritize(queue)) {
    const { known, conflict, incomplete } = io.inspect(item);
    if (known || conflict || incomplete) {
      skipped++;
      continue;
    }
    const status = await io.submit(item, opts.publish, count);
    if (status === "budget") break;
    if (status === "duplicate") skipped++;
    else if (++count >= opts.limit) break;
  }
  console.log(
    opts.publish ? "Published" : "Dry run",
    count,
    "events,",
    skipped,
    "skipped",
  );
  if (failed) throw Error("Partial Ticketmaster run");
}
io.guarded(main)
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(io.close);
