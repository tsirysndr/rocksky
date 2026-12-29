import styled from "@emotion/styled";
import { beatPhase } from "@rocksky/dj-engine/analysis";
import { type DeckId, dj } from "@rocksky/dj-engine/engine";
import { midi } from "@rocksky/dj-engine/midi";
import {
  discoverLoopback,
  djHosts,
  probeDjHosts,
} from "@rocksky/dj-engine/signal";
import { IconSettings, IconX } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { devicesAtom } from "../../atoms/devices";
import { type DjEngineChoice, djEngineAtom } from "../../atoms/djConsole";
import { reconnectDjEngine } from "../../lib/dj/engineLink";
import Knob from "../Knob/Knob";
import { OnAir } from "./OnAir";
import {
  Bar,
  Bars,
  Button,
  DECK_COLOR,
  Mini,
  Popover,
  PopoverTitle,
  Scope,
} from "./styles";
import { useAnimationFrame, useDjState, useMidiState } from "./useDj";

const MasterBox = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding-top: 2px;
`;

const MasterVu = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
`;

const Gear = styled.button<{ active?: boolean }>`
  width: 20px;
  height: 20px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  border-radius: 4px;
  background: transparent;
  color: ${({ active }) => (active ? "var(--color-primary)" : "var(--dj-muted)")};
  cursor: pointer;
  flex: none;
  &:hover { background: var(--dj-button); color: var(--color-text); }
`;

const SyncRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
`;

const Sync = styled(Button)`
  width: 46px;
  height: 22px;
  font-size: 12px;
`;

const BpmButton = styled.button`
  width: 90px;
  height: 36px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
  gap: 3px;
  font-variant-numeric: tabular-nums;
  &:hover { background: var(--dj-button); }
  span { font-family: var(--font-mono); }
  small {
    font-size: 8px;
    letter-spacing: 0.5px;
    color: var(--color-primary);
  }
`;

const GearAnchor = styled.div`
  position: relative;
  flex: none;
  display: grid;
`;

const SettingsPanel = styled(Popover)`
  top: 100%;
  left: 0;
  width: 250px;
  margin-top: 6px;
`;

const BindingList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 120px;
  overflow-y: auto;
  font-size: 11px;
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    padding: 2px 0;
    color: var(--dj-muted);
  }
  li b { color: var(--color-text); font-weight: 500; }
  li button {
    border: 0;
    background: transparent;
    color: var(--dj-muted);
    cursor: pointer;
    padding: 0;
    display: grid;
    place-items: center;
  }
  li button:hover { color: var(--color-danger); }
`;

const Note = styled.p`
  margin: 0;
  font-size: 11px;
  color: var(--dj-muted);
`;

const encodeChoice = (c: DjEngineChoice) =>
  c.kind === "device" ? `device:${c.deviceId}` : c.kind;

