import { ensureValidDid, ensureValidHandle, ensureValidRecordKey } from "@atproto/syntax";

export function validEventPath(authority, key) {
  try {
    if (authority.startsWith("did:")) ensureValidDid(authority);
    else ensureValidHandle(authority);
    ensureValidRecordKey(key);
    return true;
  } catch {
    return false;
  }
}

const schedule = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export function eventDate(value) {
  const start = Date.parse(value);
  return Number.isFinite(start) ? schedule.format(start) + " UTC" : "Date to be announced";
}

export function cardImage(sources) {
  for (const url of sources.toArray()) {
    if (/^https?:\/\//i.test(url) && URL.canParse(url))
      return url.replace(/^(https:\/\/s\d+\.ticketm\.net\/dam\/a\/.+)_SOURCE$/, "$1_RETINA_LANDSCAPE_16_9.jpg");
  }
  return "";
}
