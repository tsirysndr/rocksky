import LoginHandleSuggestions from "./LoginHandleSuggestions";
import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "baseui/input";
import {
  handleError,
  normalizeHandle,
  searchHandleSuggestions,
} from "../handle-lookup";

export default function LoginHandleInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const listId = useId();
  const errorId = useId();
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState("");
  const normalized = normalizeHandle(value);
  const error = touched && !focused ? handleError(value) : undefined;

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(normalized), 300);
    return () => window.clearTimeout(timer);
  }, [normalized]);

  const visible = open && normalized.length >= 2;
  const ready = visible && normalized === query;
  const suggestions = useQuery({
    queryKey: ["signin", "handle-suggestions", query],
    queryFn: ({ signal }) => searchHandleSuggestions(query, signal),
    enabled: ready,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const actors = ready ? (suggestions.data ?? []) : [];
  const choose = (actor: { handle: string }) => {
    onChange(actor.handle);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="login-suggestions-anchor">
      <Input
        name="handle"
        clearOnEscape={false}
        aria-label="Atmosphere handle"
        aria-describedby={error ? errorId : undefined}
        error={!!error}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={
          visible && actors[active] ? `${listId}-option-${active}` : undefined
        }
        onFocus={() => {
          setFocused(true);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            setActive(-1);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            if (!actors.length) return;
            const next =
              event.key === "ArrowDown"
                ? (active + 1) % actors.length
                : active <= 0
                  ? actors.length - 1
                  : active - 1;
            setActive(next);
            document
              .getElementById(`${listId}-option-${next}`)
              ?.scrollIntoView({ block: "nearest" });
          } else if (event.key === "Enter" && visible && actors[active]) {
            event.preventDefault();
            choose(actors[active]);
          }
        }}
        onBlur={() => {
          setFocused(false);
          setOpen(false);
          setTouched(true);
          if (!handleError(value)) onChange(normalized);
        }}
        autoComplete="off"
        maxLength={254}
        startEnhancer={
          <div className="text-[var(--color-text-muted)] bg-[var(--color-input-background)]">
            @
          </div>
        }
        placeholder="<username>.bsky.social"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        overrides={{
          Root: {
            style: {
              backgroundColor: "var(--color-input-background)",
              borderColor: "var(--color-input-background)",
            },
          },
          StartEnhancer: {
            style: {
              backgroundColor: "var(--color-input-background)",
            },
          },
          InputContainer: {
            style: {
              backgroundColor: "var(--color-input-background)",
            },
          },
          Input: {
            props: {
              "aria-expanded": visible,
              autoCapitalize: "none",
              spellCheck: false,
            },
            style: {
              color: "var(--color-text)",
              caretColor: "var(--color-text)",
            },
          },
        }}
      />
      {visible && (
        <LoginHandleSuggestions
          id={listId}
          actors={actors}
          activeSuggestion={active}
          chooseHandle={choose}
          loading={!ready || suggestions.isFetching}
          failed={suggestions.isError}
          retry={() => void suggestions.refetch()}
        />
      )}
      {error && (
        <small id={errorId} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
