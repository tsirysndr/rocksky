import styled from "@emotion/styled";
import {
  BROADCAST_BITRATES,
  type BroadcastProfile,
  type BroadcastState,
  defaultBroadcastProfile,
  dj,
} from "@rocksky/dj-engine/engine";
import { midi } from "@rocksky/dj-engine/midi";
import { IconChevronDown, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { Mini, Popover, PopoverTitle } from "./styles";
import { useDjState, useMidiState } from "./useDj";

const MAX_CONNECTIONS = 16;

const Row = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
`;

const STATUS_COLOR: Record<BroadcastState["status"], string> = {
  unconnected: "var(--dj-muted)",
  connecting: "var(--color-warning)",
  connected: "var(--color-success)",
  failure: "var(--color-danger)",
  warning: "var(--color-danger)",
};

const Light = styled.button<{ status: BroadcastState["status"] }>`
  width: 72px;
  height: 20px;
  border: 0;
  border-radius: 2px;
  padding: 0;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  cursor: pointer;
  color: ${({ status }) =>
    status === "unconnected" ? "var(--dj-muted)" : "var(--color-background)"};
  background: ${({ status }) =>
    status === "unconnected" ? "var(--dj-button)" : STATUS_COLOR[status]};
  &:hover { filter: brightness(1.1); }
  &:disabled { opacity: 0.45; cursor: default; filter: none; }
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); outline-offset: 1px; }
`;

const Toggle = styled.button<{ active: boolean }>`
  width: 18px;
  height: 20px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  border-radius: 2px;
  background: transparent;
  color: ${({ active }) => (active ? "var(--color-primary)" : "var(--dj-muted)")};
  cursor: pointer;
  &:hover { background: var(--dj-button); color: var(--color-text); }
`;

const Panel = styled(Popover)`
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  width: 680px;
  max-width: calc(100vw - 32px);
  max-height: min(74vh, 620px);
  overflow-y: auto;
  margin-top: 6px;
  gap: 10px;
  input[type="text"],
  input[type="password"],
  input[type="number"],
  input[type="url"],
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    padding: 4px 6px;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--dj-panel);
    color: var(--color-text);
  }
  textarea { resize: vertical; min-height: 40px; }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: 6px 8px 8px;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  fieldset:disabled { opacity: 0.55; }
  legend { font-size: 11px; color: var(--dj-muted); padding: 0 4px; }
`;

// Connections and their actions on the left, the selected connection's
// settings on the right.
const Columns = styled.div`
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  @media (max-width: 720px) { grid-template-columns: 1fr; }
`;

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
`;

const Note = styled.p`
  margin: 0;
  font-size: 11px;
  color: var(--dj-muted);
`;

const Problem = styled(Note)`
  color: var(--color-danger);
`;

const Connections = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  overflow: hidden;
  li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    cursor: pointer;
  }
  li[aria-selected="true"] { background: color-mix(in srgb, var(--color-primary) 18%, transparent); }
  li:hover { background: var(--dj-button); }
`;

const Badge = styled.span<{ status: BroadcastState["status"] }>`
  font-size: 10px;
  color: ${({ status }) => STATUS_COLOR[status]};
`;

const Check = styled.label`
  display: flex !important;
  align-items: center;
  gap: 6px;
  margin: 0 !important;
  color: var(--color-text) !important;
  font-size: 12px !important;
  input { margin: 0; }
`;

const Two = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  min-width: 0;
`;

