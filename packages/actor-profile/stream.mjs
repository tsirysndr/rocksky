import http from "node:http";
import https from "node:https";
import { isUnicastIp, unicastLookup } from "@atproto-labs/fetch-node";
import { XMLValidator } from "fast-xml-parser";
import { streamUrl } from "./schema.mjs";

// Check literal IPs separately because Node skips lookup for those. Resolve
// hostnames at connection time, including every redirect and HLS variant.
function open(url, signal) {
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    client
      .get(
        url,
        {
          agent: false,
          lookup: unicastLookup,
          signal,
          headers: { "Accept-Encoding": "identity" },
        },
        resolve,
      )
      .on("error", reject);
  });
}

function audioHeader(bytes) {
  const start = bytes.toString("latin1", 0, 12);
  return (
    /^(OggS|fLaC|ADIF|RIFF....WAVE|\x1a\x45\xdf\xa3)/s.test(start) ||
    start.slice(4, 8) === "ftyp" ||
    // MPEG audio and AAC ADTS frames can start mid-packet on a live mount.
    /\xff[\xe0-\xff]/.test(bytes.toString("latin1"))
  );
}

async function inspect(response, base) {
  const type = (response.headers["content-type"] ?? "")
    .split(";")[0]
    .toLowerCase();
  const audio =
    /^(audio\/(mpeg|mp3|aacp?|x-aac|ogg|opus|flac|webm|mp4|wav)|application\/ogg)$/.test(
      type,
    );
  if (audio && response.headers["content-length"]) return false;
  const limit = audio ? 8192 : 256 * 1024;
  const chunks = [];
  let size = 0;
  for await (const chunk of response) {
    chunks.push(chunk.subarray(0, limit - size));
    size += chunk.length;
    if (size >= limit) {
      if (!audio) return false;
      break;
    }
  }
  const bytes = Buffer.concat(chunks);
  if (audio) return bytes.length >= 512 && audioHeader(bytes);

  const text = bytes.toString().trim();
  if (text.startsWith("#EXTM3U")) {
    if (/^#EXT-X-ENDLIST/m.test(text)) return false;
    const variant = /^#EXT-X-STREAM-INF:[^\n]*\n([^#\s][^\r\n]*)/m.exec(text);
    if (variant) return variant[1].trim();
    const segment =
      /^#EXTINF:[0-9.]+,[^\n]*\n(?:#[^\n]*\n)*([^#\s][^\r\n]*)/m.exec(text);
    if (!segment || !/^#EXT-X-TARGETDURATION:[1-9]\d*/m.test(text))
      return false;
    const media = new URL(segment[1].trim(), base);
    return (
      streamUrl.safeParse(media.href).success &&
      isUnicastIp(media.hostname) !== false
    );
  }
  return (
    /^(?:<\?xml[^>]+>\s*)?<MPD\s[^>]*\btype\s*=\s*["']dynamic["']/.test(text) &&
    /<Representation[\s>]/.test(text) &&
    /<(?:SegmentTemplate|SegmentList|SegmentBase)[\s>]/.test(text) &&
    /(?:mimeType|contentType)\s*=\s*["']audio[/"']/.test(text) &&
    XMLValidator.validate(text) === true
  );
}

export async function checkStream(value, request = open) {
  const signal = AbortSignal.timeout(8000);
  try {
    let url = new URL(value);
    for (let i = 0; i < 5; i++) {
      if (
        !streamUrl.safeParse(url.href).success ||
        isUnicastIp(url.hostname) === false
      )
        return false;
      const response = await request(url, signal);
      try {
        if (
          [301, 302, 303, 307, 308].includes(response.statusCode) &&
          response.headers.location
        ) {
          url = new URL(response.headers.location, url);
          continue;
        }
        if (response.statusCode !== 200) return false;
        const result = await inspect(response, url);
        if (typeof result === "boolean") return result;
        url = new URL(result, url);
      } finally {
        response.destroy();
      }
    }
  } catch {
    // Offline, invalid redirect, private destination or timeout.
  }
  return false;
}
