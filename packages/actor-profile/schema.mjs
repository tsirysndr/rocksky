import { z } from "zod";

export const streamUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!/^https?:\/\/[^/\\\s]/i.test(value) || /[\\\s]/.test(value))
      return false;
    try {
      const url = new URL(value);
      return (
        !url.username &&
        !url.password &&
        !url.hash &&
        url.href.length <= 2048 &&
        (url.hostname.includes(".") || url.hostname.startsWith("["))
      );
    } catch {
      return false;
    }
  }, "Enter a public HTTP or HTTPS stream URL without credentials.");

export const stationSchema = z
  .object({
    url: streamUrl,
    title: z.string().trim().max(80).optional(),
  })
  .transform(({ url, title }) => (title ? { url, title } : { url }));

const band = z.number().int().min(-1000).max(1000);
const channel = z.object({
  eq: z.tuple([band, band, band]),
  kills: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
});
export const profileFields = {
  liveRadio: stationSchema,
  djEq: z.object({ a: channel, b: channel }),
  theme: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((value) => new TextEncoder().encode(value).length <= 64),
};
export const profileSchema = z.object(profileFields).partial();
export const patchSchema = profileSchema
  .extend({
    liveRadio: stationSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
