// How Cover Flow turns input into movement. Browsing speed follows the
// hand: a slow wheel notch or a short drag moves one cover, fast input is
// worth more covers per pixel (acceleration), a flick coasts on and slows
// down (momentum), and the glide between covers shortens as things speed up.

/** Wheel distance worth one cover at a gentle pace. */
export const WHEEL_STEP_PX = 100;
/** Drag distance worth one cover. */
export const DRAG_STEP_PX = 90;
/** A pause this long between wheel events starts a new gesture. */
export const GESTURE_GAP_MS = 220;
export const MIN_FLOW_MS = 80;
export const MAX_FLOW_MS = 420;
/** The furthest a flick coasts, in covers. */
export const MAX_FLING = 18;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The transition length for input moving at `pxPerMs`. */
export function flowDuration(pxPerMs: number): number {
	return clamp(MAX_FLOW_MS - pxPerMs * 220, MIN_FLOW_MS, MAX_FLOW_MS);
}

/** Speed gain: 1× up to a walking pace, then growing to 4× for a fast swipe. */
export function speedGain(pxPerMs: number): number {
	return 1 + clamp((pxPerMs - 0.3) * 1.5, 0, 3);
}

/** Covers a stretch of input is worth, more of them the faster it was made. */
export function accelerated(px: number, pxPerMs: number, stepPx: number): number {
	return (px * speedGain(pxPerMs)) / stepPx;
}

/** Wheel and trackpad input, accumulated so fine deltas add up. */
export class WheelFlow {
	private remainder = 0;
	private last = 0;

	feed(delta: number, now: number): { steps: number; speed: number } {
		const gap = now - this.last;
		const fresh = this.last === 0 || gap > GESTURE_GAP_MS;
		if (fresh) this.remainder = 0;
		this.last = now;
		// A lone notch has no speed; only events following each other do.
		const speed = fresh ? 0 : Math.abs(delta) / Math.max(gap, 16);
		this.remainder += accelerated(delta, speed, WHEEL_STEP_PX);
		const steps = Math.trunc(this.remainder);
		this.remainder -= steps;
		return { steps, speed };
	}
}

/** A finger or mouse drag along the row, with its velocity for the flick. */
export class DragFlow {
	private readonly origin: number;
	private lastPx: number;
	private lastT: number;
	private velocity = 0;
	moved = false;

	constructor(
		readonly startIndex: number,
		px: number,
		now: number,
	) {
		this.origin = px;
		this.lastPx = px;
		this.lastT = now;
	}

	/** The cover the drag has reached and how fast it is going. */
	update(px: number, now: number): { index: number; speed: number } {
		const dt = Math.max(now - this.lastT, 1);
		const instant = (px - this.lastPx) / dt;
		this.velocity = this.velocity * 0.6 + instant * 0.4;
		this.lastPx = px;
		this.lastT = now;
		const distance = px - this.origin;
		if (Math.abs(distance) > 8) this.moved = true;
		// Dragging left brings the next covers in from the right; the drag
		// itself tracks the hand one to one, speed shows up in the flick.
		const covers = -distance / DRAG_STEP_PX;
		return { index: Math.round(this.startIndex + covers), speed: Math.abs(this.velocity) };
	}

	/** Covers to coast through after release: none unless the hand was moving. */
	release(now: number): number {
		if (now - this.lastT > 120) return 0;
		const v = this.velocity;
		if (Math.abs(v) < 0.35) return 0;
		const covers = (-v * 260 * speedGain(Math.abs(v))) / DRAG_STEP_PX;
		return clamp(Math.round(covers), -MAX_FLING, MAX_FLING);
	}
}

/** Delays before each successive coasting step: quick at first, then easing out. */
export function flingSchedule(steps: number): number[] {
	const n = Math.abs(steps);
	const delays: number[] = [];
	let delay = 45;
	for (let i = 0; i < n; i++) {
		delays.push(Math.round(delay));
		delay *= 1.12;
	}
	return delays;
}
