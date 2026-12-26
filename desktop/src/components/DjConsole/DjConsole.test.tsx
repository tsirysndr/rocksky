import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DjConsole from "./DjConsole";
import { DjConsoleButton } from "./DjConsoleButton";

const mocks = vi.hoisted(() => ({ console: vi.fn() }));
vi.mock("./useDjConsole", () => ({ useDjConsole: mocks.console }));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => "/library",
  useNavigate: () => () => undefined,
}));

beforeEach(() => {
  mocks.console.mockReset();
});

describe("DJ console", () => {
  it("renders neither the button nor the console when the flag is off", () => {
    mocks.console.mockReturnValue({
      enabled: false,
      open: false,
      setOpen: vi.fn(),
    });
    expect(renderToStaticMarkup(createElement(DjConsoleButton))).toBe("");
    expect(renderToStaticMarkup(createElement(DjConsole))).toBe("");
  });
  it("shows only the button while hidden", () => {
    mocks.console.mockReturnValue({
      enabled: true,
      open: false,
      setOpen: vi.fn(),
    });
    const button = renderToStaticMarkup(createElement(DjConsoleButton));
    expect(button).toContain('aria-pressed="false"');
    expect(renderToStaticMarkup(createElement(DjConsole))).toBe("");
  });
  it("lays out both decks, both channels and the mixer when shown", () => {
    mocks.console.mockReturnValue({
      enabled: true,
      open: true,
      setOpen: vi.fn(),
    });
    const html = renderToStaticMarkup(createElement(DjConsole));
    for (const label of [
      'aria-label="Deck A"',
      'aria-label="Deck B"',
      'aria-label="Channel A"',
      'aria-label="Channel B"',
      'aria-label="Crossfader"',
      'aria-label="Master volume"',
    ])
      expect(html).toContain(label);
    expect(html.match(/title="Hot cue \d/g)).toHaveLength(16);
    expect(html.match(/>SYNC</g)).toHaveLength(2);
    expect(html.match(/>CUE</g)).toHaveLength(2);
    expect(html.match(/>FX</g)).toHaveLength(2);
    for (const band of ["High", "Mid", "Low", "Filter", "Gain"])
      expect(html.match(new RegExp(`aria-label="${band}"`, "g"))).toHaveLength(
        2,
      );
  });
});
