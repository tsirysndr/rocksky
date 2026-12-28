import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withTimeout } from "./withTimeout";

const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("withTimeout", () => {
  it("aborts a stalled request once the budget is spent", async () => {
    const pending = withTimeout(undefined, 1000, untilAborted);
    const settled = expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(1000);
    await settled;
  });

  it("forwards the caller's abort and stops the timer", async () => {
    const parent = new AbortController();
    const pending = withTimeout(parent.signal, 1000, untilAborted);
    parent.abort(new Error("unmounted"));
    await expect(pending).rejects.toThrow("unmounted");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a fast result through and clears the timer", async () => {
    await expect(withTimeout(undefined, 1000, async () => 42)).resolves.toBe(42);
    expect(vi.getTimerCount()).toBe(0);
  });
});
