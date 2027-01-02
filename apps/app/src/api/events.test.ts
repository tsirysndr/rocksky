import type { ArtistEvent } from "../types/event";
import { expect, mock, test } from "bun:test";
import { client } from ".";

mock.module("../storage", () => ({
  storage: { getToken: () => "viewer-token" },
}));
const { getArtistEvents, deleteEvent } = await import("./events");

test("On Tour filters the event directory by artist and preserves the viewer and page", async () => {
  const uri = "at://did:plc:artist/app.rocksky.artist/record";
  const signal = new AbortController().signal;
  const events: ArtistEvent[] = [
    {
      uri: "at://did:plc:organizer/community.lexicon.calendar.event/record",
      locations: [],
      uris: [],
      name: "Tour date",
      viewerRsvp: "community.lexicon.calendar.rsvp#going",
    },
  ];
  const adapter = client.defaults.adapter;
  try {
    client.defaults.adapter = async (config) => {
      expect(config.url).toBe("/xrpc/app.rocksky.event.getEvents");
      expect(config.params).toEqual({
        artist: uri,
        limit: 20,
        offset: 40,
        includePast: false,
      });
      expect(config.headers.Authorization).toBe("Bearer viewer-token");
      expect(config.signal).toBe(signal);
      return {
        data: { events },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };
    expect(await getArtistEvents(uri, 20, 40, signal)).toEqual(events);
  } finally {
    client.defaults.adapter = adapter;
  }
});

test("remove event posts only the calendar URI using the active session", async () => {
  const uri =
    "at://did:plc:vegqomyce4ssoqs7zwqvgqty/community.lexicon.calendar.event/show";
  const adapter = client.defaults.adapter;
  try {
    client.defaults.adapter = async (config) => {
      expect(config.url).toBe("/xrpc/app.rocksky.event.deleteEvent");
      expect(config.method).toBe("post");
      expect(JSON.parse(config.data)).toEqual({ uri });
      expect(config.headers.Authorization).toBe("Bearer viewer-token");
      return {
        data: { uri },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };
    await deleteEvent(uri);
  } finally {
    client.defaults.adapter = adapter;
  }
});
