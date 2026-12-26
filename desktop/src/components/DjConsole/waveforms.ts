import { beatLength } from "../../lib/dj/analysis";
import { peaksForRange } from "../../lib/dj/analysis";
import { type DeckId, type DeckState, dj } from "../../lib/dj/engine";

// Canvas painters for the two waveform views. Both read the playhead straight
// from the engine every frame; React never sees a position.

const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
  "#888";

export const deckColor = (id: DeckId) =>
  css(id === "a" ? "--color-primary" : "--color-blue");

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

/** The whole track at a glance, played part bright, rest dim. */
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
  const width = Math.floor(w);
  const cols = columns.length >= width ? columns : new Float32Array(width);
  peaksForRange(deck.peaks, 0, state.duration, width, cols);
  const pos = deck.position();
  const playedX = (pos / state.duration) * w;
  const color = deckColor(id);
  for (let x = 0; x < width; x++) {
    const v = cols[x] * (h / 2) * 0.95;
    ctx.fillStyle = color;
    ctx.globalAlpha = x < playedX ? 0.9 : 0.35;
    ctx.fillRect(x, h / 2 - v, 1, Math.max(1, v * 2));
  }
  ctx.globalAlpha = 1;
  markers(ctx, state, (s) => (s / state.duration) * w, h);
  ctx.fillStyle = css("--color-text");
  ctx.fillRect(playedX - 1, 0, 2, h);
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
  const color = deckColor(id);
  ctx.fillStyle = color;
  for (let x = 0; x < width; x++) {
    const t = from + (x / width) * windowSeconds;
    if (t < 0 || t > state.duration) continue;
    const v = cols[x] * (h / 2) * 0.92;
    ctx.fillRect(x, h / 2 - v, 1, Math.max(1, v * 2));
  }
  markers(ctx, state, toX, h);
}
