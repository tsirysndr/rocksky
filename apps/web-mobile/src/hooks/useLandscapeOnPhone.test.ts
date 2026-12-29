import { describe, expect, it } from "vitest";
import {
  isPhoneScreen,
  landscapeModeAfterLock,
  PHONE_MAX_SHORT_SIDE,
} from "./useLandscapeOnPhone";

describe("phone detection", () => {
  it("counts a narrow touch screen as a phone", () => {
    expect(isPhoneScreen(393, true)).toBe(true);
    expect(isPhoneScreen(430, true)).toBe(true);
  });
  it("leaves tablets and desktops alone", () => {
    expect(isPhoneScreen(744, true)).toBe(false);
    expect(isPhoneScreen(820, true)).toBe(false);
    expect(isPhoneScreen(393, false)).toBe(false);
    expect(isPhoneScreen(0, true)).toBe(false);
    expect(isPhoneScreen(PHONE_MAX_SHORT_SIDE, true)).toBe(false);
  });
});

describe("landscape mode after the lock attempt", () => {
  it("reports a real lock", () => {
    expect(landscapeModeAfterLock(true, true)).toBe("locked");
  });
  it("simulates only while the device is still portrait", () => {
    expect(landscapeModeAfterLock(false, true)).toBe("simulated");
    expect(landscapeModeAfterLock(false, false)).toBe("none");
  });
});
