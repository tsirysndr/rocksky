import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ComponentType, type ReactNode } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import EventDateTime from "./EventDateTime";
import ArtistInput from "./ArtistInput";
import { type DirectoryLinkProps, type ReadEvents, type Viewer } from "./event";
import {
  billing,
  eventKinds,
  eventSchema,
  eventStatuses,
  preparePoster,
  publishEvent,
  type EventFormValues,
} from "./eventForm";

function Field({
  label,
  error,
  children,
  wide = false,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "ev-wide" : undefined}>
      <span>{label}</span>
      {children}
      {error && <small role="alert">{error}</small>}
    </label>
  );
}
const title = (value: string) =>
  value[0].toUpperCase() + value.slice(1).replace(/-/g, " ");
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const displayDate = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function Creator({
  viewer,
  apiUrl,
  get,
  Link,
}: {
  viewer: Viewer;
  apiUrl: string;
  get: ReadEvents;
  Link: ComponentType<DirectoryLinkProps>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const [review, setReview] = useState<EventFormValues | null>(null);
  const [created, setCreated] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const {
    register,
    unregister,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      kind: "concert",
      mode: "inperson",
      status: "scheduled",
      artists: [{ name: "", role: "headliner" }],
    },
  });
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: "artists",
  });
  const startsAt = watch("startsAt");
  const mode = watch("mode");
  const poster = watch("poster");
  const imageUrl = watch("imageUrl");
  const src = poster
    ? "data:image/jpeg;base64," + poster
    : /^https?:\/\//i.test(imageUrl ?? "")
      ? imageUrl
      : undefined;
  const locked = busy || isSubmitting;
  function top() {
    dialog.current?.scrollTo(0, 0);
  }
  function edit() {
    setReview(null);
    setFailure("");
    top();
  }
  function close() {
    if (!locked) dialog.current?.close();
  }
  async function choosePoster(image: File) {
    setBusy(true);
    setFailure("");
    try {
      const data = await preparePoster(image);
      setValue("poster", data);
      setValue("imageUrl", "");
      clearErrors("imageUrl");
    } catch (e) {
      if (file.current) file.current.value = "";
      setFailure(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Could not read this image.",
      );
    } finally {
      setBusy(false);
    }
  }
  const reviewForm = handleSubmit((values) => {
    if (locked) return;
    setReview(values);
    setFailure("");
    top();
  });
  const publishing = useRef(false);
  async function publish() {
    if (!review || publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setFailure("");
    try {
      const uri = await publishEvent(apiUrl, viewer, review);
      const key = uri.split("/").pop()!;
      setCreated(
        "/p/" +
          encodeURIComponent(viewer.handle) +
          "/e/" +
          encodeURIComponent(key),
      );
      setReview(null);
      reset();
      void client.invalidateQueries({ queryKey: ["artistEvents"] });
      top();
    } catch (e) {
      setFailure(
        e instanceof TypeError
          ? "Connection lost. Check your events before retrying."
          : e instanceof Error
            ? e.message
            : "Unable to publish.",
      );
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  }
  function input(
    name: Exclude<keyof EventFormValues, "artists">,
    label: string,
    type = "text",
    placeholder = "",
    wide = false,
  ) {
    return (
      <Field label={label} error={errors[name]?.message} wide={wide}>
        <input
          type={type}
          placeholder={placeholder}
          aria-invalid={!!errors[name]}
          {...register(name)}
        />
      </Field>
    );
  }
  return (
    <>
      <button
        type="button"
        className="ev-primary"
        onClick={() => {
          setCreated("");
          dialog.current?.showModal();
          top();
        }}
      >
        <IconPlus size={17} />
        Create event
      </button>
      <dialog
        className="ev-create"
        aria-labelledby="ev-form-title"
        ref={dialog}
        onCancel={(e) => {
          if (locked) e.preventDefault();
        }}
      >
        <header className="ev-top">
          <div>
            <h2 id="ev-form-title">
              {created
                ? "Event published"
                : review
                  ? "Review event"
                  : "Create event"}
            </h2>
            <span className="ev-muted">@{viewer.handle}</span>
          </div>
          <button
            type="button"
            className="ev-icon"
            aria-label="Close"
            disabled={locked}
            onClick={close}
          >
            <IconX />
          </button>
        </header>
        {created ? (
          <div className="ev-published" role="status">
            <IconCheck size={32} />
            <h3>Your event is public.</h3>
            <p>It may take a moment to appear on Rocksky.</p>
            <Link className="ev-primary" to={created}>
              View event
            </Link>
          </div>
        ) : (
          <>
            <form
              noValidate
              onSubmit={reviewForm}
              id="ev-form"
              hidden={!!review}
            >
              <fieldset disabled={locked}>
                <legend>Event details</legend>
                <div className="ev-fields">
                  {input(
                    "name",
                    "Event name *",
                    "text",
                    "Artist or festival name",
                    true,
                  )}
                  <Field label="Event type">
                    <select {...register("kind")}>
                      {eventKinds.map((k) => (
                        <option key={k} value={k}>
                          {title(k)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {input("genre", "Genre", "text", "e.g. Alternative")}
                  <Field
                    label="Description"
                    wide
                    error={errors.description?.message}
                  >
                    <textarea
                      rows={4}
                      placeholder="What can people expect?"
                      {...register("description")}
                    />
                  </Field>
                </div>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Date and time</legend>
                <p className="ev-muted">Times are in {timeZone}.</p>
                <div className="ev-fields">
                  <EventDateTime
                    name="startsAt"
                    control={control}
                    label="Starts *"
                  />
                  <EventDateTime
                    name="endsAt"
                    control={control}
                    label="Ends"
                    initial={startsAt}
                    alignRight
                  />
                  <Field label="Status">
                    <select {...register("status")}>
                      {eventStatuses.map((s) => (
                        <option key={s} value={s}>
                          {title(s)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Attendance">
                    <select
                      {...register("mode")}
                      onChange={(e) => {
                        const next = e.target.value as EventFormValues["mode"];
                        setValue("mode", next);
                        if (next === "inperson") unregister("streamUrl");
                        if (next === "virtual")
                          unregister([
                            "venue",
                            "locality",
                            "street",
                            "country",
                            "region",
                            "postalCode",
                            "latitude",
                            "longitude",
                          ]);
                      }}
                    >
                      <option value="inperson">In person</option>
                      <option value="virtual">Online</option>
                      <option value="hybrid">Hybrid</option>
                    </select>
                  </Field>
                </div>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Location</legend>
                <div className="ev-fields">
                  {mode !== "virtual" && (
                    <>
                      {input("venue", "Venue *", "text", "Venue name", true)}
                      {input("street", "Street address", "text", "", true)}
                      {input("locality", "City *")}
                      {input("region", "State or region")}
                      {input(
                        "country",
                        "Country code *",
                        "text",
                        "US, GB, FR…",
                      )}
                      {input("postalCode", "Postal code")}
                      {input("latitude", "Latitude", "text", "Optional")}
                      {input("longitude", "Longitude", "text", "Optional")}
                    </>
                  )}
                  {mode !== "inperson" &&
                    input("streamUrl", "Stream URL *", "url", "https://", true)}
                </div>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Lineup</legend>
                {fields.map((field, i) => (
                  <div className="ev-billing" key={field.id}>
                    <div className="ev-top">
                      <strong>Artist {i + 1}</strong>
                      <div className="ev-order">
                        {fields.length > 1 && (
                          <>
                            <button
                              type="button"
                              aria-label={`Move artist ${i + 1} up`}
                              className="ev-icon"
                              disabled={!i}
                              onClick={() => move(i, i - 1)}
                            >
                              <IconArrowUp size={17} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move artist ${i + 1} down`}
                              className="ev-icon"
                              disabled={i === fields.length - 1}
                              onClick={() => move(i, i + 1)}
                            >
                              <IconArrowDown size={17} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove artist ${i + 1}`}
                              className="ev-icon"
                              onClick={() => remove(i)}
                            >
                              <IconTrash size={17} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="ev-fields">
                      <ArtistInput index={i} control={control} get={get} />
                      <Field label="Role">
                        <select {...register(`artists.${i}.role`)}>
                          {billing.map((r) => (
                            <option key={r} value={r}>
                              {r === "dj" ? "DJ" : title(r)}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field
                        label="Stage"
                        error={errors.artists?.[i]?.stage?.message}
                      >
                        <input {...register(`artists.${i}.stage`)} />
                      </Field>
                      <EventDateTime
                        name={`artists.${i}.startsAt`}
                        control={control}
                        label="Set time"
                        initial={startsAt}
                        alignRight
                      />
                    </div>
                  </div>
                ))}
                <button
                  className="ev-action"
                  type="button"
                  disabled={fields.length >= 50}
                  onClick={() => append({ name: "", role: "support" })}
                >
                  <IconPlus size={17} />
                  Add artist
                </button>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Poster</legend>
                <div className="ev-fields">
                  <Field label="Upload a poster" wide>
                    <input
                      type="file"
                      ref={file}
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void choosePoster(f);
                      }}
                    />
                  </Field>
                  {!poster &&
                    input(
                      "imageUrl",
                      "Or use an image URL",
                      "url",
                      "https://",
                      true,
                    )}
                  {src && (
                    <div className="ev-wide ev-preview">
                      <img
                        src={src}
                        alt="Poster preview"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        className="ev-action"
                        type="button"
                        onClick={() => {
                          setValue("poster", "");
                          unregister("posterAlt");
                          setValue("imageUrl", "");
                          if (file.current) file.current.value = "";
                        }}
                      >
                        Remove poster
                      </button>
                    </div>
                  )}
                  {poster &&
                    input(
                      "posterAlt",
                      "Image description",
                      "text",
                      "Describe the poster",
                      true,
                    )}
                </div>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Tickets and links</legend>
                <div className="ev-fields">
                  {input("ticketsUrl", "Ticket URL", "url", "https://", true)}
                  {input("website", "Event website", "url", "https://", true)}
                  {input(
                    "ticketmaster",
                    "Ticketmaster ID",
                    "text",
                    "Optional",
                    true,
                  )}
                </div>
              </fieldset>
            </form>
            {review && (
              <div className="ev-review">
                {src && (
                  <img
                    src={src}
                    alt={review.posterAlt || review.name}
                    referrerPolicy="no-referrer"
                  />
                )}
                <h3>{review.name}</h3>
                <p>
                  {[title(review.kind), review.genre, title(review.status)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <strong>
                  {displayDate(review.startsAt)}
                  {review.endsAt && " – " + displayDate(review.endsAt)}
                </strong>
                <p className="ev-muted">{timeZone}</p>
                {review.mode !== "virtual" && (
                  <p>
                    {[
                      review.venue,
                      review.street,
                      review.locality,
                      review.region,
                      review.postalCode,
                      review.country,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
                {review.mode !== "virtual" && review.latitude && (
                  <p>
                    {review.latitude}, {review.longitude}
                  </p>
                )}
                {review.mode !== "inperson" && (
                  <p>Online · {review.streamUrl}</p>
                )}
                <p>{review.description}</p>
                <h3>Lineup</h3>
                {review.artists.map((a, i) => (
                  <p key={i}>
                    {[
                      a.name,
                      title(a.role),
                      a.stage,
                      a.startsAt && displayDate(a.startsAt),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ))}
                <p>{review.ticketsUrl}</p>
                <p>{review.website}</p>
                {review.ticketmaster && (
                  <p>Ticketmaster ID · {review.ticketmaster}</p>
                )}
                <p className="ev-muted">
                  This event will be public on @{viewer.handle}’s AT Protocol
                  repository.
                </p>
              </div>
            )}
            <footer>
              {failure && <div role="alert">{failure}</div>}
              <div className="ev-top">
                <button
                  type="button"
                  className="ev-action"
                  disabled={locked}
                  onClick={review ? edit : close}
                >
                  {review ? "Edit" : "Cancel"}
                </button>
                {review ? (
                  <button
                    className="ev-primary"
                    key="publish"
                    disabled={locked}
                    onClick={publish}
                    type="button"
                  >
                    {busy ? "Publishing…" : "Publish event"}
                  </button>
                ) : (
                  <button
                    key="review"
                    className="ev-primary"
                    form="ev-form"
                    type="submit"
                    disabled={locked}
                  >
                    {busy ? "Preparing…" : "Review event"}
                  </button>
                )}
              </div>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
