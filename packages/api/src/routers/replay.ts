import { z } from "zod";

import { publicProcedure, router } from "../index";
import { circuitInfo } from "../lib/circuit";
import { openf1 } from "../lib/openf1";
import { hex } from "../lib/util";

export const REPLAY_WINDOW_SEC = 120;

const ms = (iso: string) => new Date(iso).getTime();

export const replayRouter = router({
	/** Everything needed to drive a replay except the car positions themselves. */
	meta: publicProcedure
		.input(z.object({ sessionKey: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const session = await openf1.session(ctx, input.sessionKey);
			const [
				drivers,
				laps,
				positions,
				intervals,
				raceControl,
				pits,
				stints,
				circuit,
				overtakes,
				results,
			] = await Promise.all([
				openf1.drivers(ctx, session),
				openf1.laps(ctx, session),
				openf1.positions(ctx, session),
				openf1.intervals(ctx, session),
				openf1.raceControl(ctx, session),
				openf1.pits(ctx, session),
				openf1.stints(ctx, session),
				circuitInfo(ctx, session.circuit_key, session.year),
				// newer endpoints: a session without them still replays
				openf1.overtakes(ctx, session).catch(() => []),
				openf1.results(ctx, session).catch(() => []),
			]);

			const lapStarts = laps
				.filter((l) => l.date_start)
				.map((l) => ms(l.date_start!));
			const lapEnds = laps
				.filter((l) => l.date_start && l.lap_duration)
				.map((l) => ms(l.date_start!) + l.lap_duration! * 1000);
			const start = lapStarts.length
				? Math.min(...lapStarts) - 5_000
				: ms(session.date_start);
			const end = lapEnds.length
				? Math.max(...lapEnds) + 15_000
				: ms(session.date_end);
			const rel = (iso: string) => Math.round((ms(iso) - start) / 100) / 10; // seconds, 0.1 precision

			const byDriver = <T extends { driver_number: number }>(rows: T[]) => {
				const m = new Map<number, T[]>();
				for (const r of rows) {
					const list = m.get(r.driver_number);
					if (list) list.push(r);
					else m.set(r.driver_number, [r]);
				}
				return m;
			};
			const posBy = byDriver(positions);
			const resultBy = new Map(results.map((r) => [r.driver_number, r]));
			const intBy = byDriver(intervals);
			const lapBy = byDriver(laps);

			return {
				session: {
					key: session.session_key,
					name: session.session_name,
					type: session.session_type,
					circuit: session.circuit_short_name,
					country: session.country_name,
					year: session.year,
				},
				start: new Date(start).toISOString(),
				duration: Math.round((end - start) / 1000),
				window: REPLAY_WINDOW_SEC,
				totalLaps: laps.reduce((m, l) => Math.max(m, l.lap_number), 0),
				circuit: circuit
					? {
							outline: circuit.outline,
							rotation: circuit.rotation,
							corners: circuit.corners,
						}
					: null,
				overtakes: overtakes
					.map((o) => ({
						t: rel(o.date),
						by: o.overtaking_driver_number,
						on: o.overtaken_driver_number,
						position: o.position,
					}))
					.filter((o) => o.t >= 0)
					.sort((a, b) => a.t - b.t),
				drivers: drivers.map((d) => {
					const own = (intBy.get(d.driver_number) ?? []).sort((a, b) =>
						a.date.localeCompare(b.date),
					);
					// thin intervals to one sample every ~5 s
					const gaps: [
						number,
						number | string | null,
						number | string | null,
					][] = [];
					let lastT = -10;
					for (const r of own) {
						const t = rel(r.date);
						if (t - lastT < 5) continue;
						lastT = t;
						gaps.push([t, r.gap_to_leader, r.interval]);
					}
					const ownLaps = (lapBy.get(d.driver_number) ?? [])
						.filter((l) => l.date_start)
						.sort((a, b) => a.lap_number - b.lap_number);
					const result = resultBy.get(d.driver_number);
					const out = !!(result?.dnf || result?.dns || result?.dsq);
					// Retired: from the start of the lap they didn't finish (the
					// car stops somewhere on it), else the end of their last lap
					let retiredAt: number | null = null;
					if (out) {
						const done = result?.number_of_laps ?? ownLaps.length;
						const unfinished = ownLaps.find((l) => l.lap_number === done + 1);
						const last = ownLaps.find((l) => l.lap_number === done);
						if (unfinished?.date_start) retiredAt = rel(unfinished.date_start);
						else if (last?.date_start)
							retiredAt = rel(last.date_start) + (last.lap_duration ?? 0);
						else retiredAt = 0;
					}
					return {
						number: d.driver_number,
						status: result?.dsq
							? ("DSQ" as const)
							: result?.dns
								? ("DNS" as const)
								: result?.dnf
									? ("DNF" as const)
									: null,
						retiredAt,
						code: d.name_acronym,
						name: d.full_name,
						team: d.team_name ?? "",
						colour: hex(d.team_colour),
						headshot: d.headshot_url,
						positions: (posBy.get(d.driver_number) ?? [])
							.sort((a, b) => a.date.localeCompare(b.date))
							.map((p) => [rel(p.date), p.position] as [number, number]),
						laps: ownLaps.map(
							(l) =>
								[l.lap_number, rel(l.date_start!), l.lap_duration] as [
									number,
									number,
									number | null,
								],
						),
						gaps,
						stints: stints
							.filter((s) => s.driver_number === d.driver_number)
							.map((s) => ({
								from: s.lap_start,
								to: s.lap_end,
								compound: s.compound ?? "UNKNOWN",
							})),
						pits: pits
							.filter((p) => p.driver_number === d.driver_number)
							.map((p) => ({
								lap: p.lap_number,
								t: rel(p.date),
								stop: p.stop_duration ?? null,
							})),
					};
				}),
				raceControl: raceControl
					.map((r) => ({
						t: rel(r.date),
						lap: r.lap_number,
						category: r.category,
						flag: r.flag,
						message: r.message,
					}))
					.filter((r) => r.t >= -60),
			};
		}),

	/**
	 * Car positions for a window of the session, compacted to
	 * { [driver]: [t, x, y, t, x, y, ...] } with t in tenths of a second
	 * relative to the session replay start.
	 */
	frames: publicProcedure
		.input(
			z.object({
				sessionKey: z.number().int(),
				start: z.string(),
				offset: z.number(),
			}),
		)
		.query(async ({ ctx, input }) => {
			const session = await openf1.session(ctx, input.sessionKey);
			// snap to window boundaries so the cache is reused across viewers
			const offset = Math.max(
				0,
				Math.floor(input.offset / REPLAY_WINDOW_SEC) * REPLAY_WINDOW_SEC,
			);
			const base = ms(input.start);
			const from = new Date(base + offset * 1000).toISOString();
			const to = new Date(
				base + (offset + REPLAY_WINDOW_SEC) * 1000,
			).toISOString();
			const rows = await openf1.location(ctx, session, from, to);
			const out: Record<number, number[]> = {};
			for (const r of rows) {
				if (r.x === 0 && r.y === 0) continue;
				const arr = out[r.driver_number] ?? [];
				out[r.driver_number] = arr;
				arr.push(Math.round((ms(r.date) - base) / 100), r.x, r.y);
			}
			for (const arr of Object.values(out)) {
				// sort triples by time
				const triples: [number, number, number][] = [];
				for (let i = 0; i < arr.length; i += 3)
					triples.push([arr[i]!, arr[i + 1]!, arr[i + 2]!]);
				triples.sort((a, b) => a[0] - b[0]);
				arr.length = 0;
				for (const t of triples) arr.push(...t);
			}
			return { offset, window: REPLAY_WINDOW_SEC, cars: out };
		}),
});
