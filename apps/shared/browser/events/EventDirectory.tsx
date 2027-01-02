import {
  IconAdjustmentsHorizontal,
  IconArrowUpRight,
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
  IconMapPin,
  IconPlus,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  type ArtistEvent,
  type Viewer,
  type Filters,
  type ReadEvents,
  type DirectoryLinkProps,
  canCreate,
  dateRange,
  eventPath,
  matches,
  placeOf,
  venueOf,
} from "./event";
import EventBackButton from "./EventBackButton";
import { Poster } from "./Poster";
import "./events.css";

const pageSize = 100;
const batch = 12;
const countries = new Intl.DisplayNames(["en"], { type: "region" });
const formatDate = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const dates = [
  ["", "All dates"],
  ["today", "Today"],
  ["tomorrow", "Tomorrow"],
  ["weekend", "This weekend"],
  ["week", "Next 7 days"],
];
const kinds = [
  "concert",
  "festival",
  "club-night",
  "dj-set",
  "livestream",
  "release-party",
  "listening-party",
];
const genres = [
  "Alternative",
  "Classical",
  "Country",
  "Dance/Electronic",
  "Folk",
  "Hip-Hop/Rap",
  "Jazz",
  "Latin",
  "Metal",
  "Pop",
  "R&B",
  "Rock",
  "World",
];

