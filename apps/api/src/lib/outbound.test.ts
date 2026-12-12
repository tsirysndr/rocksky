import { expect, test } from "bun:test";
import { type Address, createCachedLookup, type Resolver } from "./outbound";

const answer: Address[] = [
  { address: "1.2.3.4", family: 4 },
  { address: "5.6.7.8", family: 4 },
];

function fakeResolver(fail = false) {
  const calls: string[] = [];
  const resolve: Resolver = (hostname, _options, callback) => {
    calls.push(hostname);
    if (fail) callback(Object.assign(new Error("EAI_AGAIN"), { code: "EAI_AGAIN" }));
    else callback(null, answer);
  };
  return { calls, resolve };
}

const lookupAsync = (
  lookup: ReturnType<typeof createCachedLookup>,
  options: { all?: boolean; family?: number },
) =>
  new Promise<unknown[]>((resolve) =>
    lookup("bsky.social", options, (...args) => resolve(args)),
  );

test("answers both callback shapes from one cached resolution", async () => {
  const { calls, resolve } = fakeResolver();
  const lookup = createCachedLookup(resolve, 1000, () => 0);
  expect(await lookupAsync(lookup, { all: true })).toEqual([null, answer]);
  expect(await lookupAsync(lookup, {})).toEqual([null, "1.2.3.4", 4]);
  expect(calls).toEqual(["bsky.social"]);
});

test("re-resolves after the ttl and keeps families apart", async () => {
  const { calls, resolve } = fakeResolver();
  let now = 0;
  const lookup = createCachedLookup(resolve, 1000, () => now);
  await lookupAsync(lookup, {});
  await lookupAsync(lookup, { family: 6 });
  now = 1000;
  await lookupAsync(lookup, {});
  expect(calls).toHaveLength(3);
});

test("does not cache failures", async () => {
  const { calls, resolve } = fakeResolver(true);
  const lookup = createCachedLookup(resolve, 1000, () => 0);
  const [err] = await lookupAsync(lookup, {});
  expect((err as NodeJS.ErrnoException).code).toBe("EAI_AGAIN");
  await lookupAsync(lookup, {});
  expect(calls).toHaveLength(2);
});
