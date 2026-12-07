import type { Driver, Lap } from "./openf1";

export const hex = (c: string | null | undefined, fallback = "888888") =>
	`#${(c || fallback).replace("#", "")}`;

export function fastestLap(laps: Lap[], driver: number) {
	let best: Lap | undefined;
	for (const l of laps) {
		if (
			l.driver_number !== driver ||
			!l.lap_duration ||
			!l.date_start ||
			l.is_pit_out_lap
		)
			continue;
		if (
			!best ||
			l.lap_duration < (best.lap_duration ?? Number.POSITIVE_INFINITY)
		)
			best = l;
	}
	return best;
}

export function lapWindow(lap: Lap) {
	const start = new Date(lap.date_start!).getTime();
	const end = start + (lap.lap_duration ?? 0) * 1000;
	return {
		from: new Date(start - 1500).toISOString(),
		to: new Date(end + 1500).toISOString(),
	};
}

export function driverLabel(d: Driver | undefined, num: number) {
	return d?.name_acronym ?? `#${num}`;
}

/** Fuzzy team key so "Red Bull Racing" (OpenF1) matches "Red Bull" (Jolpica). */
const TEAM_ALIASES: Record<string, string> = {
	rb: "bulls", // Jolpica "RB F1 Team" vs OpenF1 "Racing Bulls"
	alphat: "bulls",
	sauber: "audi",
	kicksa: "audi",
};

export const teamKey = (name: string) => {
	const key = rawTeamKey(name);
	return TEAM_ALIASES[key] ?? key;
};

const rawTeamKey = (name: string) =>
	name
		.toLowerCase()
		.replace(/f1 team|racing|formula one team|scuderia|team/g, "")
		.replace(/[^a-z]/g, "")
		.slice(0, 6);
