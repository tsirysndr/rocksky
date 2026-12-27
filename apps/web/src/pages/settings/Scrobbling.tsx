import { useAtomValue } from "jotai";
import { profileAtom } from "../../atoms/profile";
import { Panel, SpaceAccess, useRecords } from "../../components/PersonalSpace";
import { IconLock, IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { privateRequest, type Listen } from "../../api/personalSpaces";
import Main from "../../layouts/Main";
import { PageWrap, Title } from "./audio/styles";

function ScrobblingOptions({ did, handle }: { did: string; handle: string }) {
  const settings = useQuery({
    queryKey: ["private-history", did],
    queryFn: () => privateRequest<{ enabled: boolean }>(did, "settings"),
    retry: false,
    gcTime: 0,
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      privateRequest(did, "settings", "PUT", { enabled }),
    onSuccess: () => settings.refetch(),
  });
  const page = useRecords<Listen>(did, "history");
  const remove = useMutation({
    mutationFn: (key: string) => privateRequest(did, key, "DELETE"),
    onSuccess: () => page.refetch(),
  });
  const error = settings.error || toggle.error || page.error || remove.error;
  return (
    <Panel>
      <div className="row">
        <h2>
          <IconLock size={20} />
          Private scrobbling
        </h2>
        <button
          role="switch"
          aria-label="Private scrobbling"
          aria-checked={!!settings.data?.enabled}
          disabled={!settings.data || toggle.isPending}
          onClick={() => {
            if (
              !settings.data?.enabled ||
              window.confirm(
                "Publish new scrobbles publicly again? Past private listens will stay private.",
              )
            )
              toggle.mutate(!settings.data?.enabled);
          }}
        >
          {toggle.isPending
            ? "Saving…"
            : settings.data?.enabled
              ? "On"
              : settings.data
                ? "Off"
                : "Unavailable"}
        </button>
      </div>
      <p>
        When on, new scrobbles from all connected devices go to your personal
        Space and stay out of public profiles, charts and Teal. Previous posts
        and activity shared directly by other apps are unchanged.
      </p>

      <SpaceAccess
        handle={handle}
        refresh={() => {
          void settings.refetch();
          void page.refetch();
        }}
      />
      {error && <p role="alert">{error.message}</p>}
      <h3>Private listening history</h3>
      <div>
        {page.isLoading && <p>Loading your history…</p>}
        {page.data?.pages[0]?.items.length === 0 && (
          <p>No private listens yet.</p>
        )}
        {page.data?.pages
          .flatMap((p) => p.items)
          .map(({ rkey, value }) => (
            <div className="row entry" key={rkey}>
              <div>
                <strong>{value.title}</strong>
                <p>
                  {value.artist} · {value.album}
                </p>
              </div>
              <small>{new Date(value.playedAt).toLocaleString()}</small>
              <button
                disabled={remove.isPending}
                aria-label={"Delete listen " + value.title}
                onClick={() => {
                  if (window.confirm("Delete this private listen?"))
                    remove.mutate("history/" + rkey);
                }}
              >
                <IconTrash size={16} />
              </button>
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
    </Panel>
  );
}
export default function Scrobbling() {
  const profile = useAtomValue(profileAtom);
  return (
    <Main>
      <PageWrap>
        <Title>Scrobbling</Title>
        {profile && (
          <ScrobblingOptions
            key={profile.did}
            did={profile.did}
            handle={profile.handle}
          />
        )}
      </PageWrap>
    </Main>
  );
}
