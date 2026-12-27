// Web MIDI with "learn" instead of per-controller maps: pick a control on the
// console, move the knob or hit the pad on the hardware, and the pair is kept
// in localStorage. Any controller that sends notes and CCs works.

export type MidiHandler = (value: number, pressed: boolean) => void;

export interface MidiBinding {
  kind: "cc" | "note";
  channel: number;
  number: number;
}

export interface MidiState {
  supported: boolean;
  ready: boolean;
  /** Waiting for the user to click the console control to map. */
  picking: boolean;
  /** Control id waiting for its MIDI message. */
  learning: string | null;
  inputs: string[];
  bindings: Record<string, MidiBinding>;
  lastControl: string | null;
}

const STORAGE_KEY = "dj:midi-map";

const keyOf = (b: MidiBinding) => `${b.kind}:${b.channel}:${b.number}`;

class MidiManager {
  private access: MIDIAccess | null = null;
  private handlers = new Map<string, MidiHandler>();
  private byKey = new Map<string, string>();
  private listeners = new Set<() => void>();
  private state: MidiState = {
    supported:
      typeof navigator !== "undefined" && "requestMIDIAccess" in navigator,
    ready: false,
    picking: false,
    learning: null,
    inputs: [],
    bindings: {},
    lastControl: null,
  };

  constructor() {
    this.setBindings(this.readStored());
  }

  getSnapshot = () => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private emit(patch: Partial<MidiState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private readStored(): Record<string, MidiBinding> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, MidiBinding>) : {};
    } catch {
      return {};
    }
  }

  private setBindings(bindings: Record<string, MidiBinding>) {
    this.byKey.clear();
    for (const [id, b] of Object.entries(bindings))
      this.byKey.set(keyOf(b), id);
    this.emit({ bindings });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
    } catch {
      // Private mode: the mapping lasts for the session.
    }
  }

  async enable(): Promise<void> {
    if (!this.state.supported || this.access) return;
    const access = await navigator.requestMIDIAccess({ sysex: false });
    this.access = access;
    const attach = () => {
      const inputs: string[] = [];
      access.inputs.forEach((input) => {
        inputs.push(input.name ?? input.id);
        input.onmidimessage = (e) => this.onMessage(e);
      });
      this.emit({ ready: true, inputs });
    };
    access.onstatechange = attach;
    attach();
  }

  register(id: string, handler: MidiHandler): () => void {
    this.handlers.set(id, handler);
    return () => {
      if (this.handlers.get(id) === handler) this.handlers.delete(id);
    };
  }

  pick(on: boolean) {
    this.emit({ picking: on, learning: on ? null : this.state.learning });
  }

  learn(id: string | null) {
    this.emit({ learning: id, picking: false });
  }

  unbind(id: string) {
    const next = { ...this.state.bindings };
    delete next[id];
    this.setBindings(next);
  }

  clear() {
    this.setBindings({});
  }

  private onMessage(e: MIDIMessageEvent) {
    const data = e.data;
    if (!data || data.length < 2) return;
    const command = data[0] & 0xf0;
    const channel = data[0] & 0x0f;
    const number = data[1];
    const value = data.length > 2 ? data[2] : 0;
    let binding: MidiBinding;
    let pressed: boolean;
    let normalized: number;
    if (command === 0x90 || command === 0x80) {
      binding = { kind: "note", channel, number };
      pressed = command === 0x90 && value > 0;
      normalized = pressed ? 1 : 0;
    } else if (command === 0xb0) {
      binding = { kind: "cc", channel, number };
      pressed = value > 63;
      normalized = value / 127;
    } else {
      return;
    }
    const learning = this.state.learning;
    if (learning) {
      if (binding.kind === "note" && !pressed) return;
      this.setBindings({ ...this.state.bindings, [learning]: binding });
      this.emit({ learning: null, lastControl: learning });
      return;
    }
    const id = this.byKey.get(keyOf(binding));
    if (!id) return;
    this.handlers.get(id)?.(normalized, pressed);
    if (this.state.lastControl !== id) this.emit({ lastControl: id });
  }
}

export const midi = new MidiManager();
