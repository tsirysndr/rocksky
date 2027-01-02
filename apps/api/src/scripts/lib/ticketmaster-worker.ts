import { createHash } from "node:crypto";
import { TID, cidForCbor, jsonToIpld } from "@atproto/common";
import { CALENDAR_EVENT, EVENT_MUSIC, type Prepared } from "./concert";
import type { Listing } from "./concert-feeds";

export const artistCollection = "app.rocksky.artist";
export const publisher = "did:plc:vegqomyce4ssoqs7zwqvgqty";
export const markets = [
  "US",
  "GB",
  "FR",
  "JP",
  "CA",
  "DE",
  "ES",
  "AU",
  "NL",
  "IE",
  "IT",
  "MX",
  "SE",
  "BR",
];
export const hash = (name: string) =>
  createHash("sha256").update(name.toLowerCase()).digest("hex");

// A TID carries microseconds since epoch. Reserve the last two slots in
// each millisecond for the calendar and its music annotation.
export function recordKey(createdAt: string, slot: number) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 999)
    throw Error("Invalid TID slot");
  return TID.fromTime(Date.parse(createdAt) * 1000 + slot, 17).toString();
}

export type Credit = { at: number; points: number };
export function budget(history: Credit[], creates: number, now: number) {
  const used = (ms: number) =>
    history.reduce((n, c) => n + (c.at > now - ms ? c.points : 0), 0);
  const points = creates * 3;
  if (used(86400000) + points > 12000) return "daily";
  if (used(3600000) + points > 3600) return "hourly";
  return "ok";
}

export function cooldown(
  headers: { get: (name: string) => string | null },
  now: number,
) {
  const value = headers.get("retry-after");
  const after = Number(value)
    ? now + Number(value) * 1000
    : Date.parse(value ?? "");
  const reset =
    headers.get("ratelimit-reset") || headers.get("rate-limit-reset");
  const until = Number(reset) ? Number(reset) * 1000 : Date.parse(reset ?? "");
  return Math.max(now + 60000, after || 0, until || 0);
}

export function artistRecord(name: string, item: Listing, createdAt: string) {
  const profile = item.profiles?.get(name);
  return {
    $type: artistCollection,
    name,
    pictureUrl: profile?.pictureUrl,
    externalIds: profile?.ticketmasterId
      ? { ticketmaster: profile.ticketmasterId }
      : undefined,
    tags: profile?.tags ?? [],
    createdAt,
  };
}
export type Profile = ReturnType<typeof artistRecord>;
export function create(collection: string, rkey: string, value: object) {
  return {
    $type: "com.atproto.repo.applyWrites#create",
    collection,
    rkey,
    value: JSON.parse(JSON.stringify(value)),
  };
}
export async function eventWrites(show: Prepared, createdAt: string) {
  const calendar = create(CALENDAR_EVENT, recordKey(createdAt, 998), {
    ...show.calendar,
    createdAt,
  });
  const uri = `at://${publisher}/${CALENDAR_EVENT}/${calendar.rkey}`;
  const cid = (await cidForCbor(jsonToIpld(calendar.value))).toString();
  return [
    calendar,
    create(EVENT_MUSIC, recordKey(createdAt, 999), {
      ...show.music,
      createdAt,
      subject: { uri, cid },
    }),
  ];
}

// Some manually published concerts only have the older ticket ID embedded
// in a website link rather than a Discovery identifier in externalIds.
export function ticketLinkId(url: string) {
  return url
    ?.match(
      /^https?:\/\/(?:[\w-]+\.)*ticketmaster\.[a-z.]+\/.*?event\/([a-z0-9_-]+)/i,
    )?.[1]
    ?.toLowerCase();
}
