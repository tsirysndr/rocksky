import { z } from "zod";
import { canCreate, type Viewer } from "./event";

export const eventKinds = [
  "concert",
  "festival",
  "club-night",
  "dj-set",
  "livestream",
  "release-party",
  "listening-party",
] as const;
export const billing = [
  "headliner",
  "support",
  "opener",
  "dj",
  "special-guest",
  "performer",
] as const;
export const eventStatuses = [
  "scheduled",
  "planned",
  "rescheduled",
  "postponed",
  "cancelled",
] as const;
const text = (n: number) => z.string().trim().max(n).optional();
const url = z
  .string()
  .trim()
  .max(2048)
  .url("Enter a valid URL")
  .regex(/^https?:\/\//i, "Use http or https")
  .or(z.literal(""))
  .optional();
const date = z
  .string()
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    "Enter a date and time",
  );
const coordinate = (max: number) =>
  z
    .string()
    .trim()
    .max(24)
    .refine(
      (v) => !v || (/^-?\d+(\.\d+)?$/.test(v) && Math.abs(Number(v)) <= max),
      "Enter a value between −" + max + " and " + max,
    )
    .optional();

export const artistUri = z
  .string()
  .regex(
    /^at:\/\/did:[a-z0-9]+:[a-zA-Z0-9._:%-]+\/app\.rocksky\.artist\/[a-zA-Z0-9._:~-]+$/,
  );

export const eventSchema = z
  .object({
    name: z.string().trim().min(1, "Enter an event name").max(256),
    kind: z.enum(eventKinds),
    status: z.enum(eventStatuses),
    genre: text(128),
    description: text(5000),
    startsAt: date,
    endsAt: date.or(z.literal("")).optional(),
    mode: z.enum(["inperson", "virtual", "hybrid"]),
    venue: text(256),
    street: text(256),
    locality: text(128),
    region: text(128),
    country: text(2),
    postalCode: text(32),
    latitude: coordinate(90),
    longitude: coordinate(180),
    streamUrl: url,
    website: url,
    ticketsUrl: url,
    ticketmaster: text(128),
    imageUrl: url,
    poster: text(76000),
    posterAlt: text(256),
    artists: z
      .array(
        z.object({
          uri: artistUri.or(z.literal("")).optional(),
          name: z.string().trim().min(1, "Enter an artist name").max(256),
          role: z.enum(billing),
          stage: text(128),
          startsAt: date.or(z.literal("")).optional(),
        }),
      )
      .min(1)
      .max(50),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (v.endsAt && Date.parse(v.endsAt) <= Date.parse(v.startsAt))
      issue("endsAt", "End must be after start");
    if (v.mode !== "virtual") {
      if (!v.venue) issue("venue", "Enter a venue");
      if (!v.locality) issue("locality", "Enter a city");
      if (!/^[A-Za-z]{2}$/.test(v.country ?? ""))
        issue("country", "Enter a two-letter country code");
      if (!!v.latitude !== !!v.longitude)
        issue(v.latitude ? "longitude" : "latitude", "Enter both coordinates");
    }
    if (v.mode !== "inperson" && !v.streamUrl)
      issue("streamUrl", "Enter the stream link");
    if (v.poster && v.imageUrl) issue("imageUrl", "Choose an upload or a URL");
  });
export type EventFormValues = z.infer<typeof eventSchema>;
const iso = (value?: string) =>
  value ? new Date(value).toISOString() : undefined;
export function eventPayload(v: EventFormValues) {
  const {
    venue,
    street,
    locality,
    region,
    postalCode,
    country,
    latitude,
    longitude,
    streamUrl,
    artists,
    ...rest
  } = v;
  const body = {
    ...rest,
    startsAt: iso(v.startsAt),
    endsAt: iso(v.endsAt),
    ...(v.mode !== "virtual" && {
      venue,
      street,
      locality,
      region,
      postalCode,
      country: country?.toUpperCase(),
      latitude,
      longitude,
    }),
    ...(v.mode !== "inperson" && { streamUrl }),
    artists: artists.map((a) => ({
      ...a,
      stage: a.stage || undefined,
      startsAt: iso(a.startsAt),
    })),
  };
  return JSON.stringify(body, (_, value) => (value === "" ? undefined : value));
}

// Leave room for the rest of the form within the XRPC server's 100 KiB JSON limit.
export async function preparePoster(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPEG, PNG or WebP up to 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Unable to process the poster.");
    for (const size of [1280, 960, 720, 480]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
      if (data && data.length <= 76000) return data;
    }
    throw Error("Choose a smaller poster.");
  } finally {
    bitmap.close();
  }
}

export async function publishEvent(
  apiUrl: string,
  viewer: Viewer,
  values: EventFormValues,
) {
  const token = localStorage.getItem("token");
  if (!token || !canCreate(viewer))
    throw Error("Sign in with an approved organizer account.");
  const body = eventPayload(values);
  if (new Blob([body]).size > 100 * 1024)
    throw Error(
      "Event too large. Shorten the description or use a poster URL.",
    );
  const response = await fetch(apiUrl + "/xrpc/app.rocksky.event.createEvent", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Error(data?.message || "Could not publish the event.");
  if (
    typeof data?.uri !== "string" ||
    !data.uri.startsWith(
      "at://" + viewer.did + "/community.lexicon.calendar.event/",
    )
  )
    throw Error(
      "Publication could not be confirmed. Check your events before retrying.",
    );
  return data.uri as string;
}
