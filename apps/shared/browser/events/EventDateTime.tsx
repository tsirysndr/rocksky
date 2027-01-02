import { IconCalendar } from "@tabler/icons-react";
import dayjs from "dayjs";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { type Control, useController } from "react-hook-form";
import { CalendarPanel, CalendarTrigger } from "../Calendar";
import type { EventFormValues } from "./eventForm";

const digits = (length: number) =>
  Array.from({ length }, (_, i) => String(i).padStart(2, "0"));
const hours = digits(24);
const minutes = digits(60);

export default function EventDateTime({
  name,
  label,
  control,
  initial,
  alignRight,
}: {
  name: "startsAt" | "endsAt" | `artists.${number}.startsAt`;
  label: string;
  control: Control<EventFormValues>;
  initial?: string;
  alignRight?: boolean;
}) {
  const { field, fieldState } = useController({ name, control });
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(dayjs);
  const [cursor, setCursor] = useState(dayjs);
  function show() {
    const value = field.value
      ? dayjs(field.value)
      : initial
        ? dayjs(initial).add(name === "endsAt" ? 1 : 0, "hour")
        : dayjs().startOf("hour").add(1, "hour");
    setDraft(value);
    setCursor(value.startOf("month"));
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function commit(value: string) {
    field.onChange(value);
    field.onBlur();
    close();
  }
  useLayoutEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      ref={root}
      className="ev-date"
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <CalendarTrigger
        id={id}
        name={name}
        type="button"
        open={open}
        ref={(el) => {
          trigger.current = el;
          field.ref(el);
        }}
        onClick={() => (open ? close() : show())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id + "-panel" : undefined}
        aria-invalid={!!fieldState.error}
      >
        <IconCalendar size={15} />
        {field.value
          ? dayjs(field.value).format("YYYY-MM-DD HH:mm")
          : "Select date and time"}
      </CalendarTrigger>
      {fieldState.error && (
        <small role="alert">{fieldState.error.message}</small>
      )}
      {open && (
        <div
          id={id + "-panel"}
          ref={panel}
          role="dialog"
          aria-label={label + " date and time"}
          className={"ev-calendar" + (alignRight ? " ev-calendar-right" : "")}
        >
          <CalendarPanel
            cursor={cursor}
            onNavigate={(delta) => setCursor((c) => c.add(delta, "month"))}
            from={draft}
            to={null}
            onPick={(day) =>
              setDraft(day.hour(draft.hour()).minute(draft.minute()))
            }
          >
            <div className="ev-clock">
              <select
                aria-label="Hour"
                value={draft.format("HH")}
                onChange={(e) => setDraft(draft.hour(Number(e.target.value)))}
              >
                {hours.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
              <span>:</span>
              <select
                aria-label="Minute"
                value={draft.format("mm")}
                onChange={(e) => setDraft(draft.minute(Number(e.target.value)))}
              >
                {minutes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              {field.value && (
                <button
                  type="button"
                  className="ev-date-clear"
                  onClick={() => commit("")}
                >
                  Clear
                </button>
              )}
              <button
                className="ev-primary"
                type="button"
                onClick={() => commit(draft.format("YYYY-MM-DDTHH:mm"))}
              >
                Done
              </button>
            </div>
          </CalendarPanel>
        </div>
      )}
    </div>
  );
}
