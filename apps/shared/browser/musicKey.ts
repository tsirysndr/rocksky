// Musical keys as the analysis stores them (`D`, `F#m`, or Camelot `8A`),
// and the colour each one is drawn in: twelve hues around the circle of
// fifths, so keys that mix look alike. Relative major and minor share a hue,
// the minor darker. Mirrors crates/analysis/src/key.rs.

export type MusicKey = { root: number; isMajor: boolean };

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FIFTHS = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];
const LETTERS: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function parseKey(value: string | null | undefined): MusicKey | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  const camelot = /^(1[0-2]|[1-9])\s*([ABab])$/.exec(text);
  if (camelot) {
    const position = Number(camelot[1]);
    const isMajor = camelot[2].toUpperCase() === "B";
    const major = FIFTHS.indexOf(position);
    if (major === -1) return null;
    return { root: isMajor ? major : (major + 9) % 12, isMajor };
  }
  const letter = LETTERS[text[0].toUpperCase()];
  if (letter === undefined) return null;
  let root = letter;
  let rest = text.slice(1);
  if (/^[#♯]/.test(rest)) {
    root = (root + 1) % 12;
    rest = rest.slice(1);
  } else if (/^[b♭]/.test(rest)) {
    root = (root + 11) % 12;
    rest = rest.slice(1);
  }
  const mode = rest.trim().toLowerCase();
  if (mode === "" || mode === "maj" || mode === "major")
    return { root, isMajor: true };
  if (mode === "m" || mode === "min" || mode === "minor")
    return { root, isMajor: false };
  return null;
}

export function keyName(key: MusicKey): string {
  return `${NAMES[key.root % 12]}${key.isMajor ? "" : "m"}`;
}

export function wheelPosition(key: MusicKey): number {
  return FIFTHS[(key.isMajor ? key.root : key.root + 3) % 12];
}

export function camelot(key: MusicKey): string {
  return `${wheelPosition(key)}${key.isMajor ? "B" : "A"}`;
}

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
