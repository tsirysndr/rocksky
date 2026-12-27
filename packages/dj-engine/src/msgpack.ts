// A small MessagePack codec for the remote DJ protocol: maps with string
// keys, arrays, strings, numbers, booleans, null and byte strings. Integers
// go out as the smallest int format and every other number as float64; the
// engine side reads any numeric format into its typed fields.

export type Packable =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | Packable[]
  | { [key: string]: Packable };

class Writer {
  private buf = new Uint8Array(1024);
  private view = new DataView(this.buf.buffer);
  private pos = 0;

  private ensure(n: number) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf);
    this.buf = next;
    this.view = new DataView(next.buffer);
  }

  u8(v: number) {
    this.ensure(1);
    this.buf[this.pos++] = v;
  }

  u16(v: number) {
    this.ensure(2);
    this.view.setUint16(this.pos, v);
    this.pos += 2;
  }

  u32(v: number) {
    this.ensure(4);
    this.view.setUint32(this.pos, v);
    this.pos += 4;
  }

  f64(v: number) {
    this.ensure(8);
    this.view.setFloat64(this.pos, v);
    this.pos += 8;
  }

  bytes(b: Uint8Array) {
    this.ensure(b.length);
    this.buf.set(b, this.pos);
    this.pos += b.length;
  }

  done(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder();

function write(w: Writer, v: Packable) {
  if (v === null || v === undefined) {
    w.u8(0xc0);
  } else if (typeof v === "boolean") {
    w.u8(v ? 0xc3 : 0xc2);
  } else if (typeof v === "number") {
    if (Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 32) {
      if (v >= 0) {
        if (v < 128) w.u8(v);
        else if (v < 256) {
          w.u8(0xcc);
          w.u8(v);
        } else if (v < 65536) {
          w.u8(0xcd);
          w.u16(v);
        } else {
          w.u8(0xce);
          w.u32(v);
        }
      } else if (v >= -32) {
        w.u8(v & 0xff);
      } else if (v >= -128) {
        w.u8(0xd0);
        w.u8(v & 0xff);
      } else if (v >= -32768) {
        w.u8(0xd1);
        w.u16(v & 0xffff);
      } else {
        w.u8(0xd2);
        w.u32(v >>> 0);
      }
    } else {
      w.u8(0xcb);
      w.f64(v);
    }
  } else if (typeof v === "string") {
    const b = utf8.encode(v);
    if (b.length < 32) w.u8(0xa0 | b.length);
    else if (b.length < 256) {
      w.u8(0xd9);
      w.u8(b.length);
    } else if (b.length < 65536) {
      w.u8(0xda);
      w.u16(b.length);
    } else {
      w.u8(0xdb);
      w.u32(b.length);
    }
    w.bytes(b);
  } else if (v instanceof Uint8Array) {
    if (v.length < 256) {
      w.u8(0xc4);
      w.u8(v.length);
    } else if (v.length < 65536) {
      w.u8(0xc5);
      w.u16(v.length);
    } else {
      w.u8(0xc6);
      w.u32(v.length);
    }
    w.bytes(v);
  } else if (Array.isArray(v)) {
    if (v.length < 16) w.u8(0x90 | v.length);
    else if (v.length < 65536) {
      w.u8(0xdc);
      w.u16(v.length);
    } else {
      w.u8(0xdd);
      w.u32(v.length);
    }
    for (const item of v) write(w, item);
  } else {
    const entries = Object.entries(v).filter(([, x]) => x !== undefined);
    if (entries.length < 16) w.u8(0x80 | entries.length);
    else if (entries.length < 65536) {
      w.u8(0xde);
      w.u16(entries.length);
    } else {
      w.u8(0xdf);
      w.u32(entries.length);
    }
    for (const [k, x] of entries) {
      write(w, k);
      write(w, x);
    }
  }
}

export function encode(value: Packable): Uint8Array {
  const w = new Writer();
  write(w, value);
  return w.done();
}

class Reader {
  private view: DataView;
  pos = 0;

  constructor(private buf: Uint8Array) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  u8() {
    return this.buf[this.pos++];
  }

  u16() {
    const v = this.view.getUint16(this.pos);
    this.pos += 2;
    return v;
  }

  u32() {
    const v = this.view.getUint32(this.pos);
    this.pos += 4;
    return v;
  }

  i8() {
    return this.view.getInt8(this.pos++);
  }

  i16() {
    const v = this.view.getInt16(this.pos);
    this.pos += 2;
    return v;
  }

  i32() {
    const v = this.view.getInt32(this.pos);
    this.pos += 4;
    return v;
  }

  u64() {
    const v = this.view.getBigUint64(this.pos);
    this.pos += 8;
    return Number(v);
  }

  i64() {
    const v = this.view.getBigInt64(this.pos);
    this.pos += 8;
    return Number(v);
  }

  f32() {
    const v = this.view.getFloat32(this.pos);
    this.pos += 4;
    return v;
  }

  f64() {
    const v = this.view.getFloat64(this.pos);
    this.pos += 8;
    return v;
  }

  bytes(n: number) {
    const b = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }

  str(n: number) {
    return utf8Decoder.decode(this.bytes(n));
  }
}

function read(r: Reader): Packable {
  const tag = r.u8();
  if (tag < 0x80) return tag;
  if (tag >= 0xe0) return tag - 256;
  if (tag >= 0xa0 && tag < 0xc0) return r.str(tag & 0x1f);
  if (tag >= 0x90 && tag < 0xa0) return readArray(r, tag & 0x0f);
  if (tag >= 0x80 && tag < 0x90) return readMap(r, tag & 0x0f);
  switch (tag) {
    case 0xc0:
      return null;
    case 0xc2:
      return false;
    case 0xc3:
      return true;
    case 0xc4:
      return r.bytes(r.u8()).slice();
    case 0xc5:
      return r.bytes(r.u16()).slice();
    case 0xc6:
      return r.bytes(r.u32()).slice();
    case 0xca:
      return r.f32();
    case 0xcb:
      return r.f64();
    case 0xcc:
      return r.u8();
    case 0xcd:
      return r.u16();
    case 0xce:
      return r.u32();
    case 0xcf:
      return r.u64();
    case 0xd0:
      return r.i8();
    case 0xd1:
      return r.i16();
    case 0xd2:
      return r.i32();
    case 0xd3:
      return r.i64();
    case 0xd9:
      return r.str(r.u8());
    case 0xda:
      return r.str(r.u16());
    case 0xdb:
      return r.str(r.u32());
    case 0xdc:
      return readArray(r, r.u16());
    case 0xdd:
      return readArray(r, r.u32());
    case 0xde:
      return readMap(r, r.u16());
    case 0xdf:
      return readMap(r, r.u32());
    default:
      throw new Error(`msgpack: unsupported tag 0x${tag.toString(16)}`);
  }
}

function readArray(r: Reader, n: number): Packable[] {
  const out: Packable[] = [];
  for (let i = 0; i < n; i++) out.push(read(r));
  return out;
}

function readMap(r: Reader, n: number): { [key: string]: Packable } {
  const out: { [key: string]: Packable } = {};
  for (let i = 0; i < n; i++) {
    const k = read(r);
    out[typeof k === "string" ? k : String(k)] = read(r);
  }
  return out;
}

export function decode(bytes: ArrayBuffer | Uint8Array): Packable {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return read(new Reader(buf));
}
