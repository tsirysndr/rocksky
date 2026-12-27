// Reads the ReplayGain track tags straight from a file's bytes, since the
// browser's decoder keeps none of its metadata. Covers the containers the
// library serves: ID3v2 (MP3), FLAC, Ogg (Vorbis and Opus), MP4 (the iTunes
// freeform atoms taggers write) and APEv2 (WavPack, Monkey's Audio).

export interface ReplayGain {
  /** Track gain in dB, e.g. -6.5. */
  gainDb: number;
  /** Track peak, 1 = full scale; null when the tag is missing. */
  peak: number | null;
}

const GAIN_KEY = "replaygain_track_gain";
const PEAK_KEY = "replaygain_track_peak";

const ascii = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

function num(text: string): number | null {
  const m = /[-+]?\d+(\.\d+)?/.exec(text);
  return m ? Number.parseFloat(m[0]) : null;
}

function fromPairs(pairs: Iterable<[string, string]>): ReplayGain | null {
  let gain: number | null = null;
  let peak: number | null = null;
  for (const [key, value] of pairs) {
    const k = key.toLowerCase();
    if (k === GAIN_KEY) gain = num(value);
    else if (k === PEAK_KEY) peak = num(value);
  }
  return gain === null ? null : { gainDb: gain, peak };
}

function u32be(b: Uint8Array, at: number) {
  return (
    ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0
  );
}

function u32le(b: Uint8Array, at: number) {
  return (
    (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0
  );
}

function syncsafe(b: Uint8Array, at: number) {
  return (
    ((b[at] & 0x7f) << 21) |
    ((b[at + 1] & 0x7f) << 14) |
    ((b[at + 2] & 0x7f) << 7) |
    (b[at + 3] & 0x7f)
  );
}

function decodeText(encoding: number, bytes: Uint8Array): string {
  if (encoding === 1 || encoding === 2) {
    const dec = new TextDecoder(encoding === 2 ? "utf-16be" : "utf-16");
    return dec.decode(bytes).replace(/\0+$/, "");
  }
  return (encoding === 3 ? utf8 : ascii).decode(bytes).replace(/\0+$/, "");
}

/** ID3v2.3 / 2.4 TXXX frames at the start of an MP3. */
function id3v2(b: Uint8Array): ReplayGain | null {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33)
    return null;
  const version = b[3];
  const flags = b[5];
  const size = syncsafe(b, 6);
  let pos = 10;
  const end = Math.min(b.length, 10 + size);
  if (flags & 0x40) {
    const extSize = version === 4 ? syncsafe(b, pos) : u32be(b, pos);
    pos += extSize + (version === 4 ? 0 : 4);
  }
  const pairs: [string, string][] = [];
  while (pos + 10 <= end) {
    const id = ascii.decode(b.subarray(pos, pos + 4));
    if (id === "\0\0\0\0") break;
    const frameSize = version === 4 ? syncsafe(b, pos + 4) : u32be(b, pos + 4);
    const body = b.subarray(pos + 10, pos + 10 + frameSize);
    pos += 10 + frameSize;
    if (id !== "TXXX" || body.length < 2) continue;
    const encoding = body[0];
    const wide = encoding === 1 || encoding === 2;
    let split = 1;
    while (split < body.length) {
      if (
        wide
          ? body[split] === 0 && body[split + 1] === 0 && (split - 1) % 2 === 0
          : body[split] === 0
      )
        break;
      split += 1;
    }
    const key = decodeText(encoding, body.subarray(1, split));
    const value = decodeText(encoding, body.subarray(split + (wide ? 2 : 1)));
    pairs.push([key, value]);
  }
  return fromPairs(pairs);
}

function vorbisComment(b: Uint8Array, at: number): [string, string][] {
  const pairs: [string, string][] = [];
  let pos = at;
  if (pos + 4 > b.length) return pairs;
  const vendorLen = u32le(b, pos);
  pos += 4 + vendorLen;
  if (pos + 4 > b.length) return pairs;
  const count = u32le(b, pos);
  pos += 4;
  for (let i = 0; i < count && pos + 4 <= b.length; i++) {
    const len = u32le(b, pos);
    pos += 4;
    const entry = utf8.decode(b.subarray(pos, pos + len));
    pos += len;
    const eq = entry.indexOf("=");
    if (eq > 0) pairs.push([entry.slice(0, eq), entry.slice(eq + 1)]);
  }
  return pairs;
}

/** FLAC: the VORBIS_COMMENT metadata block. */
function flac(b: Uint8Array): ReplayGain | null {
  if (b.length < 8 || ascii.decode(b.subarray(0, 4)) !== "fLaC") return null;
  let pos = 4;
  for (;;) {
    if (pos + 4 > b.length) return null;
    const header = b[pos];
    const last = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const size = (b[pos + 1] << 16) | (b[pos + 2] << 8) | b[pos + 3];
    pos += 4;
    if (type === 4) return fromPairs(vorbisComment(b, pos));
    pos += size;
    if (last) return null;
  }
}

