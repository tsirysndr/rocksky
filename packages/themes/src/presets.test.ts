import { describe, expect, it } from "vitest";
import { contrast, contrastText, luminance, PRESETS } from "./presets";

describe("preset contrast", () => {
  it("reads luminance from hex and rgb colours", () => {
    expect(luminance("#000")).toBe(0);
    expect(luminance("#ffffff")).toBe(1);
    expect(luminance("rgb(255, 255, 255)")).toBe(1);
    expect(luminance("oklch(0.5 0.2 296)")).toBeNull();
  });

  it("puts dark text on light fills and white on dark ones", () => {
    expect(contrastText("#ffd866")).toBe("#111111");
    expect(contrastText("#ff2876")).toBe("#111111");
    expect(contrastText("#0969da")).toBe("#ffffff");
    expect(contrastText("#cba6f7")).toBe("#111111");
    expect(contrastText("oklch(0.5 0.2 296)", "#abcdef")).toBe("#abcdef");
  });

  it("gives every preset readable text on its primary buttons", () => {
    for (const theme of PRESETS) {
      const ratio = contrast(
        theme.colors["--color-primary"],
        theme.colors["--color-on-primary"],
      );
      // oklch primaries cannot be measured here; the two stock themes use them.
      if (ratio === null) continue;
      expect(ratio, `${theme.name}: ${theme.colors["--color-primary"]} on ${theme.colors["--color-on-primary"]}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the stock themes exactly as they were", () => {
    const dark = PRESETS.find((t) => t.id === "rocksky-dark")!;
    const light = PRESETS.find((t) => t.id === "rocksky-light")!;
    expect(dark.colors["--color-button-text"]).toBe("#000000");
    expect(dark.colors["--color-on-primary"]).toBe("#ffffff");
    expect(light.colors["--color-button-text"]).toBe("#ffffff");
    expect(light.colors["--color-on-primary"]).toBe("#ffffff");
  });
});

describe("avatar placeholder", () => {
  it("gives every preset an icon colour that reads on the avatar background", () => {
    for (const theme of PRESETS) {
      const ratio = contrast(
        theme.colors["--color-avatar-background"],
        theme.colors["--color-on-avatar"],
      );
      if (ratio === null) continue;
      expect(ratio, theme.name).toBeGreaterThanOrEqual(3);
    }
  });
});