const Actions = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  > button { height: 22px; padding: 0 8px; }
`;

const STATUS_TEXT: Record<BroadcastState["status"], string> = {
  unconnected: "Disconnected",
  connecting: "Connecting…",
  connected: "Connected",
  failure: "Failed",
  warning: "Failed",
};

const nextName = (profiles: BroadcastProfile[]) => {
  let n = profiles.length + 1;
  let name = `Source connection ${n}`;
  while (profiles.some((p) => p.name === name)) {
    n += 1;
    name = `Source connection ${n}`;
  }
  return name;
};

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

function ProfileForm({
  profile,
  locked,
  onChange,
}: {
  profile: BroadcastProfile;
  locked: boolean;
  onChange: (patch: Partial<BroadcastProfile>) => void;
}) {
  const id = (f: string) => `dj-bc-${f}`;
  const text = (
    key: keyof BroadcastProfile,
    label: string,
    type: "text" | "password" | "url" = "text",
  ) => (
    <Field id={id(key)} label={label}>
      <input
        id={id(key)}
        type={type}
        value={String(profile[key])}
        onChange={(e) => onChange({ [key]: e.target.value })}
      />
    </Field>
  );
  const number = (
    key: keyof BroadcastProfile,
    label: string,
    min: number,
    max: number,
    step = 1,
  ) => (
    <Field id={id(key)} label={label}>
      <input
        id={id(key)}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number(profile[key])}
        onChange={(e) => onChange({ [key]: Number(e.target.value) })}
      />
    </Field>
  );
  const check = (key: keyof BroadcastProfile, label: string) => (
    <Check>
      <input
        type="checkbox"
        checked={Boolean(profile[key])}
        onChange={(e) => onChange({ [key]: e.target.checked })}
      />
      {label}
    </Check>
  );
  return (
    <>
      <fieldset disabled={locked}>
        <legend>Server connection</legend>
        <Two>
          <Field id={id("serverType")} label="Type">
            <select
              id={id("serverType")}
              value={profile.serverType}
              onChange={(e) =>
                onChange({
                  serverType: e.target.value as BroadcastProfile["serverType"],
                })
              }
            >
              <option value="icecast2">Icecast 2</option>
              <option value="shoutcast">Shoutcast 1</option>
              <option value="icecast1">Icecast 1</option>
            </select>
          </Field>
          {text("mount", "Mount")}
        </Two>
        <Two>
          {text("host", "Host")}
          {number("port", "Port", 1, 65535)}
        </Two>
        <Two>
          {text("login", "Login")}
          {text("password", "Password", "password")}
        </Two>
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Encoding</legend>
        <Two>
          <Field id={id("format")} label="Format">
            <select
              id={id("format")}
              value={profile.format}
              onChange={(e) =>
                onChange({
                  format: e.target.value as BroadcastProfile["format"],
                })
              }
            >
              <option value="mp3">MP3</option>
              <option value="ogg">Ogg Vorbis</option>
              <option value="opus">Opus</option>
            </select>
          </Field>
          <Field id={id("bitrate")} label="Bitrate">
            <select
              id={id("bitrate")}
              value={profile.bitrate}
              onChange={(e) => onChange({ bitrate: Number(e.target.value) })}
            >
              {BROADCAST_BITRATES.map((b) => (
                <option key={b} value={b}>
                  {b} kbps
                </option>
              ))}
            </select>
          </Field>
        </Two>
        <Field id={id("channels")} label="Channels">
          <select
            id={id("channels")}
            value={profile.channels}
            onChange={(e) =>
              onChange({
                channels: e.target.value as BroadcastProfile["channels"],
              })
            }
          >
            <option value="auto">Automatic</option>
            <option value="mono">Mono</option>
            <option value="stereo">Stereo</option>
          </select>
        </Field>
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Automatic reconnect</legend>
        {check("reconnect", "Enable automatic reconnect")}
        <Two>
          {number(
            "reconnectFirstDelay",
            "Wait until first attempt (s)",
            0,
            3600,
            0.5,
          )}
          {number("reconnectPeriod", "Reconnect period (s)", 0, 3600, 0.5)}
        </Two>
        {check("limitReconnects", "Limit number of reconnection attempts")}
        {number("maximumRetries", "Maximum retries", 1, 100)}
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Stream info</legend>
        {text("streamName", "Stream name")}
        {text("streamWebsite", "Website", "url")}
        <Field id={id("streamDescription")} label="Description">
          <textarea
            id={id("streamDescription")}
            value={profile.streamDescription}
            onChange={(e) => onChange({ streamDescription: e.target.value })}
          />
        </Field>
        {text("streamGenre", "Genre")}
        {check("streamPublic", "Public stream")}
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Metadata</legend>
        <Field id={id("metadataFormat")} label="Format">
          <input
            id={id("metadataFormat")}
            type="text"
            value={profile.metadataFormat}
            title="Available fields: $artist, $title, $album, $year, $genre, $bpm"
            onChange={(e) => onChange({ metadataFormat: e.target.value })}
          />
        </Field>
        {check("staticMetadata", "Use static artist and title")}
        {profile.staticMetadata && (
          <Two>
            {text("customArtist", "Static artist")}
            {text("customTitle", "Static title")}
          </Two>
        )}
        {profile.format !== "mp3" &&
          check("oggDynamicUpdate", "Dynamically update Ogg metadata")}
      </fieldset>
    </>
  );
}

function BroadcastSettings({
  broadcast,
  onClose,
}: {
  broadcast: BroadcastState | null;
  onClose: () => void;
}) {
  const profiles = broadcast?.profiles;
  const engineProfiles = useMemo(() => profiles ?? [], [profiles]);
  const [draft, setDraft] = useState<BroadcastProfile[]>(engineProfiles);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState(0);
  const [turnOn, setTurnOn] = useState(false);
  useEffect(() => {
    if (!dirty) setDraft(engineProfiles);
  }, [engineProfiles, dirty]);
  const edit = (next: BroadcastProfile[]) => {
    setDraft(next);
    setDirty(true);
  };
  const current = draft[Math.min(selected, draft.length - 1)] ?? null;
  const locked = Boolean(broadcast?.enabled);
  const apply = () => {
    dj.setBroadcastProfiles(draft);
    setDirty(false);
    if (turnOn) {
      dj.setBroadcasting(true);
      setTurnOn(false);
    }
  };
  const rename = () => {
    if (!current) return;
    const name = window.prompt("Connection name", current.name)?.trim();
    if (!name || name === current.name) return;
    if (draft.some((p) => p.name === name)) {
      window.alert(`A connection named "${name}" already exists.`);
      return;
    }
    edit(draft.map((p) => (p === current ? { ...p, name } : p)));
  };
  const remove = () => {
    if (!current) return;
    if (draft.length <= 1) {
      window.alert("At least one source connection is required.");
      return;
    }
    if (!window.confirm(`Delete "${current.name}"?`)) return;
    edit(draft.filter((p) => p !== current));
    setSelected(0);
  };
  const create = () => {
    if (draft.length >= MAX_CONNECTIONS) return;
    const base = current ?? defaultBroadcastProfile("");
    edit([...draft, { ...base, name: nextName(draft), enabled: false }]);
    setSelected(draft.length);
  };
  return (
    <Panel>
      <PopoverTitle>
        <span>Live broadcasting</span>
        <Mini
          type="button"
          onClick={onClose}
          title="Close"
          style={{ width: 22 }}
        >
          <IconX size={12} />
        </Mini>
      </PopoverTitle>
      {!broadcast && (
        <Note>
          Live broadcasting streams the mix from a playerd engine. Pick one
          under the gear icon, then come back here.
        </Note>
      )}
      {broadcast && (
        <Columns>
          <Column>
            <div>
              <label htmlFor="dj-bc-list">Source connections</label>
              <Connections id="dj-bc-list">
                {draft.map((p, i) => {
                  const report = broadcast.connections.find(
                    (c) => c.name === p.name,
                  );
                  const status = report?.status ?? "unconnected";
                  return (
                    <li
                      key={p.name}
                      aria-selected={i === selected}
                      onClick={() => setSelected(i)}
                      onKeyDown={(e) => e.key === "Enter" && setSelected(i)}
                    >
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        title="Start this connection when live broadcasting is on"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          edit(
                            draft.map((q) =>
                              q === p ? { ...q, enabled: e.target.checked } : q,
                            ),
                          )
                        }
                      />
                      <span>{p.name}</span>
                      <Badge status={status}>{STATUS_TEXT[status]}</Badge>
                    </li>
                  );
                })}
              </Connections>
              {broadcast.connections
                .filter((c) => c.error)
                .map((c) => (
                  <Problem key={c.name}>
                    {c.name}: {c.error}
                  </Problem>
                ))}
            </div>
            {broadcast.server && (
              <Note>
                Built-in server:{" "}
                <a
                  href={broadcast.server.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "var(--color-text)" }}
                >
                  {broadcast.server.url}
                </a>{" "}
                · {broadcast.server.listeners} listener
                {broadcast.server.listeners === 1 ? "" : "s"}
              </Note>
            )}
            <Actions>
              <Mini type="button" onClick={create}>
                New
              </Mini>
              <Mini type="button" onClick={rename} disabled={!current}>
                Rename
              </Mini>
              <Mini type="button" onClick={remove} disabled={!current}>
                Delete
              </Mini>
            </Actions>
            {locked && (
              <Note>
                Switch live broadcasting off to change a connection's settings.
              </Note>
            )}
            <Check>
              <input
                type="checkbox"
                checked={turnOn}
                onChange={(e) => setTurnOn(e.target.checked)}
              />
              Turn on live broadcasting when applying
            </Check>
            <Actions>
              <Mini
                type="button"
                active={dirty}
                onClick={apply}
                disabled={!dirty && !turnOn}
              >
                Apply
              </Mini>
              {dirty && (
                <Mini type="button" onClick={() => setDirty(false)}>
                  Revert
                </Mini>
              )}
            </Actions>
          </Column>
          <Column>
            {current ? (
              <ProfileForm
                profile={current}
                locked={locked}
                onChange={(patch) =>
                  edit(
                    draft.map((p) => (p === current ? { ...p, ...patch } : p)),
                  )
                }
              />
            ) : (
              <Note>Select a source connection to edit its settings here.</Note>
            )}
          </Column>
        </Columns>
      )}
    </Panel>
  );
}

/** The ON AIR light: off, connecting, on air or failed, as the engine reports. */
export function OnAir() {
  const { mixer, remote } = useDjState();
  const { learning } = useMidiState();
  const [open, setOpen] = useState(false);
  const broadcast = mixer.broadcast;
  const status = broadcast?.status ?? "unconnected";
  const toggle = () => {
    if (!broadcast) return;
    dj.setBroadcasting(!broadcast.enabled);
  };
  useEffect(
    () =>
      midi.register("mixer.broadcast", (_, pressed) => {
        const b = dj.state.mixer.broadcast;
        if (pressed && b) dj.setBroadcasting(!b.enabled);
      }),
    [],
  );
  const label =
    status === "connecting"
      ? "…"
      : status === "failure" || status === "warning"
        ? "ERROR"
        : "ON AIR";
  const listeners = broadcast?.server
    ? ` ${broadcast.server.listeners} listener${
        broadcast.server.listeners === 1 ? "" : "s"
      } on the built-in server.`
    : "";
  const title = broadcast
    ? `Live broadcasting: ${STATUS_TEXT[status].toLowerCase()}.${listeners} Click to turn it ${
        broadcast.enabled ? "off" : "on"
      }.`
    : remote
      ? "Live broadcasting is available once the playerd engine is connected."
      : "Live broadcasting needs a playerd engine (gear icon → Audio engine).";
  return (
    <Row>
      <Light
        type="button"
        status={status}
        disabled={!broadcast}
        data-midi="mixer.broadcast"
        data-midi-learning={learning === "mixer.broadcast"}
        onClick={toggle}
        title={title}
      >
        {label}
      </Light>
      <Toggle
        type="button"
        active={open}
        onClick={() => setOpen((o) => !o)}
        title="Live broadcasting settings"
      >
        <IconChevronDown size={12} />
      </Toggle>
      {open && (
        <BroadcastSettings
          broadcast={broadcast}
          onClose={() => setOpen(false)}
        />
      )}
    </Row>
  );
}
