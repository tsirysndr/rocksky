import { expect, test } from "bun:test";
import { AxiosError, AxiosHeaders } from "axios";
import { MATCHING_BUSY, matchingError } from "./matching";

function axiosFailure(status: number, data?: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("Request failed", undefined, config, undefined, {
    status,
    statusText: "",
    headers: {},
    config,
    data,
  });
}

const xrpc = (error: unknown) =>
  error as { statusCode: number; payload: { error: string; message: string } };

test("a saturated matching service becomes a retryable rate limit", () => {
  for (const status of [429, 503]) {
    const mapped = xrpc(matchingError(axiosFailure(status)));
    expect(mapped.statusCode).toBe(429);
    expect(mapped.payload).toEqual({
      error: "RateLimitExceeded",
      message: MATCHING_BUSY,
    });
  }
});

test("a matcher that never answers is reported as busy too", () => {
  const config = { headers: new AxiosHeaders() };
  const hung = new AxiosError("timeout of 10000ms exceeded", "ECONNABORTED", config);
  expect(xrpc(matchingError(hung)).payload).toEqual({
    error: "RateLimitExceeded",
    message: MATCHING_BUSY,
  });
  const refused = new AxiosError("connect ECONNREFUSED", "ECONNREFUSED", config);
  expect(matchingError(refused)).toBe(refused);
});

test("a rejected request carries the matching service's reason", () => {
  const mapped = xrpc(
    matchingError(
      axiosFailure(400, { error: "Matching requires title and artist" }),
    ),
  );
  expect(mapped.statusCode).toBe(400);
  expect(mapped.payload).toEqual({
    error: "InvalidRequest",
    message: "Matching requires title and artist",
  });
  expect(xrpc(matchingError(axiosFailure(400))).payload.message).toBe(
    "Matching rejected the request",
  );
});

test("other failures pass through untouched", () => {
  const upstream = axiosFailure(502);
  expect(matchingError(upstream)).toBe(upstream);
  const plain = new Error("boom");
  expect(matchingError(plain)).toBe(plain);
});