function EngineSettings() {
  const { remote } = useDjState();
  const devices = useAtomValue(devicesAtom);
  const [choice, setChoice] = useAtom(djEngineAtom);
  const [loopback, setLoopback] = useState<string | null>(null);
  const browsers = useSyncExternalStore(djHosts.subscribe, djHosts.getSnapshot);
  useEffect(() => {
    let live = true;
    probeDjHosts();
    void discoverLoopback().then((found) => {
      if (live) setLoopback(found ? found.name : null);
    });
    return () => {
      live = false;
    };
  }, []);
  const players = Object.values(devices);
  const onChange = (value: string) => {
    if (value === "local") setChoice({ kind: "local" });
    else if (value === "loopback") setChoice({ kind: "loopback" });
    else {
      const id = value.slice("device:".length);
      const d = devices[id];
      const b = browsers.find((h) => h.deviceId === id);
      if (d) setChoice({ kind: "device", deviceId: id, name: d.name });
      else if (b) setChoice({ kind: "device", deviceId: id, name: b.name });
    }
  };
  const status = remote
    ? remote.phase === "connected"
      ? `Connected to ${remote.name}${
          remote.rttMs !== null ? ` · ${Math.round(remote.rttMs)} ms` : ""
        }`
      : remote.phase === "connecting"
        ? `Connecting to ${remote.name}…`
        : remote.phase === "reconnecting"
          ? `Reconnecting to ${remote.name}…${
              remote.error ? ` ${remote.error}` : ""
            }`
          : remote.error || "Not connected."
    : "The mix plays in this browser.";
  return (
    <div>
      <label htmlFor="dj-engine">Audio engine</label>
      <select
        id="dj-engine"
        value={encodeChoice(choice)}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="local">This browser</option>
        {(loopback || choice.kind === "loopback") && (
          <option value="loopback">
            {loopback
              ? `${loopback} (this computer)`
              : "playerd (this computer)"}
          </option>
        )}
        {players.map((d) => (
          <option key={d.deviceId} value={`device:${d.deviceId}`}>
            {d.name}
          </option>
        ))}
        {browsers
          .filter((h) => h.ready && !devices[h.deviceId])
          .map((h) => (
            <option key={h.deviceId} value={`device:${h.deviceId}`}>
              {h.name} (browser)
            </option>
          ))}
        {choice.kind === "device" &&
          !devices[choice.deviceId] &&
          !browsers.some((h) => h.deviceId === choice.deviceId) && (
            <option value={`device:${choice.deviceId}`}>
              {choice.name} (offline)
            </option>
          )}
      </select>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Note style={{ flex: 1 }}>{status}</Note>
        {choice.kind !== "local" && remote?.phase !== "connected" && (
          <Mini
            type="button"
            onClick={() => reconnectDjEngine(choice)}
            style={{ height: 22, padding: "0 8px" }}
          >
            Retry
          </Mini>
        )}
      </div>
    </div>
  );
}

function Settings({ onClose }: { onClose: () => void }) {
  const { mixer } = useDjState();
  const midiState = useMidiState();
  return (
    <SettingsPanel>
      <PopoverTitle>
        <span>Settings</span>
        <Mini
          type="button"
          onClick={onClose}
          title="Close"
          style={{ width: 22 }}
        >
          <IconX size={12} />
        </Mini>
      </PopoverTitle>
      <EngineSettings />
      <div>
        <label htmlFor="dj-headphones">Headphones output (cue)</label>
        <select
          id="dj-headphones"
          value={mixer.headphoneDevice ?? ""}
          onFocus={() => void dj.refreshHeadphoneDevices()}
          onChange={(e) => void dj.setHeadphoneDevice(e.target.value || null)}
        >
          <option value="">None</option>
          {mixer.headphoneDevices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        {mixer.headphoneDevices.length === 0 && (
          <Note>
            Pick a second output here to pre-listen with the headphone buttons.
          </Note>
        )}
      </div>
      <div>
        <label htmlFor="dj-midi">MIDI controller</label>
        {!midiState.supported && <Note>This browser has no Web MIDI.</Note>}
        {midiState.supported && !midiState.ready && (
          <Mini
            type="button"
            id="dj-midi"
            onClick={() => void midi.enable()}
            style={{ height: 24, padding: "0 8px" }}
          >
            Connect MIDI
          </Mini>
        )}
        {midiState.ready && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Note>
              {midiState.inputs.length
                ? midiState.inputs.join(", ")
                : "No MIDI input found."}
            </Note>
            <div style={{ display: "flex", gap: 6 }}>
              <Mini
                type="button"
                active={midiState.picking || midiState.learning !== null}
                onClick={() =>
                  midiState.picking || midiState.learning
                    ? midi.learn(null)
                    : midi.pick(true)
                }
                style={{ height: 24, padding: "0 8px" }}
              >
                {midiState.picking
                  ? "Click a control…"
                  : midiState.learning
                    ? `Move a control for ${midiState.learning}`
                    : "Learn"}
              </Mini>
              {Object.keys(midiState.bindings).length > 0 && (
                <Mini
                  type="button"
                  onClick={() => midi.clear()}
                  style={{ height: 24, padding: "0 8px" }}
                >
                  Clear all
                </Mini>
              )}
            </div>
            <BindingList>
              {Object.entries(midiState.bindings).map(([id, b]) => (
                <li key={id}>
                  <span>
                    <b>{id}</b> ← {b.kind} {b.number} ch {b.channel + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => midi.unbind(id)}
                    title={`Unbind ${id}`}
                  >
                    <IconX size={11} />
                  </button>
                </li>
              ))}
            </BindingList>
          </div>
        )}
      </div>
    </SettingsPanel>
  );
}

