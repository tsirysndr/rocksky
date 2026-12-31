// The deck effects as the console names them. The circuits themselves are
// the Rust strip in crates/dj-dsp, run in wasm by channelWorklet.ts; the index
// in FX_KINDS is the effect code the wasm side takes.

export const FX_KINDS = [
  { id: "echo", name: "Echo", param: "Time" },
  { id: "reverb", name: "Reverb", param: "Decay" },
  { id: "flanger", name: "Flanger", param: "Rate" },
  { id: "phaser", name: "Phaser", param: "Rate" },
  { id: "filter", name: "Filter", param: "Cutoff" },
  { id: "crush", name: "Bitcrusher", param: "Bits" },
  { id: "autopan", name: "Autopan", param: "Period" },
  { id: "tremolo", name: "Tremolo / Trans", param: "Period" },
  { id: "balance", name: "Stereo Balance", param: "Pan" },
  { id: "gain", name: "Gain", param: "Gain" },
  { id: "distortion", name: "Distortion", param: "Drive" },
  { id: "compressor", name: "Compressor", param: "Thresh" },
  { id: "autogain", name: "Auto Gain Control", param: "Target" },
  { id: "noise", name: "White Noise", param: "Level" },
  { id: "moog", name: "Moog Ladder 4", param: "Cutoff" },
  { id: "glitch", name: "Glitch", param: "Time" },
  { id: "pitch", name: "Pitch Shift", param: "Pitch" },
  { id: "metronome", name: "Metronome", param: "BPM" },
  { id: "key", name: "Key Comparison", param: "Key" },
  { id: "bessel4", name: "Bessel 4 LV-Mix", param: "Tilt" },
  { id: "bessel8", name: "Bessel 8 LV-Mix", param: "Tilt" },
  { id: "lr8", name: "Linkwitz-Riley 8", param: "Tilt" },
  { id: "biquad", name: "Biquad EQ", param: "Tilt" },
  { id: "fullkill", name: "Biquad Full Kill", param: "Tilt" },
  { id: "graphic", name: "Graphic EQ", param: "Curve" },
  { id: "parametric", name: "Parametric EQ", param: "Center" },
  { id: "loudness", name: "Loudness Contour", param: "Boost" },
] as const;

export type FxKind = (typeof FX_KINDS)[number]["id"];

// Same order and units as Effect::set_controls. Omitting the array selects
// the DSP defaults, including for presets saved before these controls existed.
function knob(
  label: string,
  min: number,
  max: number,
  step: number,
  initial: number,
  unit = "",
) {
  return {
    label,
    min,
    max,
    step,
    defaultValue: initial,
    origin: min < 0 ? 0 : min,
    format: (n: number) =>
      unit === "switch" ? (n ? "On" : "Off") : `${+n.toFixed(2)}${unit}`,
  };
}

const triplet = knob("Triplets", 0, 1, 1, 0, "switch");
const shape = knob("Shape", 1, 12, 0.1, 1);
const clip = knob("Hard clip", 0, 1, 1, 0, "switch");
const dynamics = [
  knob("Attack", 0.1, 200, 0.1, 4, "ms"),
  knob("Release", 5, 2000, 5, 180, "ms"),
  knob("Output", -12, 12, 0.1, 0, "dB"),
];
const extra: Partial<Record<FxKind, ReturnType<typeof knob>[]>> = {
  echo: [
    knob("Feedback", 0, 0.95, 0.01, 0.45),
    knob("Ping pong", 0, 1, 0.01, 0),
    knob("Tone", 200, 18000, 100, 4000, "Hz"),
  ],
  reverb: [knob("Damping", 0, 0.98, 0.01, 0.2)],
  flanger: [
    knob("Regen", -0.95, 0.95, 0.01, 0.5),
    knob("Width", 0, 3.9, 0.1, 2.5, "ms"),
  ],
  phaser: [
    knob("Feedback", -0.85, 0.85, 0.01, 0.3),
    knob("Sweep", 0, 1200, 10, 600, "Hz"),
  ],
  crush: [knob("Hold", 1, 64, 1, 1, "×")],
  autopan: [triplet, shape],
  tremolo: [triplet, shape],
  glitch: [triplet],
  gain: [clip],
  distortion: [clip],
  balance: [knob("Width", 0, 2, 0.01, 1, "×")],
  compressor: [knob("Ratio", 1, 20, 0.1, 4, ":1"), ...dynamics],
  autogain: [knob("Gate", -90, -20, 1, -60, "dB"), ...dynamics],
  pitch: [knob("Fine", -100, 100, 1, 0, "¢")],
  key: [knob("A4", 415, 466, 1, 440, "Hz"), knob("Beats", 1, 8, 1, 4)],
  graphic: [
    "45Hz",
    "100Hz",
    "220Hz",
    "500Hz",
    "1.1kHz",
    "2.5kHz",
    "5.5kHz",
    "12kHz",
  ].map((f) => knob(f, -12, 12, 0.5, 0, "dB")),
  parametric: [
    knob("Gain 1", -18, 18, 0.1, 9, "dB"),
    knob("Q 1", 0.2, 10, 0.05, 2),
    knob("Center 2", 30, 18000, 10, 500, "Hz"),
    knob("Gain 2", -18, 18, 0.1, -5, "dB"),
    knob("Q 2", 0.2, 10, 0.05, 0.85),
  ],
};

