import { describe, expect, it } from "vitest";
import { decode, encode } from "./msgpack";

describe("msgpack", () => {
  it("round-trips the shapes the DJ protocol uses", () => {
    const msg = {
      t: "eq",
      deck: "a",
      band: 2,
      value: -0.5,
      on: true,
      rate: null,
      hotcues: [null, 12.25, 300000],
      big: 70000,
      neg: -40000,
      bins: new Uint8Array([0, 128, 255]),
    };
    const out = decode(encode(msg)) as typeof msg;
    expect(out.t).toBe("eq");
    expect(out.band).toBe(2);
    expect(out.value).toBeCloseTo(-0.5);
    expect(out.on).toBe(true);
    expect(out.rate).toBeNull();
    expect(out.hotcues).toEqual([null, 12.25, 300000]);
    expect(out.big).toBe(70000);
    expect(out.neg).toBe(-40000);
    expect(Array.from(out.bins)).toEqual([0, 128, 255]);
  });

  it("uses the compact formats", () => {
    expect(encode(5)).toEqual(new Uint8Array([5]));
    expect(encode(-1)).toEqual(new Uint8Array([0xff]));
    expect(encode("ab")).toEqual(new Uint8Array([0xa2, 0x61, 0x62]));
    expect(encode({ a: true }).length).toBe(4);
  });

  it("reads float32 and 64-bit integers from the engine", () => {
    const f32 = new Uint8Array([0xca, 0x3f, 0x80, 0x00, 0x00]);
    expect(decode(f32)).toBe(1);
    const u64 = new Uint8Array([0xcf, 0, 0, 0, 0, 0, 0, 1, 0]);
    expect(decode(u64)).toBe(256);
  });
});
