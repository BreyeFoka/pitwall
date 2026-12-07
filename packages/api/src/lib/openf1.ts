import type { Context } from "../context";
import { cached, TTL } from "./cache";
import { getJson } from "./http";

const BASE = "https://api.openf1.org/v1";

export type Meeting = {
	meeting_key: number;
	meeting_name: string;
	meeting_official_name: string;
	location: string;
	country_name: string;
	country_code: string;
	circuit_key: number;
	circuit_short_name: string;
	date_start: string;
	date_end?: string;
	year: number;
	gmt_offset: string;
	country_flag?: string;
	circuit_image?: string;
	circuit_type?: string;
};

export type Session = {
	session_key: number;
	session_type: string;
	session_name: string;
	date_start: string;
	date_end: string;
	meeting_key: number;
	circuit_key: number;
	circuit_short_name: string;
	country_name: string;
	country_code: string;
	location: string;
	year: number;
	gmt_offset: string;
	is_cancelled?: boolean;
};

export type Driver = {
	driver_number: number;
	broadcast_name: string;
	full_name: string;
	first_name: string | null;
	last_name: string | null;
	name_acronym: string;
	team_name: string | null;
	team_colour: string | null;
	headshot_url: string | null;
	country_code: string | null;
	session_key: number;
};

export type Lap = {
	driver_number: number;
	lap_number: number;
	date_start: string | null;
	lap_duration: number | null;
	duration_sector_1: number | null;
	duration_sector_2: number | null;
	duration_sector_3: number | null;
	i1_speed: number | null;
	i2_speed: number | null;
	st_speed: number | null;
	is_pit_out_lap: boolean;
	segments_sector_1: (number | null)[] | null;
	segments_sector_2: (number | null)[] | null;
	segments_sector_3: (number | null)[] | null;
};

export type CarSample = {
	date: string;
	driver_number: number;
	speed: number;
	rpm: number;
	n_gear: number;
	throttle: number;
	brake: number;
	drs: number;
};

export type LocationSample = {
	date: string;
	driver_number: number;
	x: number;
	y: number;
	z: number;
};

export type Stint = {
	driver_number: number;
	stint_number: number;
	lap_start: number;
	lap_end: number;
	compound: string | null;
	tyre_age_at_start: number | null;
};

export type PitStop = {
	driver_number: number;
	lap_number: number;
	date: string;
	pit_duration: number | null;
	stop_duration?: number | null;
	lane_duration?: number | null;
};

export type Weather = {
	date: string;
	air_temperature: number;
	track_temperature: number;
	humidity: number;
	pressure: number;
	rainfall: number;
	wind_direction: number;
	wind_speed: number;
};

export type RaceControl = {
	date: string;
	category: string;
	flag: string | null;
	scope: string | null;
	sector: number | null;
	lap_number: number | null;
	driver_number: number | null;
	message: string;
};

export type Position = {
	date: string;
	driver_number: number;
	position: number;
};

export type Interval = {
	date: string;
	driver_number: number;
	gap_to_leader: number | string | null;
	interval: number | string | null;
};

export type Overtake = {
	date: string;
	overtaking_driver_number: number;
	overtaken_driver_number: number;
	position: number;
};

export type SessionResult = {
	driver_number: number;
	position: number | null;
	number_of_laps: number | null;
	dnf: boolean;
	dns: boolean;
	dsq: boolean;
	duration: number | number[] | null;
	gap_to_leader: number | string | (number | string | null)[] | null;
	points?: number | null;
};

function qs(params: Record<string, string | number | undefined>) {
	const parts: string[] = [];
	for (const [k, v] of Object.entries(params)) {
		if (v === undefined) continue;
		// OpenF1 uses operators inside the key: date>=..., speed>=...
		const m = k.match(/^(.*?)(>=|<=|>|<)$/);
		if (m)
			parts.push(
				`${encodeURIComponent(m[1] ?? "")}${m[2]}${encodeURIComponent(String(v))}`,
			);
		else
			parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
	}
	return parts.join("&");
}

