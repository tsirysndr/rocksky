/* eslint-disable @typescript-eslint/no-explicit-any */
// The `any` returns preserve the previous untyped axios `response.data`
// contract for existing consumers.
import { rocksky } from "../lib/rocksky";

export const getScrobbleByUri = async (uri: string): Promise<any> => {
  if (uri.includes("app.rocksky.song")) return null;
  try {
    return await rocksky().scrobble(uri);
  } catch {
    return null;
  }
};

export const getFeedGenerators = async (): Promise<any> => {
  try {
    return await rocksky().feedGenerators();
  } catch {
    return null;
  }
};

// Feed loaders throw on failure so react-query retries and reports the error;
// an empty array here used to be cached as a successful, empty feed.
export const getFeed = async (
  uri: string,
  limit?: number,
  cursor?: string,
  signal?: AbortSignal,
) => {
  const data = (await rocksky().get(
    "app.rocksky.feed.getFeed",
    { feed: uri, limit, cursor },
    { signal },
  )) as {
    feed: { scrobble: Record<string, unknown> }[];
    cursor?: string;
  };
  return {
    songs: data.feed.map(({ scrobble }) => scrobble),
    cursor: data.cursor,
  };
};

export const getScrobbles = async (
  did: string,
  following = false,
  offset = 0,
  limit = 30,
  signal?: AbortSignal,
): Promise<{ scrobbles: any[] }> => {
  const data = (await rocksky().get(
    "app.rocksky.scrobble.getScrobbles",
    { did, following, limit, offset },
    { signal },
  )) as { scrobbles?: any[] };
  return { scrobbles: data.scrobbles ?? [] };
};
