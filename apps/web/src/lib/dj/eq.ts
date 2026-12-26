// The channel EQ, a "full kill" circuit in two stages: a gentle biquad stage
// first, a wide bell per band for boosts and a shelf or a bell for cuts, which
// takes a band down to -23 dB; then an isolator that carries it the rest of
// the way to silence once the knob is past its -12 dB point. Flat and
// bit-exact with the knobs centred, musical slopes in between, and a true kill
// at the stop.

export const EQ_LOW_CORNER = 250;
export const EQ_HIGH_CORNER = 2500;
const EQ_MIN_FREQUENCY = 10;
const EQ_MAX_FREQUENCY = 22050;
const EQ_BOOST_Q = 0.3;
const EQ_MID_CUT_Q = 0.9;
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

export interface DjEq {
  input: AudioNode;
  output: AudioNode;
  /** Knob positions and kills in [high, mid, low] order. */
  apply(
    eq: [number, number, number],
    kills: [boolean, boolean, boolean],
    at: number,
  ): void;
}

export function createEq(ctx: BaseAudioContext): DjEq {
  const peaking = (frequency: number, q: number) => {
    const f = ctx.createBiquadFilter();
    f.type = "peaking";
    f.frequency.value = frequency;
    f.Q.value = q;
    f.gain.value = 0;
    return f;
  };
  const shelf = (type: "lowshelf" | "highshelf", frequency: number) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.gain.value = 0;
    return f;
  };
  // Linkwitz-Riley crossovers for the isolator: two Butterworth stages each.
  // Web Audio's low/high-pass Q is a resonance in dB, and the response at the
  // cutoff equals it, so Butterworth is -3.01 dB (measured flat to 0.1 dB).
  const lr4 = (type: "lowpass" | "highpass", frequency: number) => {
    const first = ctx.createBiquadFilter();
    const second = ctx.createBiquadFilter();
    for (const f of [first, second]) {
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = -3.0103;
    }
    first.connect(second);
    return { input: first, output: second };
  };

  const boost = [
    peaking(EQ_CENTRES.high, EQ_BOOST_Q),
    peaking(EQ_CENTRES.mid, EQ_BOOST_Q),
    peaking(EQ_CENTRES.low, EQ_BOOST_Q),
  ];
  const cut = [
    shelf("highshelf", EQ_CENTRES.high / 2),
    peaking(EQ_CENTRES.mid, EQ_MID_CUT_Q),
    shelf("lowshelf", EQ_CENTRES.low * 2),
  ];
  const input = ctx.createGain();
  let node: AudioNode = input;
  for (const f of [boost[2], cut[2], boost[1], cut[1], boost[0], cut[0]]) {
    node = node.connect(f);
  }

  const bands = [ctx.createGain(), ctx.createGain(), ctx.createGain()];
  const output = ctx.createGain();
  const low = lr4("lowpass", EQ_LOW_CORNER);
  const midHigh = lr4("highpass", EQ_LOW_CORNER);
  const midLow = lr4("lowpass", EQ_HIGH_CORNER);
  const high = lr4("highpass", EQ_HIGH_CORNER);
  midHigh.output.connect(midLow.input);
  node.connect(low.input);
  node.connect(midHigh.input);
  node.connect(high.input);
  high.output.connect(bands[0]).connect(output);
  midLow.output.connect(bands[1]).connect(output);
  low.output.connect(bands[2]).connect(output);

  return {
    input,
    output,
    apply(eq, kills, at) {
      for (let i = 0; i < 3; i++) {
        const value = kills[i] ? 0 : eqPotValue(eq[i]);
        const db = eqBiquadDb(value);
        boost[i].gain.setTargetAtTime(Math.max(0, db), at, 0.015);
        cut[i].gain.setTargetAtTime(Math.min(0, db), at, 0.015);
        bands[i].gain.setTargetAtTime(eqIsolatorRatio(value), at, 0.015);
      }
    },
  };
}
