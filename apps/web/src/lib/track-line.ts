/**
 * The lap as a closed polyline of evenly spaced samples, for placing cars on
 * a track drawn wider than life.
 *
 * Cars are drawn several times their real size so they can be seen on a
 * 5 km circuit. At true track width they'd sit on top of each other, and a
 * side-by-side battle would look like one car. So the track is drawn wider,
 * and each car's measured distance from the line (from its real position
 * data) is stretched by the same factor: who is on the inside, and by how
 * much, still comes from the data.
 */

/** half the real width of a Grand Prix track, metres (most are 12–16 m wide) */
export const REAL_HALF_WIDTH = 7.5;
/** how much wider than life the track is drawn */
export const WIDEN = 1.6;
export const DRAWN_HALF_WIDTH = REAL_HALF_WIDTH * WIDEN;

/**
 * Stretch a lateral offset. On the track it scales by WIDEN; beyond the edge
 * (run-off, pit lane) the extra distance is kept at true scale, so the pit
 * lane sits just outside the widened track instead of far away from it.
 */
export function widenOffset(d: number) {
	const a = Math.abs(d);
	const w =
		a <= REAL_HALF_WIDTH ? a * WIDEN : DRAWN_HALF_WIDTH + (a - REAL_HALF_WIDTH);
	return Math.sign(d) * w;
}

export type Projection = {
	/** segment index and position along it (0..1) */
	i: number;
	f: number;
	/** signed distance from the line, metres; positive is the left-hand side */
	d: number;
	/** squared distance to the line */
	dist2: number;
};

export class TrackLine {
	readonly n: number;
	readonly x: Float64Array;
	readonly z: Float64Array;
	/** average segment length, metres */
	readonly step: number;

	constructor(points: readonly { x: number; z: number }[]) {
		this.n = points.length;
		this.x = Float64Array.from(points, (p) => p.x);
		this.z = Float64Array.from(points, (p) => p.z);
		let len = 0;
		for (let i = 0; i < this.n; i++) {
			const j = (i + 1) % this.n;
			len += Math.hypot(this.x[j]! - this.x[i]!, this.z[j]! - this.z[i]!);
		}
		this.step = len / Math.max(1, this.n);
	}

	/** metres along the line from a to b, going forward (0 .. one lap) */
	ahead(a: Projection, b: Projection) {
		const segs = (b.i - a.i + this.n) % this.n;
		return (segs + b.f - a.f) * this.step;
	}

	private seg(i: number, x: number, z: number) {
		const j = (i + 1) % this.n;
		const ax = this.x[i]!;
		const az = this.z[i]!;
		const bx = this.x[j]! - ax;
		const bz = this.z[j]! - az;
		const len2 = bx * bx + bz * bz || 1;
		const f = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / len2));
		const px = ax + bx * f;
		const pz = az + bz * f;
		const dist2 = (x - px) ** 2 + (z - pz) ** 2;
		// left-hand normal (-tz, tx), the same side the ribbon is built with
		const len = Math.sqrt(len2);
		const d = ((x - px) * -bz + (z - pz) * bx) / len;
		return { i, f, d, dist2 };
	}

	/**
	 * Nearest point on the line. `hint` is the car's segment last frame: cars
	 * move a few segments per frame, so a local search is enough, with a
	 * full search when the car is new or has jumped (seek, pit exit).
	 */
	project(x: number, z: number, hint = -1): Projection {
		let best: Projection | null = null;
		if (hint >= 0) {
			for (let k = -48; k <= 48; k++) {
				const p = this.seg((hint + k + this.n) % this.n, x, z);
				if (!best || p.dist2 < best.dist2) best = p;
			}
			if (best && best.dist2 < 60 * 60) return best;
		}
		for (let i = 0; i < this.n; i++) {
			const p = this.seg(i, x, z);
			if (!best || p.dist2 < best.dist2) best = p;
		}
		return best!;
	}

	/** point and unit tangent at segment i, fraction f */
	at(i: number, f: number) {
		const j = (i + 1) % this.n;
		const ax = this.x[i]!;
		const az = this.z[i]!;
		const bx = this.x[j]! - ax;
		const bz = this.z[j]! - az;
		const len = Math.hypot(bx, bz) || 1;
		return { x: ax + bx * f, z: az + bz * f, tx: bx / len, tz: bz / len };
	}

	/**
	 * Where a car at lateral offset d (real metres) is drawn on the widened
	 * track, plus `extra` drawn metres to the left.
	 */
	place(p: Projection, extra = 0) {
		const { x, z, tx, tz } = this.at(p.i, p.f);
		const w = widenOffset(p.d) + extra;
		return { x: x - tz * w, z: z + tx * w, tx, tz };
	}
}
