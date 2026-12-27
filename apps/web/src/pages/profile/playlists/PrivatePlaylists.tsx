import { Panel, useRecords } from "../../../components/PersonalSpace";
import { IconLock, IconPlus, IconTrash } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { privateRequest, type Playlist } from "../../../api/personalSpaces";
import { useCatalogSearch } from "../../../hooks/useSearch";
import { isTrackHit } from "../../../types/search";

type Draft = Playlist & { rkey?: string };
export function PrivatePlaylistEditor({
  did,
  initial,
  cancel,
  saved,
}: {
  did: string;
  initial: Draft;
  cancel: () => void;
  saved: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [query, setQuery] = useState("");
  const search = useCatalogSearch(query);
  const save = useMutation({
    mutationFn: () => privateRequest(did, "playlists", "POST", draft),
    onSuccess: saved,
  });
  const songs = draft.songs;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3>{draft.rkey ? "Edit private playlist" : "New private playlist"}</h3>
      <input
        required
        maxLength={512}
        placeholder="Playlist name"
        aria-label="Playlist name"
        value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
      />
      <input
        maxLength={256}
        placeholder="Description (optional)"
        aria-label="Description"
        value={draft.description}
        onChange={(e) => setDraft({ ...draft, description: e.target.value })}
      />
      <input
        type="search"
        aria-label="Search the song catalog"
        placeholder="Search songs by title or artist"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
      />
      {search.isError && <p role="alert">Song search is unavailable.</p>}
      {search.data?.hits
        .filter(isTrackHit)
        .filter((t) => t.uri)
        .slice(0, 6)
        .map((track) => (
          <div className="row" key={track.id}>
            <span>
              {track.title} · {track.artist}
            </span>
            <button
              type="button"
              disabled={songs.length >= 200}
              onClick={() => {
                setDraft({
                  ...draft,
                  songs: [
                    ...songs,
                    {
                      uri: track.uri!,
                      title: track.title,
                      artist: track.artist,
                    },
                  ],
                });
                setQuery("");
              }}
            >
              <IconPlus size={14} />
              Add
            </button>
          </div>
        ))}
      <small>{songs.length} / 200 songs</small>
      {songs.map((song, i) => (
        <div className="row" key={i}>
          <span>
            {i + 1}. {song.title} · {song.artist}
          </span>
          <div>
            {i > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = [...songs];
                  next.splice(i, 1);
                  next.splice(i - 1, 0, song);
                  setDraft({ ...draft, songs: next });
                }}
              >
                Move up
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setDraft({ ...draft, songs: songs.filter((_, j) => j !== i) })
              }
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      {save.error && <p role="alert">{save.error.message}</p>}
      <div className="row">
        <button type="button" disabled={save.isPending} onClick={cancel}>
          Cancel
        </button>
        <button disabled={save.isPending || !draft.name.trim()}>
          <IconLock size={16} />
          Save privately
        </button>
      </div>
    </form>
  );
}

export default function PrivatePlaylists({
  did,
  term,
}: {
  did: string;
  term: string;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const page = useRecords<Playlist>(did, "playlists");
  const remove = useMutation({
    mutationFn: (key: string) => privateRequest(did, key, "DELETE"),
    onSuccess: () => page.refetch(),
  });
  const items = page.data?.pages.flatMap((p) => p.items) ?? [];
  if (!items.length) return null;
  const filter = term.trim().toLowerCase();
  return (
    <Panel>
      <h2>
        <IconLock size={18} />
        Only you
      </h2>
      {remove.error && <p role="alert">{remove.error.message}</p>}
      {draft ? (
        <PrivatePlaylistEditor
          did={did}
          initial={draft}
          cancel={() => setDraft(null)}
          saved={() => {
            setDraft(null);
            void page.refetch();
          }}
        />
      ) : (
        <div>
          {items
            .filter(({ value }) =>
              [value.name, value.description].some((text) =>
                text.toLowerCase().includes(filter),
              ),
            )
            .map(({ rkey, value }) => (
              <div className="entry" key={rkey}>
                <div className="row">
                  <h3>{value.name}</h3>
                  <button onClick={() => setDraft({ ...value, rkey })}>
                    Edit songs
                  </button>
                  <button
                    aria-label={"Delete " + value.name}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm("Delete this private playlist?"))
                        remove.mutate("playlists/" + rkey);
                    }}
                  >
                    <IconTrash size={16} />
                  </button>
                </div>
                <p>{value.description}</p>
                <ol>
                  {value.songs.map((s, i) => {
                    const [, , did, , key] = s.uri.split("/");
                    return (
                      <li key={i}>
                        <Link to="/$did/song/$rkey" params={{ did, rkey: key }}>
                          {s.title} · {s.artist}
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          {page.hasNextPage && (
            <button
              disabled={page.isFetchingNextPage}
              onClick={() => void page.fetchNextPage()}
            >
              Load more
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}
