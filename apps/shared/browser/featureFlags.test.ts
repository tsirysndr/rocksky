import { describe, expect, it } from "vitest";
import { djConsoleEnabled } from "./featureFlags";

describe("DJ console feature flag", () => {
  it("is on for the allow-listed handle, with or without the @", () => {
    expect(djConsoleEnabled("tsiry-sandratraina.com")).toBe(true);
    expect(djConsoleEnabled("@tsiry-sandratraina.com")).toBe(true);
    expect(djConsoleEnabled("Tsiry-Sandratraina.com")).toBe(true);
  });
  it("is off for everyone else and for signed-out visitors", () => {
    expect(djConsoleEnabled("nasso.dev")).toBe(false);
    expect(djConsoleEnabled("tsiry-sandratraina.com.evil.example")).toBe(false);
    expect(djConsoleEnabled("")).toBe(false);
    expect(djConsoleEnabled(null)).toBe(false);
    expect(djConsoleEnabled(undefined)).toBe(false);
  });
});
