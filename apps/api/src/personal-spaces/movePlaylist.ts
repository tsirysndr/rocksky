import type { Agent } from "@atproto/api";
import { z } from "zod";
import { personalSpace, playlistSchema } from "./spaces";

const collection = "app.rocksky.playlist";
const entries = "app.rocksky.playlist.song";
const deletion = "com.atproto.repo.applyWrites#delete" as const;

export const moveInput = playlistSchema.omit({ songs: true }).extend({
  uri: z.string().max(512),
});

export class MoveError extends Error {}

// Read the owner's actual records, including entries not yet indexed by Jetstream.
// No public delete is attempted until the private record has been acknowledged.
export async function movePlaylist(
  agent: Agent,
  input: z.infer<typeof moveInput>,
  mirrored: (uri: string) => Promise<boolean>,
) {
  const repo = agent.assertDid;
  const rkey = input.uri.split("/").pop()!;
  if (
    !/^[a-zA-Z0-9_~.:-]+$/.test(rkey) ||
    rkey === "." ||
    rkey === ".." ||
    input.uri !== `at://${repo}/${collection}/${rkey}`
  )
    throw new MoveError("Only the playlist owner can change visibility.");
  if (await mirrored(input.uri))
    throw new MoveError(
      "This playlist is managed by My Library and cannot be moved.",
    );
  const api = agent.com.atproto;
  const {
    data: { cid },
  } = await api.sync.getLatestCommit({ did: repo });
  if (!cid) throw new MoveError("Could not verify your current repository.");
  const { data: source } = await api.repo.getRecord({ repo, collection, rkey });
  if (
    source.uri !== input.uri ||
    !z.object({ $type: z.literal(collection) }).safeParse(source.value).success
  )
    throw new MoveError("Could not verify the public playlist.");
  const songs = [];
  const writes: { $type: typeof deletion; collection: string; rkey: string }[] =
    [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const { data } = await api.repo.listRecords({
      repo,
      collection: entries,
      limit: 100,
      reverse: true,
      cursor,
    });
    for (const { uri, value } of data.records) {
      const record = value as {
        playlist?: { uri?: string };
        song?: { uri?: string };
        title?: string;
        artist?: string;
      };
      if (record.playlist?.uri !== input.uri) continue;
      const entryKey = uri.split("/").pop();
      if (!entryKey || uri !== `at://${repo}/${entries}/${entryKey}`)
        throw new MoveError("Could not verify playlist entries.");
      songs.push({
        uri: record.song?.uri,
        title: record.title,
        artist: record.artist,
      });
      writes.push({ $type: deletion, collection: entries, rkey: entryKey });
      if (writes.length >= 200)
        throw new MoveError(
          "Only playlists with up to 199 entries can be moved in one operation.",
        );
    }
    cursor = data.cursor;
    if (cursor && seen.has(cursor))
      throw new MoveError("Could not read all playlist entries.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  const draft = playlistSchema.safeParse({ ...input, songs });
  if (!draft.success)
    throw new MoveError(
      "Some songs could not be copied. The public playlist is unchanged.",
    );
  const saved = await personalSpace(agent, "playlists").save(draft.data);
  writes.push({ $type: deletion, collection, rkey });
  try {
    await api.repo.applyWrites({ repo, swapCommit: cid, writes });
  } catch {
    throw new MoveError(
      "A private copy was saved, but public removal was not confirmed. Check your public playlist before retrying.",
    );
  }
  return saved;
}
