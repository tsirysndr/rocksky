import { describe, expect, it } from "vitest";
import {
	DragFlow,
	flingSchedule,
	flowDuration,
	MAX_FLING,
	speedGain,
	WheelFlow,
} from "./coverFlowMotion";

describe("cover flow speed", () => {
	it("glides long when slow and snaps when fast", () => {
		expect(flowDuration(0)).toBe(420);
		expect(flowDuration(0.5)).toBe(310);
		expect(flowDuration(5)).toBe(80);
	});

	it("accelerates with speed", () => {
		expect(speedGain(0.1)).toBe(1);
		expect(speedGain(1.3)).toBeCloseTo(2.5);
		expect(speedGain(9)).toBe(4);
	});

	it("moves one cover per unhurried wheel notch and more per hurried one", () => {
		const slow = new WheelFlow();
		let moved = 0;
		for (let i = 0; i < 4; i++) moved += slow.feed(100, 1000 + i * 400).steps;
		expect(moved).toBe(4);
		const fast = new WheelFlow();
		let rushed = 0;
		for (let i = 0; i < 4; i++) rushed += fast.feed(100, 1000 + i * 20).steps;
		expect(rushed).toBeGreaterThan(8);
	});

	it("lets fine trackpad deltas add up and keeps the remainder", () => {
		const wheel = new WheelFlow();
		let moved = 0;
		for (let i = 0; i < 12; i++) moved += wheel.feed(10, 1000 + i * 30).steps;
		expect(moved).toBe(1);
	});

	it("follows a slow drag cover by cover", () => {
		const drag = new DragFlow(5, 300, 0);
		expect(drag.update(280, 200).index).toBe(5);
		expect(drag.update(230, 600).index).toBe(6);
		expect(drag.update(90, 2000).index).toBe(7);
		expect(drag.moved).toBe(true);
		expect(drag.release(2010)).toBe(0);
	});

	it("coasts after a flick, further the faster it was", () => {
		const flick = new DragFlow(5, 300, 0);
		flick.update(260, 20);
		flick.update(200, 40);
		flick.update(120, 60);
		const fling = flick.release(70);
		expect(fling).toBeGreaterThan(2);
		expect(fling).toBeLessThanOrEqual(MAX_FLING);
		const back = new DragFlow(5, 100, 0);
		back.update(180, 20);
		back.update(280, 40);
		expect(back.release(50)).toBeLessThan(0);
		const held = new DragFlow(5, 300, 0);
		held.update(120, 60);
		expect(held.release(400)).toBe(0);
	});

	it("eases a coast out", () => {
		const delays = flingSchedule(5);
		expect(delays).toHaveLength(5);
		expect(delays[0]).toBeLessThan(delays[4]);
		expect(flingSchedule(0)).toEqual([]);
	});
});
