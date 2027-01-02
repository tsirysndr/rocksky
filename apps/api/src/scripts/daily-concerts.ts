// Keep OAuth, database connections and the duplicate index scoped to a single run.
import { fork } from "node:child_process";
import cron from "node-cron";

let running = false;
function sync() {
  if (running) return;
  running = true;
  const child = fork(
    new URL("./sync-concerts.ts", import.meta.url),
    process.argv.slice(2),
  );
  child.on("error", (error) => console.error(error.message));
  child.on("close", (code) => {
    running = false;
    if (code !== 0)
      console.error("Concert sync failed. Retrying at the next daily run.");
  });
}
cron.schedule("0 3 * * *", sync, { timezone: "UTC" });
sync();
