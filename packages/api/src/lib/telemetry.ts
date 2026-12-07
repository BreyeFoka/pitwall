/**
 * Telemetry math: turns OpenF1's time-stamped samples (~3.7 Hz) into
 * distance-based lap traces that can be overlaid, diffed and profiled.
 */
import type { CarSample, LocationSample } from "./openf1";

export type TracePoint = {
	t: number; // seconds since lap start
	d: number; // metres since lap start
	speed: number;
	throttle: number;
	brake: number;
	gear: number;
	rpm: number;
	drs: boolean;
	x: number | null;
	y: number | null;
};

export type Trace = { points: TracePoint[]; length: number; duration: number };

const ms = (iso: string) => new Date(iso).getTime();

/** OpenF1 encodes DRS as 0..14; 10, 12 and 14 mean the flap is open. */
export const drsOpen = (v: number) => v >= 10;

function interpLocation(
	loc: LocationSample[],
	time: number,
	cursor: { i: number },
) {
	if (loc.length === 0) return { x: null, y: null };
	while (cursor.i < loc.length - 2 && ms(loc[cursor.i + 1]!.date) < time)
		cursor.i++;
	const a = loc[cursor.i]!;
	const b = loc[Math.min(cursor.i + 1, loc.length - 1)]!;
	const ta = ms(a.date);
	const tb = ms(b.date);
	const f = tb === ta ? 0 : Math.min(1, Math.max(0, (time - ta) / (tb - ta)));
	return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

export function buildTrace(
	car: CarSample[],
	loc: LocationSample[],
	lapStartIso: string,
	lapDuration: number,
): Trace {
	const start = ms(lapStartIso);
	const end = start + lapDuration * 1000;
	const samples = car
		.filter((s) => {
			const t = ms(s.date);
			return t >= start - 300 && t <= end + 300;
		})
		.sort((a, b) => ms(a.date) - ms(b.date));
	const locSorted = [...loc]
		.sort((a, b) => ms(a.date) - ms(b.date))
		.filter((l) => l.x !== 0 || l.y !== 0);

	const points: TracePoint[] = [];
	let d = 0;
	const cursor = { i: 0 };
	for (let i = 0; i < samples.length; i++) {
		const s = samples[i]!;
		const t = (ms(s.date) - start) / 1000;
		if (i > 0) {
			const prev = points[i - 1]!;
			const dt = t - prev.t;
			d += (((prev.speed + s.speed) / 2) * dt) / 3.6;
		}
		const { x, y } = interpLocation(locSorted, ms(s.date), cursor);
		points.push({
			t,
			d,
			speed: s.speed,
			throttle: Math.min(100, s.throttle),
			brake: s.brake > 0 ? 1 : 0,
			gear: s.n_gear,
			rpm: s.rpm,
			drs: drsOpen(s.drs),
			x,
			y,
		});
	}
	// shift so the trace starts at d=0, t=0 (first sample can be slightly before the line)
	const first = points[0];
	if (first) {
		const t0 = first.t;
		const d0 = first.d;
		for (const p of points) {
			p.t -= t0;
			p.d -= d0;
		}
	}
	// sample timestamps drift a little from official timing: anchor the trace
	// so it ends exactly on the official lap time (keeps deltas honest)
	const lastT = points.at(-1)?.t ?? 0;
	if (lastT > 0 && lapDuration > 0) {
		const k = lapDuration / lastT;
		for (const p of points) p.t *= k;
	}
	const last = points.at(-1);
	return { points, length: last?.d ?? 0, duration: last?.t ?? 0 };
}

function lerp(a: number, b: number, f: number) {
	return a + (b - a) * f;
}

/** Sample a trace at the given distances (distances in the trace's own scale). */
export function resample(trace: Trace, distances: number[]): TracePoint[] {
	const pts = trace.points;
	const out: TracePoint[] = [];
	let j = 0;
	for (const d of distances) {
		while (j < pts.length - 2 && pts[j + 1]!.d < d) j++;
		const a = pts[j]!;
		const b = pts[Math.min(j + 1, pts.length - 1)]!;
		const span = b.d - a.d;
		const f = span <= 0 ? 0 : Math.min(1, Math.max(0, (d - a.d) / span));
		const nearest = f < 0.5 ? a : b;
		out.push({
			t: lerp(a.t, b.t, f),
			d,
			speed: lerp(a.speed, b.speed, f),
			throttle: lerp(a.throttle, b.throttle, f),
			brake: nearest.brake,
			gear: nearest.gear,
			rpm: lerp(a.rpm, b.rpm, f),
			drs: nearest.drs,
			x: a.x === null || b.x === null ? null : lerp(a.x, b.x, f),
			y: a.y === null || b.y === null ? null : lerp(a.y, b.y, f),
		});
	}
	return out;
}

export const linspace = (from: number, to: number, n: number) =>
	Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));

