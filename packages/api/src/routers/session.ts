import { z } from "zod";

import { publicProcedure, router } from "../index";
import { circuitInfo } from "../lib/circuit";
import { openf1 } from "../lib/openf1";
import { fastestLap, hex } from "../lib/util";

const sessionInput = z.object({ sessionKey: z.number().int() });

export const sessionRouter = router({
	overview: publicProcedure
		.input(sessionInput)
		.query(async ({ ctx, input }) => {
			const session = await openf1.session(ctx, input.sessionKey);
			const [
				drivers,
				results,
				laps,
				stints,
				pits,
				weatherRaw,
				raceControl,
				circuit,
				meetings,
			] = await Promise.all([
				openf1.drivers(ctx, session),
				openf1.results(ctx, session),
				openf1.laps(ctx, session),
				openf1.stints(ctx, session),
				openf1.pits(ctx, session),
				openf1.weather(ctx, session),
				openf1.raceControl(ctx, session),
				circuitInfo(ctx, session.circuit_key, session.year),
				openf1.meetings(ctx, session.year),
			]);
			const meeting = meetings.find(
				(m) => m.meeting_key === session.meeting_key,
			);
			// the feed occasionally reports 0 °C placeholders; drop them
			const weather = weatherRaw.filter(
				(w) => w.track_temperature > 0 && w.air_temperature > 0,
			);

			const sessionBest = laps.reduce<number | null>(
				(m, l) =>
					l.lap_duration &&
					!l.is_pit_out_lap &&
					(m === null || l.lap_duration < m)
						? l.lap_duration
						: m,
				null,
			);

			const entries = drivers.map((d) => {
				const res = results.find((r) => r.driver_number === d.driver_number);
				const best = fastestLap(laps, d.driver_number);
				const own = laps.filter((l) => l.driver_number === d.driver_number);
				const maxTrap = own.reduce((m, l) => Math.max(m, l.st_speed ?? 0), 0);
				return {
					number: d.driver_number,
					code: d.name_acronym,
					name: d.full_name,
					team: d.team_name ?? "",
					colour: hex(d.team_colour),
					headshot: d.headshot_url,
					position: res?.position ?? null,
					status: res?.dsq ? "DSQ" : res?.dns ? "DNS" : res?.dnf ? "DNF" : null,
					laps: res?.number_of_laps ?? own.length,
					points: res?.points ?? null,
					gap: res?.gap_to_leader ?? null,
					duration: res?.duration ?? null,
					bestLap: best?.lap_duration ?? null,
					bestLapNumber: best?.lap_number ?? null,
					bestS1: best?.duration_sector_1 ?? null,
					bestS2: best?.duration_sector_2 ?? null,
					bestS3: best?.duration_sector_3 ?? null,
					topSpeed: maxTrap || null,
					pitStops: pits.filter((p) => p.driver_number === d.driver_number)
						.length,
					stints: stints
						.filter((s) => s.driver_number === d.driver_number)
						.sort((a, b) => a.stint_number - b.stint_number)
						.map((s) => ({
							stint: s.stint_number,
							compound: s.compound ?? "UNKNOWN",
							from: s.lap_start,
							to: s.lap_end,
							ageAtStart: s.tyre_age_at_start ?? 0,
						})),
				};
			});
			entries.sort((a, b) => {
				const pa = a.position ?? 99;
				const pb = b.position ?? 99;
				if (pa !== pb) return pa - pb;
				return (a.bestLap ?? 999) - (b.bestLap ?? 999);
			});

			const temps = weather.map((w) => w.track_temperature);
			const air = weather.map((w) => w.air_temperature);
			const totalLaps = laps.reduce((m, l) => Math.max(m, l.lap_number), 0);

			// theoretical best = sum of each driver's best sectors
			const idealLaps = entries
				.map((e) => {
					const own = laps.filter(
						(l) => l.driver_number === e.number && !l.is_pit_out_lap,
					);
					const bs = (
						k: "duration_sector_1" | "duration_sector_2" | "duration_sector_3",
					) =>
						own.reduce<number | null>(
							(m, l) => (l[k] && (m === null || l[k]! < m) ? l[k] : m),
							null,
						);
					const s1 = bs("duration_sector_1");
					const s2 = bs("duration_sector_2");
					const s3 = bs("duration_sector_3");
					return {
						number: e.number,
						ideal: s1 && s2 && s3 ? s1 + s2 + s3 : null,
					};
				})
				.filter((x) => x.ideal !== null);

			return {
				session: {
					key: session.session_key,
					name: session.session_name,
					type: session.session_type,
					start: session.date_start,
					end: session.date_end,
					year: session.year,
					circuit: session.circuit_short_name,
					circuitKey: session.circuit_key,
					country: session.country_name,
					location: session.location,
					meetingName: meeting?.meeting_name ?? session.location,
					flag: meeting?.country_flag ?? null,
					totalLaps,
					sessionBest,
				},
				entries: entries.map((e) => ({
					...e,
					idealLap: idealLaps.find((i) => i.number === e.number)?.ideal ?? null,
				})),
				weather: {
					samples: weather.map((w) => ({
						t: w.date,
						track: w.track_temperature,
						air: w.air_temperature,
						humidity: w.humidity,
						wind: w.wind_speed,
						rain: w.rainfall > 0,
					})),
					trackMin: temps.length ? Math.min(...temps) : null,
					trackMax: temps.length ? Math.max(...temps) : null,
					airMin: air.length ? Math.min(...air) : null,
					airMax: air.length ? Math.max(...air) : null,
					rain: weather.some((w) => w.rainfall > 0),
				},
				raceControl: raceControl
					.filter((r) => r.category !== "Other" || r.flag)
					.map((r) => ({
						t: r.date,
						lap: r.lap_number,
						category: r.category,
						flag: r.flag,
						message: r.message,
						driver: r.driver_number,
					})),
				pits: pits.map((p) => ({
					driver: p.driver_number,
					lap: p.lap_number,
					lane: p.lane_duration ?? p.pit_duration,
					stop: p.stop_duration ?? null,
				})),
				circuit,
			};
		}),

	laps: publicProcedure.input(sessionInput).query(async ({ ctx, input }) => {
		const session = await openf1.session(ctx, input.sessionKey);
		const [laps, stints, drivers] = await Promise.all([
			openf1.laps(ctx, session),
			openf1.stints(ctx, session),
			openf1.drivers(ctx, session),
		]);
		return drivers.map((d) => {
			const own = laps
				.filter((l) => l.driver_number === d.driver_number)
				.sort((a, b) => a.lap_number - b.lap_number);
			const st = stints.filter((s) => s.driver_number === d.driver_number);
			return {
				number: d.driver_number,
				code: d.name_acronym,
				team: d.team_name ?? "",
				colour: hex(d.team_colour),
				laps: own.map((l) => {
					const stint = st.find(
						(s) => l.lap_number >= s.lap_start && l.lap_number <= s.lap_end,
					);
					return {
						lap: l.lap_number,
						time: l.lap_duration,
						s1: l.duration_sector_1,
						s2: l.duration_sector_2,
						s3: l.duration_sector_3,
						trap: l.st_speed,
						i1: l.i1_speed,
						i2: l.i2_speed,
						pitOut: l.is_pit_out_lap,
						compound: stint?.compound ?? null,
						tyreAge: stint
							? l.lap_number - stint.lap_start + (stint.tyre_age_at_start ?? 0)
							: null,
						start: l.date_start,
					};
				}),
			};
		});
	}),
});
