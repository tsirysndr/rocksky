import {
  actorEndpoint,
  loadActor,
  ProfileError,
  saveActor,
} from "./actorProfile";
import styled from "@emotion/styled";
import { zodResolver } from "@hookform/resolvers/zod";
import { stationSchema, type Station } from "@rocksky/actor-profile/schema.mjs";
import {
  IconArrowUpRight,
  IconBroadcast,
  IconPencil,
} from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 6px 0 44px;
  @media (max-width: 700px) {
    margin: 0 0 36px;
  }

  > a,
  > button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    padding: 6px 12px;
    font:
      13px RockfordSansMedium,
      sans-serif;
    cursor: pointer;
    color: var(--color-text-muted);
    background: transparent;
    border: 1px dashed var(--color-border);
    &:hover {
      color: var(--color-primary);
      border-color: currentColor;
    }
  }
  a {
    min-width: 0;
    max-width: 100%;
    border: 0;
    background: color-mix(
      in srgb,
      var(--color-primary) 13%,
      var(--color-background)
    );
    color: var(--color-primary);
    text-decoration: none;
    &:hover {
      background: color-mix(
        in srgb,
        var(--color-primary) 21%,
        var(--color-background)
      );
    }
    svg {
      flex-shrink: 0;
    }
    span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  a + button {
    border: 0;
    padding: 7px;
  }
`;

const Dialog = styled.dialog`
  box-sizing: border-box;
  width: min(440px, 94vw);
  padding: 24px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-background);
  color: var(--color-text);
  box-shadow: 0 20px 60px rgb(0 0 0 / 25%);
  &::backdrop {
    background: rgb(0 0 0 / 45%);
    backdrop-filter: blur(3px);
  }
  h2 {
    margin: 0;
    font:
      20px RockfordSansBold,
      sans-serif;
  }
  p {
    color: var(--color-text-muted);
    font-size: 14px;
    line-height: 1.5;
    margin: 8px 0 18px;
  }
  label {
    display: block;
    margin-top: 14px;
    font:
      14px RockfordSansMedium,
      sans-serif;
  }
  input {
    box-sizing: border-box;
    width: 100%;
    padding: 11px 12px;
    margin-top: 6px;
    background: var(--color-input-background);
    color: inherit;
    border: 1px solid var(--color-border);
    border-radius: 9px;
    font:
      15px RockfordSansRegular,
      sans-serif;
    &:focus {
      outline: 2px solid var(--color-primary);
    }
  }
  [role="alert"] {
    display: block;
    font-size: 13px;
    margin-top: 6px;
    color: var(--color-danger);
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 22px;
    flex-wrap: wrap;
  }
  button {
    border: none;
    border-radius: 999px;
    padding: 9px 15px;
    background: var(--color-menu-hover);
    color: inherit;
    font:
      14px RockfordSansMedium,
      sans-serif;
    cursor: pointer;
    &:disabled {
      cursor: wait;
      opacity: 0.6;
    }
    &[type="submit"] {
      background: var(--color-primary);
      color: var(--color-on-primary);
    }
    &.remove {
      color: var(--color-danger);
      background: transparent;
      margin-right: auto;
      padding-left: 0;
    }
  }
`;

type Props = { apiUrl: string; did: string; owner: boolean };

export default function ProfileRadio({ apiUrl, did, owner }: Props) {
  const [editing, setEditing] = useState(false);
  const client = useQueryClient();
  const queryKey = ["actor-profile", did];
  const endpoint = actorEndpoint(apiUrl, did);
  const {
    data: station,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      (await loadActor(endpoint, signal)).liveRadio ?? null,
  });

  if (station === undefined)
    return owner && isError ? (
      <Row>
        <button onClick={() => void refetch()}>Retry loading live radio</button>
      </Row>
    ) : null;
  if (!station && !owner) return null;

  return (
    <Row data-profile-radio>
      {station && (
        <a
          href={station.url}
          title={station.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconBroadcast size={16} />
          <span>{station.title ?? "Live radio"}</span>
          <IconArrowUpRight size={14} />
        </a>
      )}
      {owner && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={station ? "Edit live radio" : "Add live radio"}
        >
          {station ? (
            <IconPencil size={15} />
          ) : (
            <>
              <IconBroadcast size={16} /> Add live radio
            </>
          )}
        </button>
      )}
      {owner && editing && (
        <Editor
          station={station}
          endpoint={endpoint}
          close={() => setEditing(false)}
          saved={async (next) => {
            await client.cancelQueries({ queryKey });
            client.setQueryData(queryKey, next);
            setEditing(false);
          }}
        />
      )}
    </Row>
  );
}

function Editor({
  station,
  endpoint,
  close,
  saved,
}: {
  station: Station | null;
  endpoint: string;
  close: () => void;
  saved: (next: Station | null) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Station>({
    resolver: zodResolver(stationSchema),
    defaultValues: station ?? { title: "", url: "" },
  });
  const busy = isSubmitting || removing;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function update(next: Station | null) {
    if (!next) setRemoving(true);
    try {
      const result = await saveActor(endpoint, { liveRadio: next });
      await saved(result.liveRadio ?? null);
    } catch (error) {
      setError(
        error instanceof ProfileError && error.status === 422 ? "url" : "root",
        {
          message:
            error instanceof ProfileError
              ? error.message
              : "Couldn’t update live radio. Please try again.",
        },
      );
    } finally {
      setRemoving(false);
    }
  }

  return (
    <Dialog
      ref={dialog}
      aria-labelledby="radio-heading"
      aria-describedby="radio-help"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form noValidate onSubmit={handleSubmit(update)}>
        <h2 id="radio-heading">{station ? "Edit" : "Add"} live radio</h2>
        <p id="radio-help">
          Visitors can open your station from your profile. Use a public audio
          stream, HLS (.m3u8) or MPEG-DASH (.mpd) link. Your full URL and any
          title you provide will be published on your PDS.
        </p>
        <label>
          Stream URL
          <input
            type="url"
            placeholder="https://radio.example.com/live"
            {...register("url")}
            disabled={busy}
            aria-invalid={!!errors.url}
          />
        </label>
        {errors.url && <span role="alert">{errors.url.message}</span>}
        <label>
          Station title (optional)
          <input
            placeholder="Midnight Radio"
            maxLength={80}
            {...register("title")}
            disabled={busy}
            aria-invalid={!!errors.title}
          />
        </label>
        {errors.title && <span role="alert">{errors.title.message}</span>}
        {errors.root && <span role="alert">{errors.root.message}</span>}
        <footer>
          {station && (
            <button
              className="remove"
              type="button"
              disabled={busy}
              onClick={() => void update(null)}
            >
              Remove
            </button>
          )}
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            {isSubmitting ? "Checking…" : "Save"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
