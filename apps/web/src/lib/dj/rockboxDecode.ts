// Fallback decoder for what the browser cannot decode itself (WavPack, APE,
// WMA, Musepack, TTA, tracker modules…): the Rockbox codecs compiled to
// WebAssembly, run in their own worker, decoding the whole file to 16-bit
// stereo PCM. The core is the same bundle the in-browser player uses, served
// under /rockbox; where it is not served (the desktop app plays natively) the
// fallback simply reports that it cannot help.

const CORE_PATH = "/rockbox/rockbox-core.js";

export interface DecodedPcm {
  /** Interleaved stereo 16-bit samples. */
  pcm: Int16Array;
  sampleRate: number;
}

const WORKER_SOURCE = `
let ready = null;
function boot(coreUrl) {
  if (!ready) {
    ready = (async () => {
      importScripts(coreUrl);
      return RockboxModule({ mainScriptUrlOrBlob: coreUrl });
    })();
  }
  return ready;
}
// Memory growth detaches every earlier view, so always look at the live buffer.
function live(M) {
  return M.wasmMemory ? M.wasmMemory.buffer : M.HEAPU8.buffer;
}
function u32(M, ptr) {
  return new Uint32Array(live(M), ptr, 1)[0];
}
onmessage = async (e) => {
  const { id, coreUrl, bytes, ext } = e.data;
  try {
    const M = await boot(coreUrl);
    const path = "/dj-" + id + "." + ext;
    M.FS.writeFile(path, new Uint8Array(bytes));
    const need = M.lengthBytesUTF8(path) + 1;
    const p = M._malloc(need);
    M.stringToUTF8(path, p, need);
    const outLen = M._malloc(4);
    const outRate = M._malloc(4);
    const ptr = M._rb_decode_file(p, outLen, outRate);
    const len = u32(M, outLen);
    const rate = u32(M, outRate);
    try { M.FS.unlink(path); } catch (_) {}
    M._free(p);
    M._free(outLen);
    M._free(outRate);
    if (!ptr || len < 2) throw new Error("rockbox could not decode this file");
    const pcm = new Int16Array(live(M), ptr, len).slice();
    M._rb_buffer_free(ptr, len);
    postMessage({ id, pcm: pcm.buffer, rate }, [pcm.buffer]);
  } catch (err) {
    postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
`;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (v: DecodedPcm) => void; reject: (e: Error) => void }
>();

function ensureWorker(): Worker {
  if (worker) return worker;
  const url = URL.createObjectURL(
    new Blob([WORKER_SOURCE], { type: "application/javascript" }),
  );
  worker = new Worker(url);
  worker.onmessage = (
    e: MessageEvent<{
      id: number;
      pcm?: ArrayBuffer;
      rate?: number;
      error?: string;
    }>,
  ) => {
    const entry = pending.get(e.data.id);
    if (!entry) return;
    pending.delete(e.data.id);
    if (e.data.pcm && e.data.rate)
      entry.resolve({
        pcm: new Int16Array(e.data.pcm),
        sampleRate: e.data.rate,
      });
    else entry.reject(new Error(e.data.error ?? "decode failed"));
  };
  worker.onerror = (e) => {
    for (const entry of pending.values())
      entry.reject(new Error(e.message || "decoder worker failed"));
    pending.clear();
  };
  return worker;
}

/** Whether the Rockbox core is served here; false in the desktop app. */
export async function rockboxDecoderAvailable(): Promise<boolean> {
  try {
    const res = await fetch(CORE_PATH, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

/** The file extension Rockbox should assume, from the server's type or the bytes. */
export function guessExtension(
  contentType: string | null,
  bytes: ArrayBuffer,
  url: string,
): string {
  const head = new Uint8Array(bytes.slice(0, 16));
  const ascii = (n: number) => String.fromCharCode(...head.slice(0, n));
  if (ascii(4) === "wvpk") return "wv";
  if (ascii(4) === "MAC ") return "ape";
  if (ascii(4) === "MPCK" || ascii(3) === "MP+") return "mpc";
  if (ascii(4) === "TTA1") return "tta";
  if (ascii(4) === "fLaC") return "flac";
  if (ascii(4) === "OggS") return "ogg";
  if (ascii(3) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0))
    return "mp3";
  if (ascii(4) === "RIFF") return "wav";
  if (ascii(4) === "FORM") return "aiff";
  if (String.fromCharCode(...head.slice(4, 8)) === "ftyp") return "m4a";
  if (
    head[0] === 0x30 &&
    head[1] === 0x26 &&
    head[2] === 0xb2 &&
    head[3] === 0x75
  )
    return "wma";
  const byType: Record<string, string> = {
    "audio/x-wavpack": "wv",
    "audio/wavpack": "wv",
    "audio/x-ape": "ape",
    "audio/ape": "ape",
    "audio/x-ms-wma": "wma",
    "audio/x-musepack": "mpc",
    "audio/x-tta": "tta",
    "audio/flac": "flac",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/aiff": "aiff",
  };
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (byType[type]) return byType[type];
  const fromUrl = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url)?.[1]?.toLowerCase();
  return fromUrl ?? "bin";
}

export function decodeWithRockbox(
  bytes: ArrayBuffer,
  ext: string,
): Promise<DecodedPcm> {
  const id = nextId++;
  const coreUrl = new URL(CORE_PATH, window.location.origin).href;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ensureWorker().postMessage({ id, coreUrl, bytes, ext }, [bytes]);
  });
}

/** Lifts worker PCM into an AudioBuffer at the context's rate, resampling if needed. */
export async function pcmToAudioBuffer(
  ctx: AudioContext,
  decoded: DecodedPcm,
): Promise<AudioBuffer> {
  const frames = decoded.pcm.length >> 1;
  const native = ctx.createBuffer(2, frames, decoded.sampleRate);
  for (let c = 0; c < 2; c++) {
    const out = native.getChannelData(c);
    for (let i = 0; i < frames; i++) out[i] = decoded.pcm[i * 2 + c] / 32768;
  }
  if (decoded.sampleRate === ctx.sampleRate) return native;
  const length = Math.ceil((frames * ctx.sampleRate) / decoded.sampleRate);
  const offline = new OfflineAudioContext(2, length, ctx.sampleRate);
  const source = offline.createBufferSource();
  source.buffer = native;
  source.connect(offline.destination);
  source.start();
  return offline.startRendering();
}
