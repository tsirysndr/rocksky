import { expect, test } from "bun:test";
import { createWatchers } from "./watchers";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("viewers of one profile share a watcher and only hear changes", async () => {
  let reads = 0;
  const answers = ["a", "a", "b"];
  const watchers = createWatchers(
    async () => answers[Math.min(reads++, answers.length - 1)],
    20,
  );
  const heard: string[][] = [[], []];
  const stop1 = watchers.subscribe("did:x", (json) => heard[0].push(json));
  const stop2 = watchers.subscribe("did:x", (json) => heard[1].push(json));
  await sleep(75);
  expect(watchers.size()).toBe(1);
  expect(heard[0]).toEqual(["a", "b"]);
  expect(heard[1]).toEqual(["a", "b"]);

  stop1();
  expect(watchers.size()).toBe(1);
  stop2();
  expect(watchers.size()).toBe(0);
  const before = reads;
  await sleep(50);
  expect(reads).toBe(before);
});

test("a late viewer gets the last snapshot immediately", async () => {
  const watchers = createWatchers(async () => "now", 1000);
  const stop1 = watchers.subscribe("did:y", () => {});
  await sleep(10);
  const heard: string[] = [];
  const stop2 = watchers.subscribe("did:y", (json) => heard.push(json));
  expect(heard).toEqual(["now"]);
  stop1();
  stop2();
});

test("a failing read keeps the watcher alive", async () => {
  let calls = 0;
  const watchers = createWatchers(async () => {
    calls += 1;
    if (calls === 1) throw new Error("redis down");
    return "ok";
  }, 20);
  const heard: string[] = [];
  const stop = watchers.subscribe("did:z", (json) => heard.push(json));
  await sleep(55);
  expect(heard).toEqual(["ok"]);
  stop();
});
