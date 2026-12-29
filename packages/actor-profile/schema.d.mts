import type { z } from "zod";

export type Station = { url: string; title?: string };
export const stationSchema: z.ZodType<Station>;
export const streamUrl: z.ZodType<string>;

export type ChannelEq = {
  eq: [number, number, number];
  kills: [boolean, boolean, boolean];
};
export type DjEq = { a: ChannelEq; b: ChannelEq };
export type ActorProfile = { liveRadio?: Station; djEq?: DjEq; theme?: string };
export const profileSchema: z.ZodType<ActorProfile>;
