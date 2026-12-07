import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { publicProcedure, router } from "../index";
import { circuitInfo } from "../lib/circuit";
import { openf1 } from "../lib/openf1";
import {
	buildTrace,
	cornerDistances,
	cornerStats,
	linspace,
	resample,
	type Trace,
	type TracePoint,
} from "../lib/telemetry";
import { fastestLap, hex, lapWindow } from "../lib/util";

const GRID_POINTS = 700;
const MINI_SECTORS = 25;

export const telemetryRouter = router({
	/**
	 * Overlay up to three laps on a shared distance axis: speed, throttle,
	 * brake, gear, RPM, DRS, running time delta, mini-sector dominance and
	 * per-corner entry/apex/exit speeds.
	 */
	compare: publicProcedure
		.input(
			z.object({
				sessionKey: z.number().int(),
				laps: z
					.array(
						z.object({
							driver: z.number().int(),
							lap: z.number().int().optional(),
						}),
					)
					.min(1)
					.max(3),
			}),
		)
		.query(async ({ ctx, input }) => {
			const session = await openf1.session(ctx, input.sessionKey);
			const [laps, drivers, circuit] = await Promise.all([
				openf1.laps(ctx, session),
				openf1.drivers(ctx, session),
				circuitInfo(ctx, session.circuit_key, session.year),
			]);

			const picked = input.laps.map(({ driver, lap }) => {
				const l =
					lap !== undefined
						? laps.find(
								(x) => x.driver_number === driver && x.lap_number === lap,
							)
						: fastestLap(laps, driver);
				if (!l?.date_start || !l.lap_duration) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `No timed lap ${lap ?? "(fastest)"} for car ${driver}`,
					});
				}
				return l;
			});

			// sequential on purpose: OpenF1 is rate limited and the limiter queues anyway
			const traces: Trace[] = [];
			for (const l of picked) {
				const { from, to } = lapWindow(l);
				const car = await openf1.carData(
					ctx,
					session,
					l.driver_number,
					from,
					to,
				);
				const loc = await openf1.location(
					ctx,
					session,
					from,
					to,
					l.driver_number,
				);
				traces.push(buildTrace(car, loc, l.date_start!, l.lap_duration!));
			}

			const ref = traces[0]!;
			if (ref.points.length < 20) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Telemetry not available for this lap yet.",
				});
			}
			const refLen = ref.length;
			const grid = linspace(0, refLen, GRID_POINTS);

			// each lap is stretched onto the reference distance so corners line up
			const sampled: TracePoint[][] = traces.map((tr) =>
				resample(
					tr,
					grid.map((d) => (d * tr.length) / refLen),
				).map((p, i) => ({ ...p, d: grid[i]! })),
			);

			const cornerAt = circuit
				? cornerDistances(sampled[0]!, circuit.corners)
				: [];

			const miniLen = refLen / MINI_SECTORS;
			const minisectors = Array.from({ length: MINI_SECTORS }, (_, i) => {
				const from = i * miniLen;
				const to = (i + 1) * miniLen;
				const times = sampled.map((s) => {
					const a = s.find((p) => p.d >= from) ?? s[0]!;
					const b = s.find((p) => p.d >= to - 1e-6) ?? s.at(-1)!;
					return b.t - a.t;
				});
				const best = times.indexOf(Math.min(...times));
				return { index: i, from, to, fastest: best, times };
			});

			return {
				session: {
					key: session.session_key,
					name: session.session_name,
					circuit: session.circuit_short_name,
				},
				lapLength: Math.round(refLen),
				rotation: circuit?.rotation ?? 0,
				corners: cornerAt.map((c) => ({ label: c.label, d: Math.round(c.d) })),
				drivers: picked.map((l, i) => {
					const d = drivers.find((x) => x.driver_number === l.driver_number);
					const own = sampled[i]!;
					return {
						number: l.driver_number,
						code: d?.name_acronym ?? `#${l.driver_number}`,
						team: d?.team_name ?? "",
						colour: hex(d?.team_colour),
						lap: l.lap_number,
						lapTime: l.lap_duration,
						sectors: [
							l.duration_sector_1,
							l.duration_sector_2,
							l.duration_sector_3,
						],
						speedTrap: l.st_speed,
						rawSamples: traces[i]!.points.length,
						corners: cornerStats(own, cornerAt),
					};
				}),
				channels: grid.map((d, gi) => {
					const row: Record<string, number | boolean | null> = {
						d: Math.round(d),
					};
					sampled.forEach((s, di) => {
						const p = s[gi]!;
						row[`speed${di}`] = Math.round(p.speed);
						row[`throttle${di}`] = Math.round(p.throttle);
						row[`brake${di}`] = p.brake;
						row[`gear${di}`] = p.gear;
						row[`rpm${di}`] = Math.round(p.rpm);
						row[`drs${di}`] = p.drs;
						row[`delta${di}`] = +(p.t - sampled[0]![gi]!.t).toFixed(3);
					});
					return row;
				}),
				track: sampled[0]!
					.filter((p) => p.x !== null)
					.map((p, i) => ({
						x: p.x!,
						y: p.y!,
						d: p.d,
						sector: Math.min(MINI_SECTORS - 1, Math.floor(p.d / miniLen)),
						speed: Math.round(p.speed),
						gear: p.gear,
						i,
					})),
				minisectors,
			};
		}),
});
