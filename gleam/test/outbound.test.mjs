import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCachedLookup} from '../src/rocksky_api/node/outbound_ffi.mjs';

const answer = [{address: '1.2.3.4', family: 4}, {address: '5.6.7.8', family: 4}];

function fakeResolver(fail = false) {
  const calls = [];
  const resolve = (hostname, _options, callback) => {
    calls.push(hostname);
    if (fail) callback(Object.assign(new Error('EAI_AGAIN'), {code: 'EAI_AGAIN'}));
    else callback(null, answer);
  };
  return {calls, resolve};
}

const lookupAsync = (lookup, options) =>
  new Promise((resolve) => lookup('bsky.social', options, (...args) => resolve(args)));

test('answers both callback shapes from one cached resolution', async () => {
  const {calls, resolve} = fakeResolver();
  const lookup = createCachedLookup(resolve, 1000, () => 0);
  assert.deepEqual(await lookupAsync(lookup, {all: true}), [null, answer]);
  assert.deepEqual(await lookupAsync(lookup, {}), [null, '1.2.3.4', 4]);
  assert.deepEqual(calls, ['bsky.social']);
});

test('re-resolves after the ttl and keeps families apart', async () => {
  const {calls, resolve} = fakeResolver();
  let now = 0;
  const lookup = createCachedLookup(resolve, 1000, () => now);
  await lookupAsync(lookup, {});
  await lookupAsync(lookup, {family: 6});
  now = 1000;
  await lookupAsync(lookup, {});
  assert.equal(calls.length, 3);
});

test('does not cache failures', async () => {
  const {calls, resolve} = fakeResolver(true);
  const lookup = createCachedLookup(resolve, 1000, () => 0);
  const [err] = await lookupAsync(lookup, {});
  assert.equal(err.code, 'EAI_AGAIN');
  await lookupAsync(lookup, {});
  assert.equal(calls.length, 2);
});
