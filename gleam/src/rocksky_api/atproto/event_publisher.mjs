// Shared by the Node and Gleam XRPC adapters. No publisher identity, PDS
// destination, record type or record key comes from the procedure body.
import { TID, cidForCbor } from "@atproto/common";
import { lexToIpld } from "@atproto/lexicon";
import { z } from "zod";

const calendar = "community.lexicon.calendar.event";
const music = "app.rocksky.event.music";
const publishers = new Map([
  ["did:plc:vegqomyce4ssoqs7zwqvgqty", "rocksky.app"],
  ["did:plc:7vdlgi2bflelz7mmuxoqjfcr", "tsiry-sandratraina.com"],
]);
export const canPublish = (did, handle) =>
  !!handle && publishers.get(did) === handle;

const text = (n) => z.string().trim().min(1).max(n);
const url = text(2048)
  .url()
  .regex(/^https?:\/\//i)
  .optional();
const date = z
  .string()
  .datetime({ offset: true })
  .refine((v) => Number.isFinite(Date.parse(v)));
const coordinate = (max) =>
  text(24)
    .regex(/^-?\d+(\.\d+)?$/)
    .refine((v) => Math.abs(Number(v)) <= max)
    .optional();
const schema = z
  .object({
    name: text(256),
    description: text(5000).optional(),
    startsAt: date,
    endsAt: date.optional(),
    kind: z.enum([
      "concert",
      "festival",
      "club-night",
      "dj-set",
      "livestream",
      "release-party",
      "listening-party",
    ]),
    genre: text(128).optional(),
    status: z.enum([
      "scheduled",
      "planned",
      "rescheduled",
      "postponed",
      "cancelled",
    ]),
    mode: z.enum(["inperson", "hybrid", "virtual"]),
    venue: text(256).optional(),
    street: text(256).optional(),
    locality: text(128).optional(),
    region: text(128).optional(),
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    postalCode: text(32).optional(),
    latitude: coordinate(90),
    longitude: coordinate(180),
    streamUrl: url,
    website: url,
    ticketsUrl: url,
    imageUrl: url,
    ticketmaster: text(128).optional(),
    poster: text(76000)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .optional(),
    posterAlt: text(256).optional(),
    artists: z
      .array(
        z
          .object({
            name: text(256),
            uri: text(2048)
              .regex(
                /^at:\/\/did:[a-z0-9]+:[a-zA-Z0-9._:%-]+\/app\.rocksky\.artist\/[a-zA-Z0-9._:~-]+$/,
              )
              .optional(),
            role: z.enum([
              "headliner",
              "support",
              "opener",
              "dj",
              "special-guest",
              "performer",
            ]),
            stage: text(128).optional(),
            startsAt: date.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict()
  .refine(
    (v) => !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt),
    "End must be after start.",
  )
  .refine(
    (v) => v.mode === "virtual" || (v.venue && v.locality && v.country),
    "Provide the venue, city and country.",
  )
  .refine((v) => v.mode === "inperson" || v.streamUrl, "Provide a stream link.")
  .refine((v) => !!v.latitude === !!v.longitude, "Provide both coordinates.")
  .refine((v) => !(v.poster && v.imageUrl), "Choose a poster or an image URL.");

const invalid = (message) => ({ status: 400, message });
export async function publishEvent(agent, did, handle, input) {
  if (!canPublish(did, handle))
    return { status: 403, message: "Event publishing is restricted." };
  if (!agent || agent.did !== did)
    return { status: 401, message: "Sign in again to publish events." };
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    return invalid([...issue.path, issue.message].join(" · "));
  }
  const v = result.data;
  const locations = [];
  if (v.mode !== "virtual") {
    locations.push({
      $type: "community.lexicon.location.address",
      name: v.venue,
      country: v.country,
      ...select(v, ["street", "locality", "region", "postalCode"]),
    });
    if (v.latitude)
      locations.push({
        $type: "community.lexicon.location.geo",
        name: v.venue,
        latitude: v.latitude,
        longitude: v.longitude,
      });
  }
  if (v.mode !== "inperson")
    locations.push({
      $type: calendar + "#uri",
      name: "Online",
      uri: v.streamUrl,
    });
  const createdAt = new Date().toISOString();
  const event = {
    $type: calendar,
    createdAt,
    mode: calendar + "#" + v.mode,
    status: calendar + "#" + v.status,
    locations,
    uris: v.website ? [{ name: "Website", uri: v.website }] : [],
    ...select(v, ["name", "description", "startsAt", "endsAt"]),
  };
  try {
    const repo = agent.com.atproto.repo;
    if (v.poster) {
      const { default: sharp } = await import("sharp");
      const bytes = Buffer.from(v.poster, "base64");
      if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)
        return invalid("The poster must be a JPEG.");
      const image = await sharp(bytes, {
        limitInputPixels: 2000000,
      })
        .rotate()
        .jpeg({ quality: 88 })
        .toBuffer({ resolveWithObject: true })
        .catch(() => null);
      if (!image) return invalid("The poster could not be read.");
      const {
        data: { blob },
      } = await repo.uploadBlob(image.data, { encoding: "image/jpeg" });
      event.media = [
        {
          $type: calendar + "#media",
          role: "thumbnail",
          alt: v.posterAlt || v.name,
          content: blob,
          aspect_ratio: { width: image.info.width, height: image.info.height },
        },
      ];
    }
    // Derive the strong reference from exactly the DAG-CBOR value the PDS
    // will store, including the uploaded BlobRef. Both creates commit together.
    const rkey = TID.nextStr();
    const uri = "at://" + did + "/" + calendar + "/" + rkey;
    const subject = {
      uri,
      cid: (await cidForCbor(lexToIpld(event))).toString(),
    };
    const lineup = {
      $type: music,
      createdAt,
      subject,
      ...select(v, ["artists", "kind", "genre", "ticketsUrl", "imageUrl"]),
    };
    if (v.ticketmaster) lineup.externalIds = { ticketmaster: v.ticketmaster };
    await repo.applyWrites({
      repo: did,
      writes: [event, lineup].map((value) => ({
        $type: "com.atproto.repo.applyWrites#create",
        collection: value.$type,
        rkey,
        value,
      })),
    });
    return { uri, musicUri: "at://" + did + "/" + music + "/" + rkey };
  } catch (e) {
    if (e.status === 429)
      return {
        status: 429,
        message: "Your PDS is rate limited. Please try again later.",
      };
    if (e.status === 401 || e.status === 403)
      return {
        status: 401,
        message: "Sign in again to grant event publishing permissions.",
      };
    return {
      status: 502,
      message:
        "Publication could not be confirmed. Check your events before retrying.",
    };
  }
}
function select(obj, keys) {
  return Object.fromEntries(
    keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]),
  );
}

// Imported shows can have different record keys for the two halves. Only
// accept an exact calendar URI and derive the music URI from the primary DB.
function recordKey(uri, did, collection) {
  const prefix = `at://${did}/${collection}/`;
  if (typeof uri !== "string" || !uri.startsWith(prefix)) return null;
  const key = uri.slice(prefix.length);
  return /^[A-Za-z0-9._~:-]{1,512}$/.test(key) && key !== "." && key !== ".."
    ? key
    : null;
}

export async function deleteEvent(db, agent, did, handle, input) {
  const denied = {
    status: 403,
    message: "Only the approved organizer can remove this event.",
  };
  if (!canPublish(did, handle)) return denied;
  const uri = input?.uri;
  const calendarKey = recordKey(uri, did, calendar);
  if (!calendarKey) return denied;
  const login = {
    status: 401,
    message: "Sign in again to grant event removal permissions.",
  };
  if (!agent || agent.did !== did) return login;

  let row;
  try {
    [row] = (
      await db.query(
        `SELECT e.xata_id, e.music_uri FROM events e
     JOIN users u ON u.xata_id = e.created_by
     WHERE e.uri = $1 AND u.did = $2 AND u.handle = $3`,
        [uri, did, handle],
      )
    ).rows;
  } catch {
    return {
      status: 502,
      message: "Could not verify event ownership. No records were removed.",
    };
  }
  if (!row) return invalid("Event not found.");
  const musicKey = recordKey(row.music_uri, did, music);
  if (!musicKey) return denied;
  try {
    await agent.com.atproto.repo.applyWrites({
      repo: did,
      writes: [
        {
          $type: "com.atproto.repo.applyWrites#delete",
          collection: music,
          rkey: musicKey,
        },
        {
          $type: "com.atproto.repo.applyWrites#delete",
          collection: calendar,
          rkey: calendarKey,
        },
      ],
    });
  } catch (e) {
    if (e.status === 401 || e.status === 403) return login;
    if (e.status === 429)
      return {
        status: 429,
        message: "Your PDS is rate limited. Please try again later.",
      };
    return {
      status: 502,
      message:
        "Could not confirm removal from your PDS. Refresh before retrying.",
    };
  }
  // Jetstream may have already applied the same deletion. Foreign keys
  // cascade to the lineup and RSVPs without deleting any artists.
  try {
    await db.query(
      "DELETE FROM events WHERE xata_id = $1 AND uri = $2 AND music_uri = $3",
      [row.xata_id, uri, row.music_uri],
    );
  } catch {
    return {
      status: 502,
      message:
        "Removed from your PDS. Rocksky could not confirm database cleanup. Refresh before retrying.",
    };
  }
  return { uri };
}
