import { describe, expect, it } from "vitest";
import { parseThemeCss, readHeader, themeToCss } from "./css";
import { findPreset } from "./presets";
import { TOKENS } from "./tokens";

const dark = findPreset("rocksky-dark")!;

describe("theme css", () => {
  it("round-trips every token through the editor format", () => {
    const text = themeToCss(dark);
    const parsed = parseThemeCss(text);
    expect(parsed.problems).toEqual([]);
    for (const token of TOKENS) {
      expect(parsed.colors[token]).toBe(dark.colors[token]);
    }
    expect(readHeader(text)).toEqual({ name: "Rocksky Dark", base: "dark" });
  });

  it("ignores comments and the :root wrapper, reports what it cannot use", () => {
    const parsed = parseThemeCss(`
      /* a comment
         spanning lines */
      :root {
        --color-background: #101010;
        --color-primary: red
        --color-nope: #fff;
        color: red;
        --color-text: ;
        --color-background: #202020;
      }
    `);
    expect(parsed.colors["--color-background"]).toBe("#202020");
    expect(parsed.colors["--color-primary"]).toBe("red");
    const messages = parsed.problems.map((p) => `${p.severity}:${p.message}`);
    expect(messages).toContain("warning:Missing `;`");
    expect(messages).toContain("warning:--color-nope is not a theme variable");
    expect(messages).toContain(
      "warning:Expected a `--variable: value;` declaration",
    );
    expect(messages).toContain("error:--color-text has no value");
    expect(messages).toContain(
      "warning:--color-background is set twice; the last one wins",
    );
    // Lines are reported against the original text, comments included.
    expect(
      parsed.problems.find((p) => p.message.startsWith("--color-nope"))?.line,
    ).toBe(7);
  });

  it("reads a header only when it has the expected shape", () => {
    expect(readHeader("/* Night (light) */\n:root{}")).toEqual({
      name: "Night",
      base: "light",
    });
    expect(readHeader(":root { --color-text: #fff; }")).toBeNull();
    expect(readHeader("/* no base here */")).toBeNull();
  });
});
