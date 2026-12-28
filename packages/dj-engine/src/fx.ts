// The deck effects as the console names them. The circuits themselves are
// the Rust strip in crates/dj-dsp, run in wasm by channelWorklet.ts; the index
// in FX_KINDS is the effect code the wasm side takes.

export type FxKind =
  | "echo"
  | "reverb"
  | "flanger"
  | "phaser"
  | "filter"
  | "crush";

export const FX_KINDS: { id: FxKind; name: string; param: string }[] = [
  { id: "echo", name: "Echo", param: "Time" },
  { id: "reverb", name: "Reverb", param: "Decay" },
  { id: "flanger", name: "Flanger", param: "Rate" },
  { id: "phaser", name: "Phaser", param: "Rate" },
  { id: "filter", name: "Filter", param: "Cutoff" },
  { id: "crush", name: "Bitcrusher", param: "Bits" },
];