export type Corner = {
	number: number;
	letter?: string;
	x: number;
	y: number;
	angle: number;
};

export type CornerStat = {
	corner: string;
	distance: number;
	entrySpeed: number;
	minSpeed: number;
	exitSpeed: number;
	gear: number;
	brakePoint: number | null; // metres before the apex where braking started
	timeInCorner: number; // seconds from -100m to +100m
};

/** Locate each official corner on the trace by nearest x/y point. */
export function cornerDistances(trace: TracePoint[], corners: Corner[]) {
	const withPos = trace.filter((p) => p.x !== null && p.y !== null);
	if (withPos.length === 0) return [];
	return corners.map((c) => {
		let best = withPos[0]!;
		let bestDist = Number.POSITIVE_INFINITY;
		for (const p of withPos) {
			const dd = (p.x! - c.x) ** 2 + (p.y! - c.y) ** 2;
			if (dd < bestDist) {
				bestDist = dd;
				best = p;
			}
		}
		return { label: `T${c.number}${c.letter ?? ""}`, d: best.d };
	});
}

export function cornerStats(
	grid: TracePoint[],
	cornerAt: { label: string; d: number }[],
): CornerStat[] {
	const at = (d: number) => {
		let best = grid[0]!;
		for (const p of grid)
			if (Math.abs(p.d - d) < Math.abs(best.d - d)) best = p;
		return best;
	};
	return cornerAt.map(({ label, d }) => {
		const window = grid.filter((p) => p.d >= d - 80 && p.d <= d + 80);
		const apex = window.reduce(
			(m, p) => (p.speed < m.speed ? p : m),
			window[0] ?? at(d),
		);
		const entry = at(apex.d - 120);
		const exit = at(apex.d + 120);
		// walk backwards from the apex to find where braking began
		let brakePoint: number | null = null;
		const before = grid
			.filter((p) => p.d <= apex.d && p.d >= apex.d - 400)
			.reverse();
		let seenBrake = false;
		for (const p of before) {
			if (p.brake) seenBrake = true;
			else if (seenBrake) {
				brakePoint = Math.round(apex.d - p.d);
				break;
			}
		}
		const tIn = at(apex.d - 100).t;
		const tOut = at(apex.d + 100).t;
		return {
			corner: label,
			distance: Math.round(apex.d),
			entrySpeed: Math.round(entry.speed),
			minSpeed: Math.round(apex.speed),
			exitSpeed: Math.round(exit.speed),
			gear: apex.gear,
			brakePoint,
			timeInCorner: +(tOut - tIn).toFixed(3),
		};
	});
}

/** Local speed minima = corners, when no official corner map is available. */
export function detectApexes(grid: TracePoint[]) {
	const apexes: TracePoint[] = [];
	const span = 150; // metres either side
	for (let i = 1; i < grid.length - 1; i++) {
		const p = grid[i]!;
		if (p.speed > 290) continue;
		const win = grid.filter((q) => Math.abs(q.d - p.d) <= span);
		const minInWin = win.reduce(
			(m, q) => Math.min(m, q.speed),
			Number.POSITIVE_INFINITY,
		);
		if (p.speed !== minInWin) continue;
		const left = win
			.filter((q) => q.d < p.d)
			.reduce((m, q) => Math.max(m, q.speed), 0);
		const right = win
			.filter((q) => q.d > p.d)
			.reduce((m, q) => Math.max(m, q.speed), 0);
		// fast sweeps only scrub a little speed, slow hairpins a lot
		const need = p.speed > 200 ? 6 : p.speed > 140 ? 12 : 20;
		if (left - p.speed < need || right - p.speed < need * 0.75) continue;
		if (apexes.at(-1) && p.d - apexes.at(-1)!.d < 120) continue;
		apexes.push(p);
	}
	return apexes;
}