function Creator({ viewer }: { viewer: Viewer }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const command = "bun event -- " + viewer.handle;
  return (
    <>
      <button
        className="ev-primary"
        onClick={() => dialog.current?.showModal()}
      >
        <IconPlus size={17} />
        Create event
      </button>
      <dialog ref={dialog} className="ev-create" aria-label="Create event">
        <form method="dialog">
          <button aria-label="Close" className="ev-icon">
            <IconX />
          </button>
        </form>
        <h2>Create event</h2>
        <p>
          Publish as @{viewer.handle} using the Rocksky event publisher. Run
          this command from <code>apps/api</code> in your configured checkout.
        </p>
        <pre>{command}</pre>
        <button
          className="ev-primary"
          onClick={async () => {
            await navigator.clipboard.writeText(command);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy command"}
        </button>
        <p>
          Enter the venue, dates, lineup and poster, then review the records
          before publishing.
        </p>
      </dialog>
    </>
  );
}

function Section({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ev-section">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function Highlights({
  featured,
  Link,
}: {
  featured: ArtistEvent[];
  Link: ComponentType<DirectoryLinkProps>;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const el = rail.current!;
    const measure = () => {
      const start = el.scrollLeft <= 1;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setEdges((prev) =>
        prev.start === start && prev.end === end ? prev : { start, end },
      );
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY))
        return;
      const max = el.scrollWidth - el.clientWidth;
      if (
        (e.deltaY < 0 && el.scrollLeft <= 1) ||
        (e.deltaY > 0 && el.scrollLeft >= max - 1)
      )
        return;
      e.preventDefault();
      const unit =
        e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientWidth : 1;
      el.scrollLeft += e.deltaY * unit;
    };
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    measure();
    el.addEventListener("scroll", measure);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", measure);
      el.removeEventListener("wheel", wheel);
    };
  }, [featured.length]);
  function step(direction: number) {
    const el = rail.current!;
    const width =
      el.children[1].getBoundingClientRect().left -
      el.children[0].getBoundingClientRect().left;
    const cards = Math.round(el.clientWidth / width);
    el.scrollTo({
      left: (Math.round(el.scrollLeft / width) + direction * cards) * width,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <>
      <Section title="Highlights">
        {!(edges.start && edges.end) && (
          <div className="ev-arrows">
            <button
              className="ev-icon"
              aria-label="Previous highlights"
              disabled={edges.start}
              onClick={() => step(-1)}
            >
              <IconChevronLeft size={18} />
            </button>
            <button
              className="ev-icon"
              aria-label="Next highlights"
              disabled={edges.end}
              onClick={() => step(1)}
            >
              <IconChevronRight size={18} />
            </button>
          </div>
        )}
      </Section>
      <div className="ev-grid" ref={rail} aria-label="Highlights" role="region">
        {featured.map((e) => (
          <Link key={e.uri} to={eventPath(e)} className="ev-card">
            <Poster event={e} />
            <time dateTime={e.startsAt}>
              {e.startsAt
                ? formatDate.format(new Date(e.startsAt))
                : "Date to be announced"}
            </time>
            <strong>{e.name}</strong>
            <span className="ev-muted">{venueOf(e)}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

const scrollContainer = "#app-container, .mobile-shell > main";
type Position = {
  top: number;
  left: number;
  limit: number;
  showFilters: boolean;
  from: number;
};
// Both routers assign each browser history entry a key. Store only UI
// position alongside React Query's cached pages, never a second event list.
function positionKey() {
  const state = window.history.state;
  return [
    "events-position",
    state?.__TSR_key ?? state?.key ?? state?.idx,
    window.location.search,
  ];
}

export default function EventDirectory({
  get,
  Link,
  canGoBack,
  signedIn,
  viewer,
  filters: f,
  change,
}: {
  get: ReadEvents;
  Link: ComponentType<DirectoryLinkProps>;
  canGoBack: boolean;
  signedIn: boolean;
  viewer?: Viewer | null;
  filters: Filters;
  change: (next: Filters, replace?: boolean) => void;
}) {
  const client = useQueryClient();
  const root = useRef<HTMLElement>(null);
  const [saved] = useState(() => client.getQueryData<Position>(positionKey()));
  const restore = useRef(saved);
  const [cityText, setCityText] = useState(f.city ?? "");
  const [draft, setDraft] = useState(f.q ?? "");
  const [showFilters, toggle] = useState(saved?.showFilters ?? false);
  const [limit, setLimit] = useState(saved?.limit ?? batch);
  const sentinel = useRef<HTMLDivElement>(null);
  const [now] = useState(() => {
    const date = new Date(saved?.from ?? Date.now());
    date.setSeconds(0, 0);
    return date;
  });
  const update = (next: Filters) =>
    change({ ...f, q: draft.trim() || undefined, ...next });
  const clear = () => {
    setDraft("");
    setCityText("");
    change({});
    setLimit(batch);
  };
  useEffect(() => {
    setDraft(f.q ?? "");
  }, [f.q]);
  useEffect(() => {
    if (draft.trim() === (f.q ?? "")) return;
    const timer = setTimeout(
      () => change({ ...f, q: draft.trim() || undefined }, true),
      300,
    );
    return () => clearTimeout(timer);
  }, [draft, f, change]);
  const { when = "", genre, kind, city = "", country = "", q = "" } = f;
  const mine = !!(f.mine && viewer);
  const showAll = signedIn && f.scope === "all";
  const personalized = signedIn && !showAll && !mine;
  const params = {
    personalized: personalized || undefined,
    ...dateRange(when, now),
    genre,
    kind,
    rsvpBy: mine ? viewer?.did : undefined,
  };
  const active = !!(when || genre || kind || country || city || q || mine);
  const query = useInfiniteQuery({
    queryKey: [
      "artistEvents",
      { directory: params },
      viewer?.did ?? (signedIn ? "pending" : null),
    ],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const data = (await get(
        "app.rocksky.event.getEvents",
        { ...params, limit: pageSize, offset: pageParam },
        { signal },
      )) as { events: ArtistEvent[] };
      return data.events;
    },
    getNextPageParam: (page, _pages, offset) =>
      page.length === pageSize ? offset + pageSize : undefined,
    staleTime: 120000,
    retry: 1,
  });
  const all = useMemo(
    () => [
      ...new Map(
        (query.data?.pages.flat() ?? [])
          .filter(
            (e) => !e.status?.endsWith("#cancelled") && (!when || e.startsAt),
          )
          .map((e) => [e.uri, e]),
      ).values(),
    ],
    [query.data, when],
  );
  const results = useMemo(
    () => all.filter((e) => matches(e, q, city, country)),
    [all, q, city, country],
  );
  const filterKey = JSON.stringify(f);
  const previousFilters = useRef(filterKey);
  useEffect(() => {
    if (filterKey !== previousFilters.current) {
      previousFilters.current = filterKey;
      restore.current = undefined;
      setLimit(batch);
    }
  }, [filterKey]);
  const { hasNextPage, fetchNextPage, isFetching, isError } = query;
  // getEvents filters dates, genres and kinds server-side. Continue through
  // subsequent pages for free text and city searches until a screen is full.
  useEffect(() => {
    if (
      hasNextPage &&
      !isFetching &&
      !isError &&
      results.length < limit &&
      draft.trim() === q
    )
      void fetchNextPage();
  }, [
    hasNextPage,
    isFetching,
    isError,
    results.length,
    limit,
    fetchNextPage,
    draft,
    q,
  ]);
  const featured = useMemo(() => {
    const seen = new Set<string>();
    return [...all]
      .sort((a, b) => (b.rsvpCounts?.going ?? 0) - (a.rsvpCounts?.going ?? 0))
      .filter((e) => {
        const key = e.imageUrl || e.name;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);
  }, [all]);
  const cities = useMemo(() => {
    const counts = new Map<
      string,
      { city: string; country: string; count: number }
    >();
    for (const e of all) {
      const p = placeOf(e);
      if (!p.locality) continue;
      const key = p.locality + "|" + p.country;
      counts.set(key, {
        city: p.locality,
        country: p.country ?? "",
        count: (counts.get(key)?.count ?? 0) + 1,
      });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count);
  }, [all]);

  useEffect(() => setCityText(city), [city]);
  const filtersOn = !!(genre || kind || city || mine || country || showAll);
  const isMore = results.length > limit || hasNextPage;
  useLayoutEffect(() => {
    const pos = restore.current;
    const container = root.current?.closest(scrollContainer);
    if (
      !pos ||
      !container ||
      query.isPending ||
      (hasNextPage && results.length < pos.limit)
    )
      return;
    container.scrollTop = pos.top;
    const rail = root.current?.querySelector(".ev-grid");
    if (rail) rail.scrollLeft = pos.left;
    restore.current = undefined;
  }, [query.isPending, hasNextPage, results.length]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || isFetching || isError || !isMore || draft.trim() !== q)
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          setLimit((current) => current + batch);
        }
      },
      {
        root: target.closest(scrollContainer),
        rootMargin: "0px 0px 360px",
      },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [limit, isFetching, isError, isMore, filterKey, draft, q]);

  return (
    <section
      ref={root}
      className="rs-events"
      aria-label="Events"
      onClickCapture={(e) => {
        if (
          !(e.target instanceof Element) ||
          !e.target.closest(".ev-card, .ev-row")
        )
          return;
        client.setQueryData<Position>(positionKey(), {
          top: e.currentTarget.closest(scrollContainer)?.scrollTop ?? 0,
          left: e.currentTarget.querySelector(".ev-grid")?.scrollLeft ?? 0,
          from: now.getTime(),
          limit,
          showFilters,
        });
      }}
    >
      <header className="ev-top">
        <div className="ev-title">
          <EventBackButton
            Link={Link}
            canGoBack={canGoBack}
            fallback={active ? "/events" : "/"}
          />
          <h1>{city ? "Events in " + city : "Events"}</h1>
        </div>
        {viewer && canCreate(viewer) && <Creator viewer={viewer} />}
      </header>
      <div className="ev-search">
        <IconSearch size={22} aria-hidden />
        <input
          type="search"
          value={draft}
          aria-label="Search events, artists, venues or cities"
          placeholder="Search events, artists, cities…"
          onChange={(e) => setDraft(e.target.value)}
        />
        {draft && (
          <button
            className="ev-icon"
            aria-label="Clear search"
            onClick={() => {
              setDraft("");
              update({ q: undefined });
            }}
          >
            <IconX size={18} />
          </button>
        )}
        <button
          className="ev-filter"
          aria-expanded={showFilters}
          aria-controls="ev-filters"
          onClick={() => toggle(!showFilters)}
        >
          <IconAdjustmentsHorizontal size={19} />
          Filters{filtersOn ? " •" : ""}
        </button>
      </div>
      <div className="ev-pills">
        {dates.map(([value, label]) => (
          <button
            key={label}
            aria-pressed={value === when}
            onClick={() => update({ when: value || undefined })}
          >
            {label}
          </button>
        ))}
        {active && (
          <button className="ev-clear" onClick={clear}>
            Reset
          </button>
        )}
      </div>
      {showFilters && (
        <div id="ev-filters" className="ev-filters">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update({
                city: cityText.trim() || undefined,
              });
            }}
          >
            <label htmlFor="city">City</label>
            <div>
              <input
                id="city"
                list="cities"
                placeholder="All cities"
                value={cityText}
                onChange={(e) => setCityText(e.target.value)}
                onBlur={() => {
                  if (cityText.trim() !== city)
                    update({
                      city: cityText.trim() || undefined,
                    });
                }}
              />
              <button className="ev-icon" aria-label="Apply city">
                <IconChevronRight size={18} />
              </button>
            </div>
            <datalist id="cities">
              {cities
                .filter((c) => !country || country === c.country)
                .map((c) => (
                  <option key={c.city + c.country} value={c.city}>
                    {c.country}
                  </option>
                ))}
            </datalist>
          </form>
          <label>
            Country
            <select
              aria-label="Country"
              value={country}
              onChange={(e) =>
                update({
                  country: e.target.value || undefined,
                  city: undefined,
                })
              }
            >
              <option value="">All countries</option>
              {[
                ...new Set([
                  "US",
                  "GB",
                  "FR",
                  "JP",
                  "CA",
                  "DE",
                  "ES",
                  "AU",
                  "NL",
                  "IE",
                  "IT",
                  "MX",
                  "SE",
                  "BR",
                  country,
                  ...cities.map((c) => c.country),
                ]),
              ]
                .filter((code) => /^[A-Z]{2}$/.test(code))
                .sort((a, b) =>
                  countries.of(a)!.localeCompare(countries.of(b)!),
                )
                .map((code) => (
                  <option value={code} key={code}>
                    {countries.of(code)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Event type
            <select
              aria-label="Event type"
              value={kind ?? ""}
              onChange={(e) => update({ kind: e.target.value || undefined })}
            >
              <option value="">All types</option>
              {kinds.map((k) => (
                <option value={k} key={k}>
                  {k.replace(/-/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Genre
            <select
              aria-label="Genre"
              value={genre ?? ""}
              onChange={(e) => update({ genre: e.target.value || undefined })}
            >
              <option value="">All genres</option>
              {[
                ...new Set([
                  ...genres,
                  ...all.map((e) => e.genre).filter((g): g is string => !!g),
                  ...(genre ? [genre] : []),
                ]),
              ]
                .sort()
                .map((g) => (
                  <option key={g}>{g}</option>
                ))}
            </select>
          </label>
          {signedIn && !mine && (
            <label className="ev-mine">
              <input
                type="checkbox"
                checked={showAll}
                onChange={() => update({ scope: showAll ? undefined : "all" })}
              />
              Show all events
            </label>
          )}
          {viewer && (
            <label className="ev-mine">
              <input
                type="checkbox"
                checked={mine}
                onChange={() => update({ mine: mine ? undefined : "yes" })}
              />
              My RSVPs
            </label>
          )}
        </div>
      )}
      {filtersOn && !showFilters && (
        <div className="ev-tags">
          {[
            city,
            country,
            genre,
            kind,
            mine ? "My RSVPs" : showAll ? "All events" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      {query.isPending ? (
        <div className="ev-skeleton" role="status" aria-label="Loading events">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <>
          {!active && featured.length > 0 && (
            <>
              <Highlights featured={featured} Link={Link} />
              {cities.length > 0 && (
                <>
                  <Section title="Explore cities" />
                  <div className="ev-cities">
                    {cities.slice(0, 6).map((c) => (
                      <button
                        key={c.city + c.country}
                        onClick={() =>
                          update({
                            city: c.city,
                            country: c.country || undefined,
                          })
                        }
                      >
                        <IconMapPin size={19} />
                        <span>
                          {c.city}
                          <small>
                            {/^[A-Z]{2}$/.test(c.country)
                              ? countries.of(c.country)
                              : c.country}
                          </small>
                        </span>
                        <IconArrowUpRight size={15} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          <Section title={active ? "Results" : "Upcoming events"}>
            {results.length > 0 && (
              <span className="ev-muted">Your local time</span>
            )}
          </Section>
          <div>
            {results.slice(0, limit).map((e) => {
              const d = e.startsAt ? new Date(e.startsAt) : null;
              return (
                <Link key={e.uri} className="ev-row" to={eventPath(e)}>
                  <time dateTime={e.startsAt}>
                    {d ? (
                      <>
                        {d.toLocaleDateString(undefined, { month: "short" })}
                        <b>{d.getDate()}</b>
                      </>
                    ) : (
                      "TBA"
                    )}
                  </time>
                  <Poster event={e} />
                  <span className="ev-info">
                    <strong>{e.name}</strong>
                    <span className="ev-muted">
                      {d &&
                        d.toLocaleString(undefined, {
                          weekday: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                      {d && "· "}
                      {venueOf(e)}
                    </span>
                  </span>
                  <IconChevronRight size={19} />
                </Link>
              );
            })}
          </div>
          {isError ? (
            <div role="alert" className="ev-notice">
              Couldn’t load events.{" "}
              <button
                onClick={() =>
                  query.isFetchNextPageError ? fetchNextPage() : query.refetch()
                }
              >
                Retry
              </button>
            </div>
          ) : isFetching ? (
            <p role="status" className="ev-notice">
              {query.isFetchingNextPage && results.length
                ? "Loading more events…"
                : "Searching events…"}
            </p>
          ) : !results.length ? (
            <div className="ev-notice">
              <IconCalendar />
              <p>No matching events.</p>
              {personalized && (
                <button onClick={() => update({ scope: "all" })}>
                  Show all events
                </button>
              )}
              {active && <button onClick={clear}>Clear filters</button>}
            </div>
          ) : (
            isMore && (
              <div className="ev-sentinel" ref={sentinel} aria-hidden="true" />
            )
          )}
        </>
      )}
    </section>
  );
}
