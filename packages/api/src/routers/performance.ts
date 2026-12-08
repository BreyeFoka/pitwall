import { z } from "zod";

import { publicProcedure, router } from "../index";
import { jolpica, parseLapTime } from "../lib/jolpica";
import { openf1 } from "../lib/openf1";
import {
	buildTrace,
	type CarMetrics,
	carMetrics,
	scoreField,
} from "../lib/telemetry";
import { fastestLap, hex, lapWindow, teamKey } from "../lib/util";

export const performanceRouter = router({
	/**
	 * "Car DNA": for every team, take its quickest lap of the session and
	 * extract what the car is good at: straight-line speed, slow/medium/fast
	 * corner apex speeds, traction, braking, throttle application, DRS gain.
	 */
	carProfile: publicProcedure
		.input(z.object({ sessionKey: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const session = await openf1.session(ctx, input.sessionKey);
			const [laps, drivers] = await Promise.all([
				openf1.laps(ctx, session),
				openf1.drivers(ctx, session),
			]);

			// best driver per team
			const bestByTeam = new Map<
				string,
				{ driver: number; lap: NonNullable<ReturnType<typeof fastestLap>> }
			>();
			for (const d of drivers) {
				const lap = fastestLap(laps, d.driver_number);
				if (!lap) continue;
				const team = d.team_name ?? `#${d.driver_number}`;
				const cur = bestByTeam.get(team);
				if (!cur || (lap.lap_duration ?? 999) < (cur.lap.lap_duration ?? 999)) {
					bestByTeam.set(team, { driver: d.driver_number, lap });
				}
			}

			const rows: {
				team: string;
				colour: string;
				driver: string;
				driverNumber: number;
				lap: number;
				lapTime: number;
				speedTrap: number | null;
				metrics: CarMetrics;
			}[] = [];
			for (const [team, { driver, lap }] of bestByTeam) {
				const { from, to } = lapWindow(lap);
				const car = await openf1.carData(ctx, session, driver, from, to);
				const trace = buildTrace(car, [], lap.date_start!, lap.lap_duration!);
				if (trace.points.length < 30) continue;
				const d = drivers.find((x) => x.driver_number === driver);
				const teamLaps = laps.filter((l) =>
					drivers.some(
						(x) => x.driver_number === l.driver_number && x.team_name === team,
					),
				);
				const trap = teamLaps.reduce((m, l) => Math.max(m, l.st_speed ?? 0), 0);
				rows.push({
					team,
					colour: hex(d?.team_colour),
					driver: d?.name_acronym ?? `#${driver}`,
					driverNumber: driver,
					lap: lap.lap_number,
					lapTime: lap.lap_duration!,
					speedTrap: trap || null,
					metrics: carMetrics(trace),
				});
			}

			const best = Math.min(...rows.map((r) => r.lapTime));
			const col = <K extends keyof CarMetrics>(k: K) =>
				rows.map((r) => r.metrics[k] as number | null);

			const scores = {
				topSpeed: scoreField(
					rows.map((r) => r.speedTrap ?? r.metrics.topSpeed),
				),
				lowSpeed: scoreField(col("lowSpeedApex")),
				mediumSpeed: scoreField(col("mediumSpeedApex")),
				highSpeed: scoreField(col("highSpeedApex")),
				traction: scoreField(col("traction")),
				braking: scoreField(col("braking")),
			};

			return {
				session: {
					key: session.session_key,
					name: session.session_name,
					circuit: session.circuit_short_name,
				},
				teams: rows
					.map((r, i) => ({
						...r,
						gap: +(r.lapTime - best).toFixed(3),
						gapPct: +(((r.lapTime - best) / best) * 100).toFixed(3),
						scores: {
							topSpeed: scores.topSpeed[i] ?? null,
							lowSpeed: scores.lowSpeed[i] ?? null,
							mediumSpeed: scores.mediumSpeed[i] ?? null,
							highSpeed: scores.highSpeed[i] ?? null,
							traction: scores.traction[i] ?? null,
							braking: scores.braking[i] ?? null,
						},
					}))
					.sort((a, b) => a.lapTime - b.lapTime),
			};
		}),

	/**
	 * Development race: each constructor's best qualifying lap per round as a
	 * percentage gap to pole. A falling line = the car is getting faster
	 * relative to the field.
	 */
	seasonPace: publicProcedure
		.input(z.object({ year: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const races = await jolpica.qualifying(ctx, input.year);
			const sessions = await openf1.sessions(ctx, input.year).catch(() => []);
			const latest = sessions
				.filter((s) => new Date(s.date_end).getTime() < Date.now())
				.sort((a, b) => b.date_start.localeCompare(a.date_start))[0];
			const roster = latest
				? await openf1.drivers(ctx, latest).catch(() => [])
				: [];
			const colourByTeam = new Map(
				roster.map((d) => [teamKey(d.team_name ?? ""), hex(d.team_colour)]),
			);

			const teams = new Map<string, { name: string; colour: string }>();
			const rounds = races.map((race) => {
				const bestByTeam = new Map<string, number>();
				for (const q of race.QualifyingResults) {
					const t = [q.Q3, q.Q2, q.Q1]
						.map(parseLapTime)
						.filter((x): x is number => x !== null);
					if (!t.length) continue;
					const lap = Math.min(...t);
					const id = q.Constructor.constructorId;
					teams.set(id, {
						name: q.Constructor.name,
						colour: colourByTeam.get(teamKey(q.Constructor.name)) ?? "#888888",
					});
					bestByTeam.set(
						id,
						Math.min(lap, bestByTeam.get(id) ?? Number.POSITIVE_INFINITY),
					);
				}
				const pole = Math.min(...bestByTeam.values());
				const row: Record<string, number | string> = {
					round: Number(race.round),
					race: race.raceName.replace(" Grand Prix", ""),
				};
				for (const [id, lap] of bestByTeam) {
					const gapPct = ((lap - pole) / pole) * 100;
					// > 4% is a crash, a wet Q1 or a lap without a time: not car pace
					if (gapPct <= 4) row[id] = +gapPct.toFixed(3);
				}
				return row;
			});

			// season average gap, for ranking
			const avg = [...teams.keys()].map((id) => {
				const vals = rounds
					.map((r) => r[id])
					.filter((v): v is number => typeof v === "number");
				const firstHalf = vals.slice(0, Math.ceil(vals.length / 2));
				const secondHalf = vals.slice(Math.ceil(vals.length / 2));
				const m = (xs: number[]) =>
					xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
				return {
					id,
					...teams.get(id)!,
					average: m(vals),
					trend:
						m(secondHalf) !== null && m(firstHalf) !== null
							? m(secondHalf)! - m(firstHalf)!
							: null,
					poles: vals.filter((v) => v === 0).length,
				};
			});

			return {
				rounds,
				teams: avg.sort((a, b) => (a.average ?? 9) - (b.average ?? 9)),
			};
		}),
});
