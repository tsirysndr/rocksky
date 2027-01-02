import {
  IconArrowUpRight,
  IconCalendarPlus,
  IconMapPin,
  IconShare,
  IconTicket,
  IconTrash,
} from "@tabler/icons-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ComponentType } from "react";
import {
  calendarFile,
  canRemoveEvent,
  removalWarning,
  eventLink,
  eventLocation,
  placeOf,
  type ArtistEvent,
  type ReadEvents,
  type DirectoryLinkProps,
} from "./event";
import EventBackButton from "./EventBackButton";
import { Poster } from "./Poster";
import "./events.css";

type Props = {
  apiUrl: string;
  onRemoved: () => void;
  get: ReadEvents;
  canGoBack: boolean;
  Link: ComponentType<DirectoryLinkProps>;
  handle: string;
  rkey: string;
  Rsvp: ComponentType<{ event: ArtistEvent }>;
};
function EventTime({ event }: { event: ArtistEvent }) {
  if (!event.startsAt) return <b>Date to be announced</b>;
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : null;
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const day = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  return (
    <div className="ev-detail-line">
      <time dateTime={event.startsAt}>
        {start.toLocaleDateString(undefined, { month: "short" })}
        <b>{start.getDate()}</b>
      </time>
      <span>
        <strong>{day.format(start)}</strong>
        <small>
          {clock.format(start)}
          {end &&
            " – " +
              (day.format(start) === day.format(end)
                ? ""
                : day.format(end) + " ") +
              clock.format(end)}{" "}
          · Your local time
        </small>
      </span>
    </div>
  );
}
function saveCalendar(event: ArtistEvent) {
  const url = URL.createObjectURL(
    new Blob([calendarFile(event, window.location.href)], {
      type: "text/calendar;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "rocksky-event.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export default function EventDetail({
  get,
  apiUrl,
  onRemoved,
  handle,
  rkey,
  Rsvp,
  Link,
  canGoBack,
}: Props) {
  const uri = "at://" + handle + "/community.lexicon.calendar.event/" + rkey;
  const viewer = localStorage.getItem("token")
    ? localStorage.getItem("did")
    : null;
  const {
    data: event,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["event", uri, viewer],
    queryFn: async ({ signal }) =>
      (await get(
        "app.rocksky.event.getEvent",
        { uri },
        { signal },
      )) as ArtistEvent,
    retry: 1,
  });
  const client = useQueryClient();
  const confirmation = useRef<HTMLDialogElement>(null);
  const removal = useMutation({
    retry: false,
    mutationFn: async (target: ArtistEvent) => {
      const token = localStorage.getItem("token");
      if (!token || !canRemoveEvent(target, viewer))
        throw Error("Sign in as the event organizer.");
      const response = await fetch(
        apiUrl + "/xrpc/app.rocksky.event.deleteEvent",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ uri: target.uri }),
        },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.uri !== target.uri)
        throw Error(
          data?.message ||
            "Could not confirm event removal. Refresh before retrying.",
        );
    },
    onSuccess: (_, target) => {
      void client.invalidateQueries({ queryKey: ["artistEvents"] });
      void client.invalidateQueries({ queryKey: ["events-live"] });
      client.removeQueries({
        queryKey: ["event"],
        predicate: (q) =>
          (q.state.data as ArtistEvent | undefined)?.uri === target.uri,
      });
      onRemoved();
    },
  });
  const [share, setShare] = useState("Share");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShare("Link copied");
      setTimeout(() => setShare("Share"), 2000);
    } catch {
      window.prompt("Copy event link", window.location.href);
    }
  }
  const back = (
    <EventBackButton canGoBack={canGoBack} fallback="/events" Link={Link} />
  );
  if (isPending)
    return (
      <section className="rs-events">
        {back}
        <div className="ev-notice" role="status">
          Loading event…
        </div>
      </section>
    );
  if (isError || !event)
    return (
      <section className="rs-events">
        {back}
        <div role="alert" className="ev-notice">
          This event is unavailable.{" "}
          <button onClick={() => refetch()}>Retry</button>
        </div>
      </section>
    );
  const p = placeOf(event);
  const location = eventLocation(event);
  const virtual = event.mode?.endsWith("#virtual");
  const stream = event.locations.find(
    (location) => location.uri && /^https?:\/\//i.test(location.uri),
  )?.uri;
  const ticket = eventLink(event);
  const live =
    event.startsAt &&
    event.endsAt &&
    Date.parse(event.startsAt) <= now &&
    now < Date.parse(event.endsAt);
  const cancelled = event.status?.endsWith("#cancelled");
  const ended = event.endsAt && Date.parse(event.endsAt) < now;
  const status = cancelled
    ? "Cancelled"
    : event.status?.endsWith("#postponed")
      ? "Postponed"
      : ended
        ? "Ended"
        : live
          ? "Live now"
          : event.status?.endsWith("#rescheduled")
            ? "Rescheduled"
            : null;
  const host = event.organizerHandle || event.organizerDid;
  return (
    <section className="rs-events ev-details">
      <header className="ev-top">
        {back}
        <div className="ev-arrows">
          {canRemoveEvent(event, viewer) && (
            <button
              className="ev-action ev-remove"
              disabled={removal.isPending}
              aria-haspopup="dialog"
              onClick={() => confirmation.current?.showModal()}
            >
              <IconTrash size={17} />
              {removal.isPending ? "Removing…" : "Remove event"}
            </button>
          )}
          <button className="ev-action" onClick={copy}>
            <IconShare size={17} />
            {share}
          </button>
        </div>
      </header>
      {canRemoveEvent(event, viewer) && (
        <dialog
          className="ev-create ev-confirm-remove"
          ref={confirmation}
          aria-labelledby="ev-confirm-title"
          aria-describedby="ev-confirm-description"
        >
          <header>
            <h2 id="ev-confirm-title">Remove event?</h2>
          </header>
          <div className="ev-review" id="ev-confirm-description">
            {removalWarning(event)}
          </div>
          <footer className="ev-actions">
            <button
              className="ev-action"
              onClick={() => confirmation.current?.close()}
            >
              Cancel
            </button>
            <button
              className="ev-primary"
              disabled={removal.isPending}
              onClick={() => {
                confirmation.current?.close();
                removal.mutate(event);
              }}
            >
              Remove event
            </button>
          </footer>
        </dialog>
      )}
      {removal.isError && (
        <p className="ev-remove" role="alert">
          {removal.error.message}
        </p>
      )}
      <div className="ev-detail-head">
        <Poster event={event} full />
        <div>
          <div className="ev-kicker">
            {[status, event.kind?.replace(/-/g, " "), event.genre]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <h1>{event.name}</h1>
          <EventTime event={event} />
          {virtual ? (
            <div className="ev-detail-line">
              <IconMapPin />
              <b>Online</b>
            </div>
          ) : (
            <div className="ev-detail-line">
              <IconMapPin size={25} />
              <span>
                <strong>{p.name || "Venue to be announced"}</strong>
                {location?.address && (
                  <a target="_blank" rel="noreferrer" href={location.google}>
                    {location.address} ↗
                  </a>
                )}
              </span>
            </div>
          )}
          <div className="ev-actions">
            {ticket && !cancelled && (
              <a
                href={ticket}
                target="_blank"
                rel="noreferrer"
                className="ev-primary"
              >
                <IconTicket size={18} />
                {event.ticketsUrl && !ended ? "Get tickets" : "Event website"}
                <IconArrowUpRight size={15} />
              </a>
            )}
            {stream && stream !== ticket && !cancelled && (
              <a
                className={ticket ? "ev-action" : "ev-primary"}
                href={stream}
                target="_blank"
                rel="noreferrer"
              >
                Open stream <IconArrowUpRight size={15} />
              </a>
            )}
            {event.startsAt && !cancelled && (
              <button className="ev-action" onClick={() => saveCalendar(event)}>
                <IconCalendarPlus size={18} />
                Add to calendar
              </button>
            )}
          </div>
        </div>
      </div>
      {!cancelled && !ended && (
        <div className="ev-respond">
          <div>
            <strong>Are you going?</strong>
            <small>
              {event.rsvpCounts?.going ?? 0} going ·{" "}
              {event.rsvpCounts?.interested ?? 0} interested
            </small>
          </div>
          <Rsvp event={event} />
        </div>
      )}
      {event.description && (
        <>
          <h2>About</h2>
          <p>{event.description}</p>
        </>
      )}
      {!!event.artists?.length && (
        <>
          <h2>Lineup</h2>
          <div className="ev-people">
            {event.artists.map((a, i) => {
              const parts = a.uri?.match(
                /^at:\/\/([^/]+)\/app\.rocksky\.artist\/([^/]+)$/,
              );
              const content = (
                <>
                  {a.picture && (
                    <img
                      alt=""
                      src={a.picture}
                      onError={(e) => (e.currentTarget.hidden = true)}
                    />
                  )}
                  <span>
                    {a.name}
                    <small>{a.role}</small>
                  </span>
                </>
              );
              return parts ? (
                <Link
                  key={i}
                  to={
                    "/" +
                    encodeURIComponent(parts[1]) +
                    "/artist/" +
                    encodeURIComponent(parts[2])
                  }
                >
                  {content}
                </Link>
              ) : (
                <div key={i}>{content}</div>
              );
            })}
          </div>
        </>
      )}
      {host && (
        <>
          <h2>Hosted by</h2>
          <div className="ev-people">
            <Link to={"/profile/" + encodeURIComponent(host)}>
              {event.organizerAvatarUrl && (
                <img src={event.organizerAvatarUrl} alt="" />
              )}
              <span>
                {event.organizerName || host}
                <small>@{host}</small>
              </span>
            </Link>
          </div>
        </>
      )}
      {location && (
        <section className="ev-location" aria-label="Location">
          <h2>Location</h2>
          {location.embed && (
            <iframe
              title={`Map of ${location.label}`}
              loading="lazy"
              src={location.embed}
              referrerPolicy="no-referrer"
            />
          )}
          <strong>{p.name || location.label}</strong>
          {p.name && location.address && (
            <div className="ev-muted">{location.address}</div>
          )}
          <div className="ev-map-links">
            <a href={location.google} target="_blank" rel="noreferrer">
              Google Maps <IconArrowUpRight size={15} />
            </a>
            <a href={location.osm} target="_blank" rel="noreferrer">
              OpenStreetMap <IconArrowUpRight size={15} />
            </a>
          </div>
        </section>
      )}
      {p.locality && (
        <Link
          className="ev-back"
          to={
            "/events?" +
            new URLSearchParams({ city: p.locality, country: p.country ?? "" })
          }
        >
          More events in {p.locality}
          <IconArrowUpRight size={16} />
        </Link>
      )}
    </section>
  );
}