/** Ogg: the comment header of a Vorbis or Opus stream, in the first pages. */
function ogg(b: Uint8Array): ReplayGain | null {
  if (b.length < 4 || ascii.decode(b.subarray(0, 4)) !== "OggS") return null;
  // Comment headers can span pages; gather the first pages' payloads.
  const chunks: Uint8Array[] = [];
  let pos = 0;
  let pages = 0;
  while (pos + 27 <= b.length && pages < 8) {
    if (ascii.decode(b.subarray(pos, pos + 4)) !== "OggS") break;
    const segments = b[pos + 26];
    const table = b.subarray(pos + 27, pos + 27 + segments);
    let payload = 0;
    for (const s of table) payload += s;
    const start = pos + 27 + segments;
    chunks.push(b.subarray(start, start + payload));
    pos = start + payload;
    pages += 1;
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const joined = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    joined.set(c, off);
    off += c.length;
  }
  const text = ascii.decode(joined);
  const opus = text.indexOf("OpusTags");
  if (opus >= 0) return fromPairs(vorbisComment(joined, opus + 8));
  const vorbis = text.indexOf("\x03vorbis");
  if (vorbis >= 0) return fromPairs(vorbisComment(joined, vorbis + 7));
  return null;
}

/** MP4: `----` freeform atoms in moov/udta/meta/ilst, plus `mdta` keys. */
function mp4(b: Uint8Array): ReplayGain | null {
  if (b.length < 12 || ascii.decode(b.subarray(4, 8)) !== "ftyp") return null;
  const pairs: [string, string][] = [];
  const walk = (start: number, end: number, path: string[]) => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = u32be(b, pos);
      const type = ascii.decode(b.subarray(pos + 4, pos + 8));
      let head = 8;
      if (size === 1) {
        size = u32be(b, pos + 12);
        head = 16;
      } else if (size === 0) size = end - pos;
      if (size < head) return;
      const bodyStart = pos + head;
      const bodyEnd = Math.min(end, pos + size);
      if (
        type === "moov" ||
        type === "udta" ||
        type === "ilst" ||
        type === "trak"
      ) {
        walk(bodyStart, bodyEnd, [...path, type]);
      } else if (type === "meta") {
        walk(bodyStart + 4, bodyEnd, [...path, type]);
      } else if (path[path.length - 1] === "ilst") {
        if (type === "----") {
          let mean = "";
          let name = "";
          let value = "";
          let p = bodyStart;
          while (p + 8 <= bodyEnd) {
            const s = u32be(b, p);
            const t = ascii.decode(b.subarray(p + 4, p + 8));
            if (s < 8) break;
            if (t === "mean") mean = ascii.decode(b.subarray(p + 12, p + s));
            else if (t === "name")
              name = ascii.decode(b.subarray(p + 12, p + s));
            else if (t === "data")
              value = utf8.decode(b.subarray(p + 16, p + s));
            p += s;
          }
          if (mean.toLowerCase() === "com.apple.itunes")
            pairs.push([name, value]);
        }
      }
      pos += size;
    }
  };
  walk(0, b.length, []);
  return fromPairs(pairs);
}

/** APEv2 at the end of the file (WavPack, Monkey's Audio, Musepack). */
function ape(b: Uint8Array): ReplayGain | null {
  const windows = [b.length - 32, b.length - 32 - 128];
  for (const at of windows) {
    if (at < 0 || ascii.decode(b.subarray(at, at + 8)) !== "APETAGEX") continue;
    const size = u32le(b, at + 12);
    const count = u32le(b, at + 16);
    let pos = at + 32 - size;
    if (pos < 0) continue;
    const pairs: [string, string][] = [];
    for (let i = 0; i < count && pos + 8 <= at; i++) {
      const len = u32le(b, pos);
      pos += 8;
      let keyEnd = pos;
      while (keyEnd < at && b[keyEnd] !== 0) keyEnd += 1;
      const key = ascii.decode(b.subarray(pos, keyEnd));
      pos = keyEnd + 1;
      pairs.push([key, utf8.decode(b.subarray(pos, pos + len))]);
      pos += len;
    }
    return fromPairs(pairs);
  }
  return null;
}

export function readReplayGain(
  bytes: ArrayBuffer | Uint8Array,
): ReplayGain | null {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return id3v2(b) ?? flac(b) ?? ogg(b) ?? mp4(b) ?? ape(b);
}

/** The linear factor to apply: the gain, held back so the track's peak cannot clip. */
export function replayGainFactor(rg: ReplayGain | null, preampDb = 0): number {
  if (!rg) return 1;
  let factor = 10 ** ((rg.gainDb + preampDb) / 20);
  if (rg.peak && rg.peak > 0) factor = Math.min(factor, 1 / rg.peak);
  return factor;
}