export type CarMetrics = {
	topSpeed: number;
	avgSpeed: number;
	fullThrottlePct: number;
	brakingPct: number;
	lowSpeedApex: number | null; // mean apex speed in corners < 130 km/h
	mediumSpeedApex: number | null; // 130-210
	highSpeedApex: number | null; // > 210
	traction: number | null; // mean km/h gained in the 2 s after slow apexes
	braking: number | null; // mean peak deceleration in g over the biggest stops
	gearShifts: number;
	maxRpm: number;
	drsGain: number | null; // mean speed with DRS open minus closed on straights
};

const mean = (xs: number[]) =>
	xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

export function carMetrics(trace: Trace): CarMetrics {
	const pts = trace.points;
	let throttleT = 0;
	let brakeT = 0;
	let shifts = 0;
	for (let i = 1; i < pts.length; i++) {
		const dt = pts[i]!.t - pts[i - 1]!.t;
		if (pts[i]!.throttle >= 98) throttleT += dt;
		if (pts[i]!.brake) brakeT += dt;
		if (pts[i]!.gear !== pts[i - 1]!.gear) shifts++;
	}

	const grid = resample(
		trace,
		linspace(0, trace.length, Math.max(200, Math.round(trace.length / 10))),
	);
	const apexes = detectApexes(grid);
	const low = apexes.filter((a) => a.speed < 130).map((a) => a.speed);
	const med = apexes
		.filter((a) => a.speed >= 130 && a.speed < 210)
		.map((a) => a.speed);
	const high = apexes.filter((a) => a.speed >= 210).map((a) => a.speed);

	const traction = mean(
		apexes
			.filter((a) => a.speed < 150)
			.map((a) => {
				const later = pts.filter((p) => p.t > a.t && p.t <= a.t + 2);
				const top = later.reduce((m, p) => Math.max(m, p.speed), a.speed);
				return top - a.speed;
			}),
	);

	// deceleration (g) between raw samples, keep the strongest stop per braking zone
	const decels: number[] = [];
	let zonePeak = 0;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1]!;
		const b = pts[i]!;
		const dt = b.t - a.t;
		if (dt <= 0.05) continue;
		const g = (a.speed - b.speed) / 3.6 / dt / 9.81;
		if (b.brake && g > 0) zonePeak = Math.max(zonePeak, g);
		else if (!b.brake && zonePeak > 0) {
			decels.push(zonePeak);
			zonePeak = 0;
		}
	}
	const topStops = decels.sort((a, b) => b - a).slice(0, 5);

	const fast = pts.filter((p) => p.throttle >= 98 && p.speed > 250);
	const open = fast.filter((p) => p.drs).map((p) => p.speed);
	const closed = fast.filter((p) => !p.drs).map((p) => p.speed);
	const openMean = mean(open);
	const closedMean = mean(closed);

	return {
		topSpeed: pts.reduce((m, p) => Math.max(m, p.speed), 0),
		avgSpeed: trace.duration > 0 ? (trace.length / trace.duration) * 3.6 : 0,
		fullThrottlePct:
			trace.duration > 0 ? (throttleT / trace.duration) * 100 : 0,
		brakingPct: trace.duration > 0 ? (brakeT / trace.duration) * 100 : 0,
		lowSpeedApex: mean(low),
		mediumSpeedApex: mean(med),
		highSpeedApex: mean(high),
		traction,
		braking: mean(topStops),
		gearShifts: shifts,
		maxRpm: pts.reduce((m, p) => Math.max(m, p.rpm), 0),
		drsGain:
			openMean !== null && closedMean !== null && open.length > 5
				? openMean - closedMean
				: null,
	};
}

/** Min-max scale to 0..100 across a field of cars (null stays null). */
export function scoreField(values: (number | null)[], higherIsBetter = true) {
	const real = values.filter(
		(v): v is number => v !== null && Number.isFinite(v),
	);
	const min = Math.min(...real);
	const max = Math.max(...real);
	return values.map((v) => {
		if (v === null || !Number.isFinite(v)) return null;
		if (max === min) return 75;
		const f = (v - min) / (max - min);
		return Math.round(35 + 65 * (higherIsBetter ? f : 1 - f));
	});
}
