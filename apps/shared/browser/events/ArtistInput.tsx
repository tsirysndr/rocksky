import { IconCheck, IconMicrophone2 } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useController, type Control } from "react-hook-form";
import type { ReadEvents } from "./event";
import { artistUri, type EventFormValues } from "./eventForm";

type Hit = {
  id: string;
  name: string;
  picture?: string;
  uri?: string;
  _federation?: { indexUid: string };
};

export default function ArtistInput({
  index,
  control,
  get,
}: {
  index: number;
  control: Control<EventFormValues>;
  get: ReadEvents;
}) {
  const id = useId();
  const { field, fieldState } = useController({
    control,
    name: `artists.${index}.name`,
  });
  const { field: link } = useController({
    control,
    name: `artists.${index}.uri`,
  });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState("");
  const query = field.value.trim();
  const searching = open && query.length >= 2;
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => setSettled(query), 200);
    return () => clearTimeout(timer);
  }, [query, searching]);
  const { data, isError } = useQuery({
    queryKey: ["event-artist-suggestions", query],
    enabled: searching && settled === query,
    queryFn: async ({ signal }) => {
      const result = (await get(
        "app.rocksky.feed.search",
        { query, size: 20 },
        { signal },
      )) as { hits: Hit[] };
      return result.hits
        .filter((h) => h._federation?.indexUid === "artists" && h.name)
        .slice(0, 5);
    },
    staleTime: 30000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const options = data ?? [];
  function close() {
    setOpen(false);
    setActive(-1);
  }
  function select(hit: Hit) {
    field.onChange(hit.name);
    link.onChange(artistUri.safeParse(hit.uri).success ? hit.uri : "");
    close();
  }
  return (
    <div className="ev-artist-input">
      <label htmlFor={id}>Artist name *</label>
      <input
        {...field}
        id={id}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={searching && options.length > 0}
        aria-controls={
          searching && options.length ? id + "-options" : undefined
        }
        aria-activedescendant={
          searching && options[active] ? id + "-" + active : undefined
        }
        aria-invalid={!!fieldState.error}
        placeholder="Search or enter a name"
        onFocus={() => setOpen(!link.value)}
        onBlur={() => {
          field.onBlur();
          close();
        }}
        onChange={(e) => {
          field.onChange(e);
          link.onChange("");
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && searching) {
            e.preventDefault();
            e.stopPropagation();
            close();
            return;
          }
          if (!options.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const next =
              e.key === "ArrowDown"
                ? (active + 1) % options.length
                : active <= 0
                  ? options.length - 1
                  : active - 1;
            setActive(next);
            document
              .getElementById(id + "-" + next)
              ?.scrollIntoView({ block: "nearest" });
          } else if (e.key === "Enter" && searching && options[active]) {
            e.preventDefault();
            select(options[active]);
          }
        }}
      />
      {fieldState.error && (
        <small role="alert">{fieldState.error.message}</small>
      )}
      {link.value && (
        <small className="ev-linked">
          <IconCheck size={14} />
          Linked to Rocksky
        </small>
      )}
      {searching &&
        (options.length ? (
          <div
            id={id + "-options"}
            role="listbox"
            aria-label="Matching artists"
          >
            {options.map((hit, i) => (
              <div
                role="option"
                id={id + "-" + i}
                key={hit.id}
                aria-selected={active === i}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => select(hit)}
              >
                {hit.picture ? (
                  <img
                    alt=""
                    src={hit.picture}
                    onError={(e) => (e.currentTarget.hidden = true)}
                  />
                ) : (
                  <IconMicrophone2 size={20} />
                )}
                <span>{hit.name}</span>
              </div>
            ))}
          </div>
        ) : (
          <small role="status" className="ev-muted">
            {isError
              ? "Search unavailable. You can still enter a name."
              : data
                ? "No match. You can keep this name."
                : "Searching artists…"}
          </small>
        ))}
    </div>
  );
}
