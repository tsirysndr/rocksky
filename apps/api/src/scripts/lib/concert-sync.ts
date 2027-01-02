import { prepare, type Prepared } from "./concert";
import type { Listing } from "./concert-feeds";

export type ArtistRow = { name: string; uri?: string | null };
const key = (value: string) => value.trim().toLowerCase();

export function indexArtists(rows: ArtistRow[]) {
  const artists = new Map<string, string | undefined>();
  const ambiguous = new Set<string>();
  for (const row of rows) {
    const name = key(row.name);
    if (artists.has(name)) ambiguous.add(name);
    artists.set(name, row.uri ?? undefined);
  }
  for (const name of ambiguous) artists.delete(name);
  return artists;
}

export class SeenShows {
  private keys = new Set<string>();
  private times = new Map<string, number[]>();
  add(
    ids: Prepared["music"]["externalIds"],
    names: string[],
    startsAt: string,
    venue: string,
    country: string,
  ) {
    const keys = Object.entries(ids ?? {}).map(
      ([source, id]) => source + ":" + id,
    );
    const time = Date.parse(startsAt);
    const places: string[] = [];
    if (venue && Number.isFinite(time)) {
      const venueKey = key(venue)
        .normalize("NFKC")
        .replace(/^the +/, "")
        .replace(/[^\p{L}\p{N}]/gu, "");
      for (const name of names) {
        const place = JSON.stringify([key(name), country, venueKey]);
        places.push(place);
        keys.push(place + startsAt.slice(0, 10));
      }
    }
    // Door times and performance times can fall on opposite sides of midnight UTC.
    const seen =
      keys.some((k) => this.keys.has(k)) ||
      places.some((place) =>
        this.times.get(place)?.some((t) => Math.abs(t - time) < 6 * 3600000),
      );
    if (!seen) {
      for (const k of keys) this.keys.add(k);
      for (const place of places) {
        const times = this.times.get(place) ?? [];
        times.push(time);
        this.times.set(place, times);
      }
    }
    return seen;
  }
}

export async function matchShow(
  show: Listing,
  artists: ReturnType<typeof indexArtists>,
  seen: SeenShows,
  now: number,
  until: number,
  discover = false,
): Promise<Prepared | undefined> {
  if (!discover && !show.lineup.some((name) => artists.has(key(name)))) return;
  const result = await prepare(show, undefined, {
    provider: show.provider,
    artistName: show.lineup[0],
    genre: show.genre,
    artistUri: async (name) => artists.get(key(name)),
  });
  if (!result) return;
  const start = Date.parse(result.calendar.startsAt);
  if (!(start > now && start <= until)) return;
  if (discover && show.provider === "ticketmaster") {
    const [headliner, ...support] = show.lineup;
    const venue = show.venue.name;
    if (!show.title || key(show.title) === key(headliner))
      result.calendar.name = headliner + " at " + venue;
    result.calendar.description =
      headliner +
      " at " +
      venue +
      (support.length ? " with " + support.join(", ") : "") +
      ".";
    const tags =
      show.profiles
        ?.get(headliner)
        ?.tags.filter((t) => t !== show.genre)
        .map(key) ?? [];
    const kind = venue.match(
      /\b(stadium|arena|amphitheatre|amphitheater|theatre|theater|club)\b/i,
    )?.[0];
    if (kind) tags.push(key(kind));
    if (tags.length) result.music.tags = [...new Set(tags)];
  }
  if (show.imageUrl) result.music.imageUrl = show.imageUrl;
  for (const artist of result.music.artists)
    artist.mbid = show.mbids?.get(artist.name);
  if (
    seen.add(
      result.music.externalIds,
      show.lineup,
      result.calendar.startsAt,
      show.venue.name,
      show.venue.country,
    )
  )
    return;
  return result;
}
