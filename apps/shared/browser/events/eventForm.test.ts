import { describe, expect, it } from "bun:test";
import { eventPayload, eventSchema } from "./eventForm";

const draft = {
  name: "  Summer show  ",
  kind: "concert",
  status: "scheduled",
  mode: "inperson",
  startsAt: "2028-05-20T18:30",
  endsAt: "2028-05-20T21:00",
  venue: "The Hall",
  locality: "Paris",
  country: "fr",
  artists: [
    { name: "First", role: "opener", startsAt: "2028-05-20T19:00" },
    { name: "Second", role: "headliner" },
  ],
};
describe("event creation", () => {
  it("sends UTC instants, country codes and the exact billing order", () => {
    const body = JSON.parse(eventPayload(eventSchema.parse(draft)));
    expect(body.startsAt).toBe(new Date(draft.startsAt).toISOString());
    expect(body.artists[0].startsAt).toBe(
      new Date("2028-05-20T19:00").toISOString(),
    );
    expect(body.artists.map((a: { name: string }) => a.name)).toEqual([
      "First",
      "Second",
    ]);
    expect(body.country).toBe("FR");
    expect(body.name).toBe("Summer show");
  });
  it("keeps selected artist links and allows unlisted performers", () => {
    const uri = "at://did:plc:example/app.rocksky.artist/abc";
    const artists = [
      { ...draft.artists[0], uri },
      { ...draft.artists[1], uri: "" },
    ];
    const payload = JSON.parse(
      eventPayload(eventSchema.parse({ ...draft, artists })),
    );
    expect(payload.artists[0].uri).toBe(uri);
    expect(payload.artists[1].uri).toBeUndefined();
    expect(
      eventSchema.safeParse({
        ...draft,
        artists: [{ ...artists[0], uri: "https://example.org" }],
      }).success,
    ).toBe(false);
  });
  it("rejects incomplete or conflicting inputs", () => {
    for (const change of [
      { name: " " },
      { artists: [] },
      { country: "" },
      { endsAt: draft.startsAt },
      { latitude: "0" },
      { latitude: "91", longitude: "1" },
      { imageUrl: "javascript:alert(1)" },
      { mode: "virtual" },
      { mode: "hybrid" },
      { imageUrl: "https://example.org/p.jpg", poster: "abc" },
    ])
      expect(eventSchema.safeParse({ ...draft, ...change }).success).toBe(
        false,
      );
  });
  it("omits the physical location when switching to an online event", () => {
    const body = JSON.parse(
      eventPayload(
        eventSchema.parse({
          ...draft,
          mode: "virtual",
          streamUrl: "https://example.org/live",
        }),
      ),
    );
    expect(body.venue).toBeUndefined();
    expect(body.streamUrl).toBe("https://example.org/live");
  });
});
