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
    if (venue && startsAt)
      for (const name of names)
        keys.push(
          JSON.stringify([
            key(name),
            startsAt.slice(0, 10),
            country,
            key(venue),
          ]),
        );
    const seen = keys.some((k) => this.keys.has(k));
    if (!seen) for (const k of keys) this.keys.add(k);
    return seen;
  }
}

export async function matchShow(
  show: Listing,
  artists: ReturnType<typeof indexArtists>,
  seen: SeenShows,
  now: number,
  until: number,
): Promise<Prepared | undefined> {
  if (!show.lineup.some((name) => artists.has(key(name)))) return;
  const result = await prepare(show, undefined, {
    provider: show.provider,
    artistName: show.lineup[0],
    genre: show.genre,
    artistUri: async (name) => artists.get(key(name)),
  });
  if (!result) return;
  const start = Date.parse(result.calendar.startsAt);
  if (!(start > now && start <= until)) return;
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
