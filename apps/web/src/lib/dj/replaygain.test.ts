import { describe, expect, it } from "vitest";
import { readReplayGain, replayGainFactor } from "./replaygain";

const enc = new TextEncoder();
const cat = (...parts: (Uint8Array | number[])[]) => {
  const arrays = parts.map((p) =>
    p instanceof Uint8Array ? p : new Uint8Array(p),
  );
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
};
const be32 = (n: number) => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];
const le32 = (n: number) => [
  n & 255,
  (n >>> 8) & 255,
  (n >>> 16) & 255,
  (n >>> 24) & 255,
];
const syncsafe = (n: number) => [
  (n >>> 21) & 127,
  (n >>> 14) & 127,
  (n >>> 7) & 127,
  n & 127,
];

function txxx(key: string, value: string) {
  const body = cat([0], enc.encode(key), [0], enc.encode(value));
  return cat(enc.encode("TXXX"), syncsafe(body.length), [0, 0], body);
}

function vorbisBlock(pairs: [string, string][]) {
  const vendor = enc.encode("test");
  const entries = pairs.map(([k, v]) => enc.encode(`${k}=${v}`));
  return cat(
    le32(vendor.length),
    vendor,
    le32(entries.length),
    ...entries.flatMap((e) => [new Uint8Array(le32(e.length)), e]),
  );
}

describe("readReplayGain", () => {
  it("reads ID3v2.4 TXXX frames", () => {
    const frames = cat(
      txxx("REPLAYGAIN_TRACK_GAIN", "-6.50 dB"),
      txxx("REPLAYGAIN_TRACK_PEAK", "0.95"),
    );
    const file = cat(
      enc.encode("ID3"),
      [4, 0, 0],
      syncsafe(frames.length),
      frames,
      [255, 251, 0, 0],
    );
    expect(readReplayGain(file)).toEqual({ gainDb: -6.5, peak: 0.95 });
  });

  it("reads a FLAC vorbis comment block", () => {
    const block = vorbisBlock([["REPLAYGAIN_TRACK_GAIN", "+2.10 dB"]]);
    const file = cat(
      enc.encode("fLaC"),
      [0, 0, 0, 34],
      new Uint8Array(34),
      [
        0x84,
        (block.length >> 16) & 255,
        (block.length >> 8) & 255,
        block.length & 255,
      ],
      block,
    );
    expect(readReplayGain(file)).toEqual({ gainDb: 2.1, peak: null });
  });

  it("reads Opus tags from Ogg pages", () => {
    const tags = cat(
      enc.encode("OpusTags"),
      vorbisBlock([
        ["replaygain_track_gain", "-3 dB"],
        ["REPLAYGAIN_TRACK_PEAK", "1.1"],
      ]),
    );
    const page = (payload: Uint8Array) =>
      cat(
        enc.encode("OggS"),
        new Uint8Array(22),
        [1],
        [payload.length],
        payload,
      );
    const file = cat(page(enc.encode("OpusHead\0\0\0\0")), page(tags));
    expect(readReplayGain(file)).toEqual({ gainDb: -3, peak: 1.1 });
  });

  it("reads iTunes freeform atoms from MP4", () => {
    const atom = (type: string, ...body: (Uint8Array | number[])[]) => {
      const content = cat(...body);
      return cat(be32(8 + content.length), enc.encode(type), content);
    };
    const freeform = atom(
      "----",
      atom("mean", [0, 0, 0, 0], enc.encode("com.apple.iTunes")),
      atom("name", [0, 0, 0, 0], enc.encode("replaygain_track_gain")),
      atom("data", [0, 0, 0, 1, 0, 0, 0, 0], enc.encode("-8.25 dB")),
    );
    const file = cat(
      atom("ftyp", enc.encode("M4A ")),
      atom(
        "moov",
        atom("udta", atom("meta", [0, 0, 0, 0], atom("ilst", freeform))),
      ),
    );
    expect(readReplayGain(file)).toEqual({ gainDb: -8.25, peak: null });
  });

  it("reads an APEv2 tag at the end of the file", () => {
    const item = (key: string, value: string) => {
      const v = enc.encode(value);
      return cat(le32(v.length), [0, 0, 0, 0], enc.encode(key), [0], v);
    };
    const items = cat(item("REPLAYGAIN_TRACK_GAIN", "-1.00 dB"));
    const footer = cat(
      enc.encode("APETAGEX"),
      le32(2000),
      le32(items.length + 32),
      le32(1),
      [0, 0, 0, 0],
      new Uint8Array(8),
    );
    const file = cat(enc.encode("wvpk"), new Uint8Array(100), items, footer);
    expect(readReplayGain(file)).toEqual({ gainDb: -1, peak: null });
  });

  it("returns null for untagged or unknown data", () => {
    expect(readReplayGain(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it("turns the gain into a factor the peak cannot push past full scale", () => {
    expect(replayGainFactor(null)).toBe(1);
    expect(replayGainFactor({ gainDb: -6.0206, peak: null })).toBeCloseTo(
      0.5,
      3,
    );
    expect(replayGainFactor({ gainDb: 6, peak: 0.8 })).toBeCloseTo(1.25, 3);
    expect(replayGainFactor({ gainDb: -6, peak: null }, 6)).toBeCloseTo(1, 3);
  });
});
