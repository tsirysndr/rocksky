import { beatLength, peaksForRange } from "@rocksky/dj-engine/analysis";
import { type DeckId, type DeckState, dj } from "@rocksky/dj-engine/engine";

// Canvas painters for the two waveform views. Both read the playhead straight
// from the engine every frame; React never sees a position.

const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
  "#888";

export const deckColor = (id: DeckId) =>
  css(id === "a" ? "--color-primary" : "--color-blue");

let probe: CanvasRenderingContext2D | null | undefined;
const probed = new Map<string, [number, number, number]>();

/**
 * Any CSS colour as channels. Hex and rgb() are parsed directly; anything
 * else the theme may use, hsl(), oklch(), is painted on a one-pixel canvas
 * and read back, since the canvas keeps modern syntaxes verbatim.
 */
export function rgbOf(color: string): [number, number, number] {
  const c = color.trim();
  const hex = /^#([0-9a-f]{3,8})$/i.exec(c);
  if (hex) {
    const v = hex[1];
    const n = (i: number) =>
      v.length <= 4
        ? Number.parseInt(v[i] + v[i], 16)
        : Number.parseInt(v.slice(i * 2, i * 2 + 2), 16);
    return [n(0), n(1), n(2)];
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(c);
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,/]+/).map(Number);
    return [r || 0, g || 0, b || 0];
  }
  const cached = probed.get(c);
  if (cached) return cached;
  if (probe === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return [136, 136, 136];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = c;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  const out: [number, number, number] = a ? [r, g, b] : [136, 136, 136];
  probed.set(c, out);
  return out;
}

const rgba = ([r, g, b]: [number, number, number], alpha: number) =>
  `rgba(${r}, ${g}, ${b}, ${alpha})`;

/** Moves a colour toward white by `amount` (0..1). */
export const lighten = (
  [r, g, b]: [number, number, number],
  amount: number,
): [number, number, number] => [
  Math.round(r + (255 - r) * amount),
  Math.round(g + (255 - g) * amount),
  Math.round(b + (255 - b) * amount),
];

/** SoundCloud-style bars: 2 px wide on a 3 px pitch, bigger above the line. */
export const BAR_PITCH = 3;
export const BAR_WIDTH = 2;
const BAR_BASELINE = 0.68;

export function fitCanvas(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D | null {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (!w || !h) return null;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function markers(
  ctx: CanvasRenderingContext2D,
  state: DeckState,
  toX: (s: number) => number,
  h: number,
) {
  const { loop, hotcues, cue } = state;
  if (loop) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(
      toX(loop.start),
      0,
      Math.max(1, toX(loop.end) - toX(loop.start)),
      h,
    );
  }
  ctx.fillStyle = css("--color-warning");
  ctx.fillRect(toX(cue) - 1, 0, 2, h);
  hotcues.forEach((at, i) => {
    if (at === null) return;
    const x = toX(at);
    ctx.fillStyle = css("--color-pink");
    ctx.fillRect(x - 1, 0, 2, h);
    ctx.font = "9px sans-serif";
    ctx.fillText(String(i + 1), x + 2, 9);
  });
}

/**
 * The whole track at a glance as spaced bars: the played part in the deck's
 * colour, the rest grey, each bar standing tall above a baseline with a
 * shorter reflection below it.
 */
export function drawOverview(
  canvas: HTMLCanvasElement,
  id: DeckId,
  columns: Float32Array,
) {
  const ctx = fitCanvas(canvas);
  if (!ctx) return;
  const deck = dj.deck(id);
  const state = deck.state;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);
  if (!deck.peaks || !state.duration) return;
  const bars = Math.max(1, Math.floor(w / BAR_PITCH));
  const cols = columns.length >= bars ? columns : new Float32Array(bars);
  peaksForRange(deck.peaks, 0, state.duration, bars, cols);
  const pos = deck.position();
  const playedX = (pos / state.duration) * w;
  const played = rgbOf(deckColor(id));
  const rest = rgbOf(css("--color-text-muted"));
  const baseline = h * BAR_BASELINE;
  for (let i = 0; i < bars; i++) {
    const x = i * BAR_PITCH;
    const tone = x + BAR_WIDTH / 2 < playedX ? played : rest;
    const up = Math.max(1, cols[i] * baseline * 0.96);
    const down = Math.max(1, cols[i] * (h - baseline) * 0.9);
    ctx.fillStyle = rgba(tone, tone === played ? 1 : 0.55);
    ctx.fillRect(x, baseline - up, BAR_WIDTH, up);
    ctx.fillStyle = rgba(tone, tone === played ? 0.45 : 0.25);
    ctx.fillRect(x, baseline + 1, BAR_WIDTH, down);
  }
  markers(ctx, state, (s) => (s / state.duration) * w, h);
  ctx.fillStyle = css("--color-text");
  ctx.fillRect(playedX - 1, 0, 2, h);
}

/** Fades what is drawn so far toward the left and right edges. */
function fadeEdges(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const fade = ctx.createLinearGradient(0, 0, w, 0);
  fade.addColorStop(0, "rgba(0,0,0,0.12)");
  fade.addColorStop(0.32, "rgba(0,0,0,1)");
  fade.addColorStop(0.68, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
}

/** A zoomed window centred on the playhead, with the beat grid behind it. */
export function drawScrolling(
  canvas: HTMLCanvasElement,
  id: DeckId,
  windowSeconds: number,
  columns: Float32Array,
) {
  const ctx = fitCanvas(canvas);
  if (!ctx) return;
  const deck = dj.deck(id);
  const state = deck.state;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);
  if (!deck.peaks || !state.duration) return;
  const pos = deck.position();
  const from = pos - windowSeconds / 2;
  const to = pos + windowSeconds / 2;
  const toX = (s: number) => ((s - from) / windowSeconds) * w;
  const width = Math.floor(w);
  const cols = columns.length >= width ? columns : new Float32Array(width);
  peaksForRange(deck.peaks, from, to, width, cols);
  if (state.bpm) {
    const beat = beatLength(state.bpm);
    const first = Math.ceil((from - state.beatOffset) / beat);
    const last = Math.floor((to - state.beatOffset) / beat);
    for (let k = first; k <= last; k++) {
      const x = toX(state.beatOffset + k * beat);
      ctx.fillStyle =
        k % 4 === 0 ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.1)";
      ctx.fillRect(x, 0, 1, h);
    }
  }
  // Two tones per column: the full swing in the deck's colour, and a brighter
  // core for its body, so loud passages read as dense rather than just tall.
  const base = rgbOf(deckColor(id));
  const outer = rgba(base, 0.62);
  const core = rgba(lighten(base, 0.45), 1);
  for (let x = 0; x < width; x++) {
    const t = from + (x / width) * windowSeconds;
    if (t < 0 || t > state.duration) continue;
    const v = cols[x] * (h / 2) * 0.92;
    const body = v * 0.55;
    ctx.fillStyle = outer;
    ctx.fillRect(x, h / 2 - v, 1, Math.max(1, v * 2));
    ctx.fillStyle = core;
    ctx.fillRect(x, h / 2 - body, 1, Math.max(1, body * 2));
  }
  fadeEdges(ctx, w, h);
  markers(ctx, state, toX, h);
}
