import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getFeed, getFeedGenerators, getScrobbles } from "../api/feed";
import { withTimeout } from "../lib/withTimeout";

export const FEED_TIMEOUT_MS = 15_000;
export const FEED_RETRIES = 3;

export const useFeedGeneratorsQuery = () =>
  useQuery({
    queryKey: ["feedGenerators"],
    queryFn: getFeedGenerators,
  });

export const useFeedInfiniteQuery = (feed: string, limit = 30) =>
  useInfiniteQuery({
    queryKey: ["infiniteFeed", feed],
    queryFn: async ({ pageParam, signal }) => {
      const data = await withTimeout(signal, FEED_TIMEOUT_MS, (s) =>
        getFeed(feed, limit, pageParam as string | undefined, s),
      );
      return { feed: data.songs, nextCursor: data.cursor };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    initialPageParam: undefined as string | undefined,
    retry: FEED_RETRIES,
  });

export const useScrobbleInfiniteQuery = (
  did: string,
  following = false,
  limit = 30,
  enabled = true,
) =>
  useInfiniteQuery({
    queryKey: ["infiniteScrobbles", did, following],
    queryFn: async ({ pageParam, signal }) => {
      const data = await withTimeout(signal, FEED_TIMEOUT_MS, (s) =>
        getScrobbles(did, following, pageParam as number, limit, s),
      );
      return {
        scrobbles: data.scrobbles,
        nextOffset:
          data.scrobbles.length === limit
            ? (pageParam as number) + limit
            : undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    initialPageParam: 0,
    enabled: !!did && enabled,
    retry: FEED_RETRIES,
  });
