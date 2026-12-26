import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CarSample, LocationSample } from "./openf1";
import {
	buildTrace,
	carMetrics,
	cornerDistances,
	cornerStats,
	detectApexes,
	drsOpen,
	linspace,
	resample,
	scoreField,
	type Trace,
	type TracePoint,
} from "./telemetry";

const START = Date.parse("2026-05-01T14:00:00.000Z");
const iso = (seconds: number) => new Date(START + seconds * 1000).toISOString();

/**
 * A 60 s synthetic lap sampled at 4 Hz: flat out at 300 km/h, then one
 * hairpin. The driver brakes from t=20 to t=24, the speed bottoms out at
 * 80 km/h at t=24 and climbs back to 300 by t=32.
 */
function speedAt(t: number) {
	if (t < 20) return 300;
	if (t < 24) return 300 - (220 * (t - 20)) / 4;
	if (t < 32) return 80 + (220 * (t - 24)) / 8;
	return 300;
}

function syntheticLap(hz = 4, duration = 60): CarSample[] {
	const out: CarSample[] = [];
	for (let i = 0; i <= duration * hz; i++) {
		const t = i / hz;
		const speed = speedAt(t);
		out.push({
			date: iso(t),
			driver_number: 1,
			speed,
			rpm: 8000 + speed * 20,
			n_gear: speed > 250 ? 8 : speed > 150 ? 5 : 2,
			throttle: t >= 20 && t < 24 ? 0 : 100,
			brake: t >= 20 && t < 24 ? 100 : 0,
			drs: t < 15 ? 12 : 0,
		});
	}
	return out;
}

/** Location samples along the x axis, x = metres travelled at a steady 250 km/h. */
function straightLocations(): LocationSample[] {
	const out: LocationSample[] = [];
	for (let t = 0; t <= 60; t += 0.5) {
		out.push({ date: iso(t), driver_number: 1, x: t * 100, y: 0, z: 0 });
	}
	return out;
}

const point = (
	d: number,
	speed: number,
	extra: Partial<TracePoint> = {},
): TracePoint => ({
	t: d / 50,
	d,
	speed,
	throttle: 100,
	brake: 0,
	gear: 6,
	rpm: 10000,
	drs: false,
	x: d,
	y: 0,
	...extra,
});

describe("drsOpen", () => {
	it("treats 10, 12 and 14 as open and the lower codes as closed", () => {
		for (const v of [10, 12, 14]) assert.equal(drsOpen(v), true);
		for (const v of [0, 1, 8]) assert.equal(drsOpen(v), false);
	});
});

describe("buildTrace", () => {
	const trace = buildTrace(syntheticLap(), straightLocations(), iso(0), 60);

	it("starts at zero time and distance", () => {
		assert.equal(trace.points[0]!.t, 0);
		assert.equal(trace.points[0]!.d, 0);
	});

	it("ends exactly on the official lap time", () => {
		assert.equal(trace.duration, 60);
	});

	it("integrates speed into distance", () => {
		// 300 km/h for 48 s plus the two ramps (190 km/h avg for 12 s)
		const expected = (300 * 48 + 190 * 12) / 3.6;
		assert.ok(
			Math.abs(trace.length - expected) / expected < 0.01,
			`${trace.length} vs ${expected}`,
		);
	});

	it("drops samples outside the lap window", () => {
		const extra: CarSample[] = [
			{ ...syntheticLap()[0]!, date: iso(-5), speed: 999 },
			{ ...syntheticLap()[0]!, date: iso(70), speed: 999 },
		];
		const t = buildTrace([...syntheticLap(), ...extra], [], iso(0), 60);
		assert.ok(t.points.every((p) => p.speed !== 999));
	});

	it("caps throttle at 100, turns brake into 0/1 and decodes DRS", () => {
		const samples = syntheticLap().map((s) => ({
			...s,
			throttle: s.throttle === 100 ? 104 : 0,
		}));
		const t = buildTrace(samples, [], iso(0), 60);
		assert.ok(t.points.every((p) => p.throttle <= 100));
		assert.deepEqual([...new Set(t.points.map((p) => p.brake))].sort(), [0, 1]);
		assert.equal(t.points[0]!.drs, true);
		assert.equal(t.points.at(-1)!.drs, false);
	});

	it("ignores (0, 0) location fixes and interpolates the rest", () => {
		const loc = [
			...straightLocations(),
			{ date: iso(10.25), driver_number: 1, x: 0, y: 0, z: 0 },
		];
		const t = buildTrace(syntheticLap(), loc, iso(0), 60);
		const at10 = t.points.find((p) => Math.abs(p.t - 10.25) < 0.01)!;
		assert.ok(Math.abs(at10.x! - 1025) < 1, `x=${at10.x}`);
	});

	it("leaves x/y null when there is no location data", () => {
		const t = buildTrace(syntheticLap(), [], iso(0), 60);
		assert.ok(t.points.every((p) => p.x === null && p.y === null));
	});
});