export function MasterPanel() {
  const { decks, mixer } = useDjState();
  const { learning } = useMidiState();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const masterL = useRef<HTMLElement>(null);
  const masterR = useRef<HTMLElement>(null);
  const beatA = useRef<HTMLElement>(null);
  const beatB = useRef<HTMLElement>(null);

  useEffect(() => {
    const offs = [
      midi.register("mixer.master", (v) => dj.setMaster(v)),
      midi.register(
        "a.sync",
        (_, pressed) => pressed && dj.deck("a").sync(!dj.state.decks.a.sync),
      ),
      midi.register(
        "b.sync",
        (_, pressed) => pressed && dj.deck("b").sync(!dj.state.decks.b.sync),
      ),
      midi.register(
        "mixer.bpmUp",
        (_, pressed) => pressed && dj.nudgeMasterBpm(0.1),
      ),
      midi.register(
        "mixer.bpmDown",
        (_, pressed) => pressed && dj.nudgeMasterBpm(-0.1),
      ),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, []);

  useAnimationFrame(
    useCallback(() => {
      if (!dj.state.ready) return;
      const level = Math.min(100, dj.masterLevels() * 110);
      if (masterL.current) masterL.current.style.width = `${level}%`;
      if (masterR.current) masterR.current.style.width = `${level}%`;
      for (const [id, ref] of [
        ["a", beatA],
        ["b", beatB],
      ] as const) {
        const el = ref.current;
        if (!el) continue;
        const s = dj.state.decks[id];
        const width =
          s.bpm && s.playing
            ? (1 - beatPhase(dj.deck(id).position(), s.bpm, s.beatOffset)) * 100
            : 0;
        el.style.width = `${width}%`;
      }
    }, []),
  );

  const syncButton = (id: DeckId) => (
    <Scope side={id} key={id}>
      <Sync
        type="button"
        active={decks[id].sync}
        disabled={!dj.state.ready || !decks[id].track}
        data-midi={`${id}.sync`}
        data-midi-learning={learning === `${id}.sync`}
        onClick={() => dj.deck(id).sync(!decks[id].sync)}
        title={`Sync deck ${id.toUpperCase()} to the master tempo`}
      >
        SYNC
      </Sync>
    </Scope>
  );

  return (
    <MasterBox>
      <MasterVu>
        <GearAnchor>
          <Gear
            type="button"
            active={settingsOpen}
            onClick={() => setSettingsOpen((o) => !o)}
            title="Engine, headphones and MIDI"
          >
            <IconSettings size={14} />
          </Gear>
          {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
        </GearAnchor>
        <Bars>
          <Bar tint="var(--dj-muted)">
            <i ref={masterL} />
          </Bar>
          <Bar tint="var(--dj-muted)">
            <i ref={masterR} />
          </Bar>
        </Bars>
        <div
          data-midi="mixer.master"
          data-midi-learning={learning === "mixer.master"}
        >
          <Knob
            value={mixer.master}
            min={0}
            max={1}
            step={0.01}
            size={28}
            readout="bubble"
            format={(v) => `${Math.round(v * 100)}%`}
            title="Master volume"
            onChange={(v) => dj.setMaster(v)}
          />
        </div>
      </MasterVu>
      <SyncRow>
        {syncButton("a")}
        <BpmButton
          type="button"
          onClick={() =>
            dj.setMasterMode(mixer.masterMode === "auto" ? "manual" : "auto")
          }
          onWheel={(e) => dj.nudgeMasterBpm(e.deltaY < 0 ? 0.1 : -0.1)}
          title="Master BPM: click to switch auto / manual, scroll to adjust"
        >
          <span>{mixer.masterBpm ? mixer.masterBpm.toFixed(2) : "- - -"}</span>
          <small>{mixer.masterMode === "auto" ? "AUTO BPM" : "MANUAL"}</small>
        </BpmButton>
        {syncButton("b")}
      </SyncRow>
      <Bars style={{ width: "100%" }}>
        <Bar tint={DECK_COLOR.a}>
          <i ref={beatA} />
        </Bar>
        <Bar tint={DECK_COLOR.b}>
          <i ref={beatB} />
        </Bar>
      </Bars>
      <OnAir />
    </MasterBox>
  );
}
