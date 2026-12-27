// Musical keys as the analysis stores them (`D`, `F#m`, or Camelot `8A`),
// and the colour each one is drawn in: twelve hues around the circle of
// fifths, so keys that mix look alike. Relative major and minor share a hue,
// the minor darker. Parsing and the wheel live in the PureScript library
// (purescript/dj, see ../dj/README.md); crates/analysis/src/key.rs mirrors them.

import * as Dj from "../dj/dist/index.js";

export type MusicKey = Dj.Key;

export const parseKey = Dj.parseKey;
export const keyName = Dj.keyName;
export const wheelPosition = Dj.wheelPosition;
export const camelot = Dj.camelot;

function hsvToHex(hue: number, saturation: number, value: number): string {
  const sector = (((hue / 60) % 6) + 6) % 6;
  const fraction = sector - Math.floor(sector);
  const p = value * (1 - saturation);
  const q = value * (1 - saturation * fraction);
  const t = value * (1 - saturation * (1 - fraction));
  const [r, g, b] = [
    [value, t, p],
    [q, value, p],
    [p, value, t],
    [p, q, value],
    [t, p, value],
    [value, p, q],
  ][Math.floor(sector)];
  const hex = (n: number) =>
    Math.round(n * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** `#rrggbb` for a key, or null when the value is not a key. */
export function keyColor(value: string | null | undefined): string | null {
  const key = parseKey(value);
  if (!key) return null;
  return hsvToHex(
    (wheelPosition(key) - 1) * 30,
    0.78,
    key.isMajor ? 0.92 : 0.72,
  );
}
