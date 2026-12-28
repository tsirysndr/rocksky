// The channel EQ's knob laws, shared with the console UI. The circuit itself
// (a gentle biquad stage into a Linkwitz-Riley isolator, flat when centred, a
// shelf for the low boost and a true kill at the stop) is the Rust strip in
// crates/dj-dsp, run in wasm by channelWorklet.ts.

export const EQ_LOW_CORNER = 250;
export const EQ_HIGH_CORNER = 2500;
const EQ_MIN_FREQUENCY = 10;
const EQ_MAX_FREQUENCY = 22050;
const EQ_KILL_DB = -23;
/** Pot value under which the isolator starts taking the band out. */
const EQ_ISOLATOR_START = 0.25;
export const EQ_BOOST_DB = 12;

const geometricCentre = (lo: number, hi: number) =>
  10 ** ((Math.log10(lo) + Math.log10(hi)) / 2);

export const EQ_CENTRES = {
  low: geometricCentre(EQ_MIN_FREQUENCY, EQ_LOW_CORNER),
  mid: geometricCentre(EQ_LOW_CORNER, EQ_HIGH_CORNER),
  high: geometricCentre(EQ_HIGH_CORNER, EQ_MAX_FREQUENCY),
};

/** Knob position (-1..1) to the pot value: 1 centred, 4 (+12 dB) at the top, 0 at the stop. */
export function eqPotValue(v: number): number {
  if (v >= 0) return 4 ** v;
  if (v <= -0.995) return 0;
  return 4 ** (v * 2);
}

/** The biquad stage's gain: the pot in dB down to -12, then straight on to the kill gain. */
export function eqBiquadDb(value: number): number {
  if (value <= 0) return EQ_KILL_DB;
  if (value > EQ_ISOLATOR_START) return 20 * Math.log10(value);
  const startDb = 20 * Math.log10(EQ_ISOLATOR_START);
  return startDb + (EQ_KILL_DB - startDb) * (1 - value / EQ_ISOLATOR_START);
}

/** The isolator's band ratio: whole above the -12 dB point, nothing at the stop. */
export function eqIsolatorRatio(value: number): number {
  return Math.max(0, Math.min(1, value / EQ_ISOLATOR_START));
}

export function eqGainDb(v: number): string {
  const value = eqPotValue(v);
  if (value <= 0) return "off";
  const db = eqBiquadDb(value);
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)} dB`;
}