export function fxControls(kind: FxKind) {
  return extra[kind] ?? [];
}

export function fxAmountLabel(kind: FxKind): string {
  switch (kind) {
    case "filter":
    case "moog":
      return "Reso";
    case "bessel4":
    case "bessel8":
    case "lr8":
    case "biquad":
    case "fullkill":
    case "autopan":
    case "tremolo":
      return "Depth";
    case "metronome":
    case "key":
      return "Level";
    default:
      return "Wet";
  }
}

// Set a useful starting point when the knob changes units. In particular,
// don't carry a long echo time across as +24 dB of gain.
export function selectFx(kind: FxKind) {
  switch (kind) {
    case "gain":
    case "balance":
    case "moog":
    case "metronome":
    case "graphic":
    case "parametric":
    case "bessel4":
    case "bessel8":
    case "lr8":
    case "biquad":
    case "fullkill":
      return { kind, param: 0.5 };
    case "pitch":
      return { kind, param: 0.625 };
    case "key":
      return { kind, param: 9 / 35 };
    default:
      return { kind, param: 0.4 };
  }
}

const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function fxParamText(kind: FxKind, v: number): string {
  const db = (n: number) => `${n.toFixed(1)} dB`;
  switch (kind) {
    case "autopan":
    case "tremolo":
      return `${["⅛", "¼", "½", "1", "2", "4", "8", "16"][Math.round(v * 7)]} beats`;
    case "pitch":
      return `${Math.round(24 * v - 12)} st`;
    case "balance":
      return v === 0.5
        ? "Center"
        : `${v < 0.5 ? "L" : "R"} ${Math.round(Math.abs(v * 200 - 100))}%`;
    case "gain":
      return db(v * 48 - 24);
    case "noise":
      return db(v * 36 - 48);
    case "distortion":
      return db(v * 30);
    case "compressor":
      return db(v * 42 - 42);
    case "autogain":
      return db(v * 24 - 30);
    case "glitch":
      return v >= 0.995
        ? "Freeze"
        : `${Math.max(1, Math.round(v * 16)) / 8} beats`;
    case "metronome":
      return Math.abs(v - 0.5) <= 0.005
        ? "Sync"
        : `${Math.round(40 + v * 168)} BPM`;
    case "key": {
      const i = Math.round(v * 35);
      return notes[i % 12] + ["", " maj", " min"][Math.floor(i / 12)];
    }
    case "parametric":
      return `${Math.round(100 * 100 ** v)} Hz`;
    case "crush":
      return `${Math.round(16 - 13 * v)} bit`;
    case "echo":
      return `${Math.round(50 + 950 * v)} ms`;
    case "reverb":
      return `${(0.4 + 5 * v).toFixed(1)} s`;
    case "phaser":
    case "flanger":
      return `${(0.1 + v * (kind === "phaser" ? 4 : 2.9)).toFixed(2)} Hz`;
    default:
      return `${Math.round(v * 100)}%`;
  }
}