function call<T>(
	ctx: Context,
	path: string,
	params: Record<string, string | number | undefined>,
	ttl: number,
) {
	const url = `${BASE}/${path}?${qs(params)}`;
	return cached<T>(ctx, url, ttl, "openf1", () => getJson<T>(url));
}

/** Data for sessions that ended more than a few hours ago never changes. */
export function ttlFor(session: Pick<Session, "date_end"> | undefined) {
	if (!session) return TTL.short;
	const end = new Date(session.date_end).getTime();
	return Date.now() - end > 4 * 60 * 60_000 ? TTL.historical : TTL.live;
}

export const openf1 = {
	meetings: (ctx: Context, year: number) =>
		call<Meeting[]>(
			ctx,
			"meetings",
			{ year },
			year < new Date().getFullYear() ? TTL.historical : TTL.short,
		),

	sessions: (ctx: Context, year: number) =>
		call<Session[]>(
			ctx,
			"sessions",
			{ year },
			year < new Date().getFullYear() ? TTL.historical : TTL.short,
		),

	async session(ctx: Context, sessionKey: number) {
		const rows = await call<Session[]>(
			ctx,
			"sessions",
			{ session_key: sessionKey },
			TTL.short,
		);
		const session = rows[0];
		if (!session) throw new Error(`Session ${sessionKey} not found`);
		return session;
	},

	drivers: (ctx: Context, s: Session) =>
		call<Driver[]>(ctx, "drivers", { session_key: s.session_key }, ttlFor(s)),

	laps: (ctx: Context, s: Session, driver?: number) =>
		call<Lap[]>(
			ctx,
			"laps",
			{ session_key: s.session_key, driver_number: driver },
			ttlFor(s),
		),

	stints: (ctx: Context, s: Session) =>
		call<Stint[]>(ctx, "stints", { session_key: s.session_key }, ttlFor(s)),

	pits: (ctx: Context, s: Session) =>
		call<PitStop[]>(ctx, "pit", { session_key: s.session_key }, ttlFor(s)),

	weather: (ctx: Context, s: Session) =>
		call<Weather[]>(ctx, "weather", { session_key: s.session_key }, ttlFor(s)),

	raceControl: (ctx: Context, s: Session) =>
		call<RaceControl[]>(
			ctx,
			"race_control",
			{ session_key: s.session_key },
			ttlFor(s),
		),

	positions: (ctx: Context, s: Session) =>
		call<Position[]>(
			ctx,
			"position",
			{ session_key: s.session_key },
			ttlFor(s),
		),

	intervals: (ctx: Context, s: Session) =>
		call<Interval[]>(
			ctx,
			"intervals",
			{ session_key: s.session_key },
			ttlFor(s),
		),

	results: (ctx: Context, s: Session) =>
		call<SessionResult[]>(
			ctx,
			"session_result",
			{ session_key: s.session_key },
			ttlFor(s),
		),

	/** official passes (pit-stop position changes are not counted) */
	overtakes: (ctx: Context, s: Session) =>
		call<Overtake[]>(
			ctx,
			"overtakes",
			{ session_key: s.session_key },
			ttlFor(s),
		),

	carData: (
		ctx: Context,
		s: Session,
		driver: number,
		from: string,
		to: string,
	) =>
		call<CarSample[]>(
			ctx,
			"car_data",
			{
				session_key: s.session_key,
				driver_number: driver,
				"date>": from,
				"date<": to,
			},
			ttlFor(s),
		),

	location: (
		ctx: Context,
		s: Session,
		from: string,
		to: string,
		driver?: number,
	) =>
		call<LocationSample[]>(
			ctx,
			"location",
			{
				session_key: s.session_key,
				driver_number: driver,
				"date>": from,
				"date<": to,
			},
			ttlFor(s),
		),
};
