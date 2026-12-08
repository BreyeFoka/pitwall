import { z } from "zod";

import { publicProcedure, router } from "../index";
import { jolpica } from "../lib/jolpica";
import { openf1 } from "../lib/openf1";
import { hex, teamKey } from "../lib/util";

const FIRST_OPENF1_SEASON = 2023;

export const calendarRouter = router({
	seasons: publicProcedure.query(() => {
		const now = new Date().getFullYear();
		return Array.from(
			{ length: now - FIRST_OPENF1_SEASON + 1 },
			(_, i) => now - i,
		);
	}),

	meetings: publicProcedure
		.input(z.object({ year: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const [meetings, sessions] = await Promise.all([
				openf1.meetings(ctx, input.year),
				openf1.sessions(ctx, input.year),
			]);
			const now = Date.now();
			return meetings
				.map((m) => {
					const own = sessions
						.filter((s) => s.meeting_key === m.meeting_key)
						.sort((a, b) => a.date_start.localeCompare(b.date_start))
						.map((s) => ({
							sessionKey: s.session_key,
							name: s.session_name,
							type: s.session_type,
							start: s.date_start,
							end: s.date_end,
							done: new Date(s.date_end).getTime() < now,
							cancelled: s.is_cancelled ?? false,
						}));
					return {
						meetingKey: m.meeting_key,
						name: m.meeting_name,
						officialName: m.meeting_official_name,
						location: m.location,
						country: m.country_name,
						countryCode: m.country_code,
						flag: m.country_flag ?? null,
						circuit: m.circuit_short_name,
						circuitKey: m.circuit_key,
						circuitImage: m.circuit_image ?? null,
						circuitType: m.circuit_type ?? null,
						start: m.date_start,
						end: m.date_end ?? own.at(-1)?.end ?? m.date_start,
						isTesting: /test/i.test(m.meeting_name),
						cancelled: own.length > 0 && own.every((s) => s.cancelled),
						sessions: own,
					};
				})
				.sort((a, b) => a.start.localeCompare(b.start));
		}),

	standings: publicProcedure
		.input(z.object({ year: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const [drivers, constructors, sessions] = await Promise.all([
				jolpica.driverStandings(ctx, input.year),
				jolpica.constructorStandings(ctx, input.year),
				openf1.sessions(ctx, input.year),
			]);
			// borrow official team colours + headshots from the latest finished session
			const latest = sessions
				.filter((s) => new Date(s.date_end).getTime() < Date.now())
				.sort((a, b) => b.date_start.localeCompare(a.date_start))[0];
			const roster = latest ? await openf1.drivers(ctx, latest) : [];
			const colourByTeam = new Map(
				roster.map((d) => [teamKey(d.team_name ?? ""), hex(d.team_colour)]),
			);
			const byCode = new Map(roster.map((d) => [d.name_acronym, d]));

			const leaderPts = Number(drivers.standings[0]?.points ?? 0);
			return {
				round: drivers.round,
				drivers: drivers.standings.map((s) => {
					const code =
						s.Driver.code ?? s.Driver.familyName.slice(0, 3).toUpperCase();
					const team = s.Constructors.at(-1);
					return {
						position: Number(s.position ?? s.positionText) || null,
						code,
						name: `${s.Driver.givenName} ${s.Driver.familyName}`,
						number: s.Driver.permanentNumber ?? null,
						nationality: s.Driver.nationality,
						team: team?.name ?? "",
						colour: colourByTeam.get(teamKey(team?.name ?? "")) ?? "#888888",
						headshot: byCode.get(code)?.headshot_url ?? null,
						points: Number(s.points),
						wins: Number(s.wins),
						gap: leaderPts - Number(s.points),
					};
				}),
				constructors: constructors.standings.map((s) => ({
					position: Number(s.position ?? s.positionText) || null,
					name: s.Constructor.name,
					nationality: s.Constructor.nationality,
					colour: colourByTeam.get(teamKey(s.Constructor.name)) ?? "#888888",
					points: Number(s.points),
					wins: Number(s.wins),
				})),
			};
		}),
});
