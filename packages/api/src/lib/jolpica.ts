import type { Context } from "../context";
import { cached, TTL } from "./cache";
import { getJson } from "./http";

const BASE = "https://api.jolpi.ca/ergast/f1";

type MR<T> = { MRData: { total: string; limit: string; offset: string } & T };

export type JDriver = {
	driverId: string;
	permanentNumber?: string;
	code?: string;
	givenName: string;
	familyName: string;
	nationality: string;
};
export type JConstructor = {
	constructorId: string;
	name: string;
	nationality: string;
};

export type DriverStanding = {
	position?: string;
	positionText: string;
	points: string;
	wins: string;
	Driver: JDriver;
	Constructors: JConstructor[];
};
export type ConstructorStanding = {
	position?: string;
	positionText: string;
	points: string;
	wins: string;
	Constructor: JConstructor;
};

export type QualifyingResult = {
	number: string;
	position: string;
	Driver: JDriver;
	Constructor: JConstructor;
	Q1?: string;
	Q2?: string;
	Q3?: string;
};
export type RaceResult = {
	number: string;
	position: string;
	points: string;
	grid: string;
	laps: string;
	status: string;
	Driver: JDriver;
	Constructor: JConstructor;
	FastestLap?: { rank: string; lap: string; Time?: { time: string } };
};
export type JRace<R extends string, T> = {
	season: string;
	round: string;
	raceName: string;
	date: string;
	Circuit: {
		circuitId: string;
		circuitName: string;
		Location: { locality: string; country: string };
	};
} & Record<R, T[]>;

const ttl = (season: number) =>
	season < new Date().getFullYear() ? TTL.historical : TTL.short;

async function paged<T>(
	ctx: Context,
	path: string,
	season: number,
	pick: (d: MR<unknown>["MRData"]) => T[],
) {
	const out: T[] = [];
	let offset = 0;
	for (;;) {
		const url = `${BASE}/${path}?limit=100&offset=${offset}`;
		const data = await cached(ctx, url, ttl(season), "jolpica", () =>
			getJson<MR<unknown>>(url),
		);
		out.push(...pick(data.MRData));
		const total = Number(data.MRData.total);
		offset += 100;
		if (offset >= total) break;
	}
	return out;
}

/** Merge paged race lists (one race may be split over two pages). */
function mergeRaces<R extends string, T>(races: JRace<R, T>[], key: R) {
	const byRound = new Map<string, JRace<R, T>>();
	for (const r of races) {
		const existing = byRound.get(r.round);
		if (existing) existing[key].push(...(r[key] as T[]));
		else byRound.set(r.round, { ...r, [key]: [...(r[key] as T[])] });
	}
	return [...byRound.values()].sort(
		(a, b) => Number(a.round) - Number(b.round),
	);
}

export const jolpica = {
	async driverStandings(ctx: Context, season: number) {
		const url = `${BASE}/${season}/driverstandings.json?limit=100`;
		const data = await cached(ctx, url, ttl(season), "jolpica", () =>
			getJson<
				MR<{
					StandingsTable: {
						round?: string;
						StandingsLists: {
							round: string;
							DriverStandings: DriverStanding[];
						}[];
					};
				}>
			>(url),
		);
		const list = data.MRData.StandingsTable.StandingsLists[0];
		return {
			round: Number(list?.round ?? 0),
			standings: list?.DriverStandings ?? [],
		};
	},

	async constructorStandings(ctx: Context, season: number) {
		const url = `${BASE}/${season}/constructorstandings.json?limit=100`;
		const data = await cached(ctx, url, ttl(season), "jolpica", () =>
			getJson<
				MR<{
					StandingsTable: {
						StandingsLists: {
							round: string;
							ConstructorStandings: ConstructorStanding[];
						}[];
					};
				}>
			>(url),
		);
		const list = data.MRData.StandingsTable.StandingsLists[0];
		return {
			round: Number(list?.round ?? 0),
			standings: list?.ConstructorStandings ?? [],
		};
	},

	async qualifying(ctx: Context, season: number) {
		const races = await paged<JRace<"QualifyingResults", QualifyingResult>>(
			ctx,
			`${season}/qualifying.json`,
			season,
			(d) =>
				(
					d as unknown as {
						RaceTable: {
							Races: JRace<"QualifyingResults", QualifyingResult>[];
						};
					}
				).RaceTable.Races,
		);
		return mergeRaces(races, "QualifyingResults");
	},

	async results(ctx: Context, season: number) {
		const races = await paged<JRace<"Results", RaceResult>>(
			ctx,
			`${season}/results.json`,
			season,
			(d) =>
				(
					d as unknown as {
						RaceTable: { Races: JRace<"Results", RaceResult>[] };
					}
				).RaceTable.Races,
		);
		return mergeRaces(races, "Results");
	},
};

/** "1:23.456" -> 83.456 */
export function parseLapTime(s: string | undefined) {
	if (!s) return null;
	const parts = s.split(":");
	const secs =
		parts.length === 2
			? Number(parts[0]) * 60 + Number(parts[1])
			: Number(parts[0]);
	return Number.isFinite(secs) && secs > 0 ? secs : null;
}
