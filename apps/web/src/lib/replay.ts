import type { Outputs } from "./types";

export type ReplayMeta = Outputs["replay"]["meta"];
export type ReplayDriver = ReplayMeta["drivers"][number];
type Frames = Outputs["replay"]["frames"];

/** Largest index i with arr[i*stride] <= v (or -1). */
function searchTriples(arr: number[], v: number) {
	let lo = 0;
	let hi = arr.length / 3 - 1;
	let ans = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (arr[mid * 3]! <= v) {
			ans = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return ans;
}

function searchPairs<T extends readonly [number, ...unknown[]]>(
	arr: readonly T[],
	t: number,
) {
	let lo = 0;
	let hi = arr.length - 1;
	let ans = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (arr[mid]![0] <= t) {
			ans = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return ans;
}

/** Laps are [lapNumber, startTime, duration]: search on the start time. */
function searchLaps(
	arr: readonly (readonly [number, number, number | null])[],
	t: number,
) {
	let ans = -1;
	let lo = 0;
	let hi = arr.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (arr[mid]![1] <= t) {
			ans = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return ans;
}

/**
 * Car positions are streamed in fixed windows (see replay.frames). This store
 * keeps the windows that have arrived and interpolates positions from them.
 */
export class FrameStore {
	windows = new Map<number, Frames["cars"]>();
	pending = new Set<number>();

	constructor(readonly window: number) {}

	windowFor(t: number) {
		return Math.max(0, Math.floor(t / this.window) * this.window);
	}

	has(t: number) {
		return this.windows.has(this.windowFor(t));
	}

	add(f: Frames) {
		this.windows.set(f.offset, f.cars);
		this.pending.delete(f.offset);
	}

	/** Interpolated raw (x, y) at session time t (seconds), or null if off track/unknown. */
	position(driver: number, t: number): [number, number] | null {
		const cars = this.windows.get(this.windowFor(t));
		const arr = cars?.[driver];
		if (!arr || arr.length < 3) return null;
		const ds = t * 10;
		const i = searchTriples(arr, ds);
		if (i < 0) return [arr[1]!, arr[2]!];
		const j = Math.min(i + 1, arr.length / 3 - 1);
		const t0 = arr[i * 3]!;
		const t1 = arr[j * 3]!;
		// data gap > 5 s: car stopped / in garage
		if (ds - t0 > 50) return null;
		const f = t1 === t0 ? 0 : Math.min(1, (ds - t0) / (t1 - t0));
		// Cubic Hermite through the samples, with Catmull-Rom tangents that
		// respect the uneven sample times: the car follows a smooth line through
		// every real point instead of cutting corners between them. Across a
		// data gap the neighbour is not used, so nothing is extrapolated.
		const n = arr.length / 3;
		const h = i > 0 && t0 - arr[(i - 1) * 3]! < 20 ? i - 1 : i;
		const k = j + 1 < n && arr[(j + 1) * 3]! - t1 < 20 ? j + 1 : j;
		const th = arr[h * 3]!;
		const tk = arr[k * 3]!;
		const span = t1 - t0;
		const f2 = f * f;
		const f3 = f2 * f;
		const out: [number, number] = [0, 0];
		for (let c = 1; c <= 2; c++) {
			const p0 = arr[i * 3 + c]!;
			const p1 = arr[j * 3 + c]!;
			const m0 = t1 === th ? 0 : ((p1 - arr[h * 3 + c]!) / (t1 - th)) * span;
			const m1 = tk === t0 ? 0 : ((arr[k * 3 + c]! - p0) / (tk - t0)) * span;
			out[c - 1] =
				(2 * f3 - 3 * f2 + 1) * p0 +
				(f3 - 2 * f2 + f) * m0 +
				(-2 * f3 + 3 * f2) * p1 +
				(f3 - f2) * m1;
		}
		return out;
	}
}

export type BoardRow = {
	number: number;
	code: string;
	colour: string;
	team: string;
	position: number;
	gap: number | string | null;
	interval: number | string | null;
	lap: number;
	compound: string;
	tyreAge: number;
	inPit: boolean;
	pitStops: number;
	/** retired by this point of the race (DNF / DNS / DSQ) */
	out: string | null;
};

/** retired (DNF/DNS/DSQ) by session time t: off the board and, once stopped, off the track */
export const isOut = (d: ReplayDriver, t: number) =>
	d.retiredAt !== null && t >= d.retiredAt;

export type Overtake = ReplayMeta["overtakes"][number];

/** passes between from and to (session seconds), oldest first */
export function overtakesBetween(meta: ReplayMeta, from: number, to: number) {
	const list = meta.overtakes;
	let lo = 0;
	let hi = list.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (list[mid]!.t < from) lo = mid + 1;
		else hi = mid;
	}
	const out: Overtake[] = [];
	for (let i = lo; i < list.length && list[i]!.t <= to; i++) out.push(list[i]!);
	return out;
}

export function leaderboard(meta: ReplayMeta, t: number): BoardRow[] {
	const rows = meta.drivers.map((d) => {
		const pi = searchPairs(d.positions, t);
		const gi = searchPairs(d.gaps, t);
		const li = searchLaps(d.laps, t);
		const lap = li >= 0 ? d.laps[li]![0] : 0;
		const stint =
			d.stints.find((s) => lap >= s.from && lap <= s.to) ?? d.stints[0];
		const pitsDone = d.pits.filter((p) => p.t <= t);
		const inPit = d.pits.some((p) => t >= p.t - 8 && t <= p.t + 22);
		const out = isOut(d, t) ? (d.status ?? "OUT") : null;
		return {
			number: d.number,
			code: d.code,
			colour: d.colour,
			team: d.team,
			position: pi >= 0 ? d.positions[pi]![1] : 99,
			gap: gi >= 0 ? d.gaps[gi]![1] : null,
			interval: gi >= 0 ? d.gaps[gi]![2] : null,
			lap,
			compound: stint?.compound ?? "UNKNOWN",
			tyreAge: stint ? Math.max(0, lap - stint.from) : 0,
			inPit,
			pitStops: pitsDone.length,
			out,
		};
	});
	// retired cars drop to the bottom, in the order they retired (last out first)
	const retiredAt = new Map(
		meta.drivers.map((d) => [d.number, d.retiredAt ?? 0]),
	);
	rows.sort((a, b) =>
		a.out || b.out
			? a.out && b.out
				? (retiredAt.get(b.number) ?? 0) - (retiredAt.get(a.number) ?? 0)
				: a.out
					? 1
					: -1
			: a.position - b.position,
	);
	// OpenF1 can lag a few seconds behind a retirement (P19 then P21):
	// number the cars still running in order, as the classification does
	let p = 0;
	for (const r of rows) if (!r.out && r.position < 99) r.position = ++p;
	return rows;
}

export function currentLap(meta: ReplayMeta, t: number) {
	let lap = 0;
	for (const d of meta.drivers) {
		const i = searchLaps(d.laps, t);
		if (i >= 0) lap = Math.max(lap, d.laps[i]![0]);
	}
	return lap;
}

/** Neutralisation periods for the timeline (SC, VSC, red flag). */
export function neutralPeriods(meta: ReplayMeta) {
	const out: { from: number; to: number; kind: "SC" | "VSC" | "RED" }[] = [];
	let open: { from: number; kind: "SC" | "VSC" | "RED" } | null = null;
	for (const m of meta.raceControl) {
		const text = m.message.toUpperCase();
		const kind = text.includes("VIRTUAL SAFETY CAR DEPLOYED")
			? "VSC"
			: text.includes("SAFETY CAR DEPLOYED")
				? "SC"
				: m.flag === "RED"
					? "RED"
					: null;
		if (kind && !open) open = { from: m.t, kind };
		const ends =
			text.includes("SAFETY CAR IN THIS LAP") ||
			text.includes("VSC ENDING") ||
			text.includes("SAFETY CAR ENDING") ||
			(m.flag === "GREEN" && open?.kind === "RED");
		if (ends && open) {
			out.push({ ...open, to: m.t + (open.kind === "SC" ? 60 : 10) });
			open = null;
		}
	}
	if (open) out.push({ ...open, to: open.from + 300 });
	return out;
}