describe("resample and linspace", () => {
	it("linspace includes both ends", () => {
		assert.deepEqual(linspace(0, 100, 5), [0, 25, 50, 75, 100]);
	});

	it("interpolates continuous channels and snaps discrete ones", () => {
		const trace: Trace = {
			points: [
				point(0, 100, { gear: 3 }),
				point(100, 200, { gear: 4, brake: 1 }),
			],
			length: 100,
			duration: 2,
		};
		const [a, b] = resample(trace, [25, 75]);
		assert.equal(a!.speed, 125);
		assert.equal(a!.gear, 3);
		assert.equal(a!.brake, 0);
		assert.equal(b!.speed, 175);
		assert.equal(b!.gear, 4);
		assert.equal(b!.brake, 1);
	});

	it("clamps outside the trace", () => {
		const trace: Trace = {
			points: [point(0, 100), point(100, 200)],
			length: 100,
			duration: 2,
		};
		const [before, after] = resample(trace, [-50, 500]);
		assert.equal(before!.speed, 100);
		assert.equal(after!.speed, 200);
	});
});

describe("corners", () => {
	const trace = buildTrace(syntheticLap(), straightLocations(), iso(0), 60);
	const grid = resample(
		trace,
		linspace(0, trace.length, Math.round(trace.length / 10)),
	);
	// the slowest point of the synthetic lap
	const apexD = trace.points.reduce((m, p) => (p.speed < m.speed ? p : m)).d;

	it("detects the single hairpin and nothing on the straights", () => {
		const apexes = detectApexes(grid);
		assert.equal(apexes.length, 1);
		assert.ok(Math.abs(apexes[0]!.d - apexD) < 15);
		assert.ok(apexes[0]!.speed < 90);
	});

	it("measures entry, minimum and exit speed and the braking point", () => {
		const [stat] = cornerStats(grid, [{ label: "T1", d: apexD }]);
		assert.equal(stat!.corner, "T1");
		assert.ok(stat!.minSpeed <= 85);
		assert.ok(stat!.entrySpeed > stat!.minSpeed);
		assert.ok(stat!.exitSpeed > stat!.minSpeed);
		assert.equal(stat!.gear, 2);
		// braking lasted 4 s from 300 to 80 km/h: roughly 210 m
		assert.ok(
			stat!.brakePoint !== null &&
				stat!.brakePoint > 150 &&
				stat!.brakePoint < 260,
			`${stat!.brakePoint}`,
		);
	});

	it("places official corners at the nearest x/y point", () => {
		const pts = [point(0, 100), point(50, 100), point(100, 100)];
		const found = cornerDistances(pts, [
			{ number: 1, x: 48, y: 3, angle: 0 },
			{ number: 2, letter: "a", x: 99, y: -1, angle: 0 },
		]);
		assert.deepEqual(found, [
			{ label: "T1", d: 50 },
			{ label: "T2a", d: 100 },
		]);
	});

	it("returns no corners without location data", () => {
		assert.deepEqual(
			cornerDistances(
				[point(0, 100, { x: null, y: null })],
				[{ number: 1, x: 0, y: 0, angle: 0 }],
			),
			[],
		);
	});
});

describe("carMetrics", () => {
	const m = carMetrics(
		buildTrace(syntheticLap(), straightLocations(), iso(0), 60),
	);

	it("reports top speed, rpm and gear changes", () => {
		assert.equal(m.topSpeed, 300);
		assert.equal(m.maxRpm, 8000 + 300 * 20);
		// 8 -> 5 -> 2 on the way down, 2 -> 5 -> 8 on the way up
		assert.equal(m.gearShifts, 4);
	});

	it("splits the lap into throttle and braking time", () => {
		assert.ok(Math.abs(m.brakingPct - (4 / 60) * 100) < 1.5, `${m.brakingPct}`);
		assert.ok(
			m.fullThrottlePct > 85 && m.fullThrottlePct < 95,
			`${m.fullThrottlePct}`,
		);
	});

	it("classes the hairpin as a low-speed corner", () => {
		assert.ok(m.lowSpeedApex !== null && m.lowSpeedApex < 90);
		assert.equal(m.mediumSpeedApex, null);
		assert.equal(m.highSpeedApex, null);
	});

	it("measures traction out of the slow corner and braking force", () => {
		// 220 km/h over 8 s is up to 55 km/h gained in the first 2 s. The apex
		// comes from a 10 m grid, so it can sit slightly before the true minimum.
		assert.ok(
			m.traction !== null && m.traction > 30 && m.traction <= 56,
			`${m.traction}`,
		);
		// 220 km/h lost in 4 s is about 1.56 g
		assert.ok(
			m.braking !== null && Math.abs(m.braking - 1.56) < 0.2,
			`${m.braking}`,
		);
	});
});

describe("scoreField", () => {
	it("maps the worst car to 35 and the best to 100", () => {
		assert.deepEqual(scoreField([10, 20, 30]), [35, 68, 100]);
	});

	it("flips the scale when lower is better", () => {
		assert.deepEqual(scoreField([10, 20, 30], false), [100, 68, 35]);
	});

	it("keeps missing values missing", () => {
		assert.deepEqual(scoreField([null, 5, Number.NaN, 15]), [
			null,
			35,
			null,
			100,
		]);
	});

	it("gives everyone 75 when all values are equal", () => {
		assert.deepEqual(scoreField([4, 4, 4]), [75, 75, 75]);
	});
});
