import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { Context } from "../context";
import { publicProcedure, router } from "../index";
import { cached, TTL } from "../lib/cache";
import { openf1, ttlFor } from "../lib/openf1";

/**
 * Bridge to the Python FastF1 engine (services/telemetry). FastF1 gives
 * higher-resolution data and track-status-aware lap filtering, which the
 * tyre and race-pace models need.
 */

async function engineGet<T>(
	ctx: Context,
	path: string,
	timeoutMs = 240_000,
): Promise<T> {
	if (!ctx.engineUrl) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Telemetry engine is not configured.",
		});
	}
	let res: Response;
	try {
		res = await fetch(`${ctx.engineUrl}${path}`, {
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Telemetry engine offline. Start it with `pnpm dev:engine`.",
		});
	}
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as { detail?: string };
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: body.detail ?? `Engine responded ${res.status}`,
		});
	}
	return (await res.json()) as T;
}

async function sessionQuery(ctx: Context, sessionKey: number) {
	const s = await openf1.session(ctx, sessionKey);
	const q = new URLSearchParams({
		year: String(s.year),
		date: s.date_start.slice(0, 10),
		session: s.session_name,
	});
	return { s, q: q.toString() };
}

export type TyreDegResult = {
	event: string;
	session: string;
	source: string;
	fuelCorrection: number;
	compounds: {
		compound: string;
		slope: number | null;
		laps: number;
		stints: number;
	}[];
	drivers: {
		code: string;
		number: number;
		team: string;
		colour: string;
		stints: {
			stint: number;
			compound: string;
			slope: number | null;
			r2: number | null;
			laps: { lap: number; age: number; time: number; corrected: number }[];
		}[];
	}[];
};

export type RacePaceResult = {
	event: string;
	source: string;
	drivers: {
		code: string;
		number: number;
		team: string;
		colour: string;
		laps: number[];
		median: number;
		q1: number;
		q3: number;
		min: number;
		max: number;
		consistency: number;
	}[];
};

export const engineRouter = router({
	status: publicProcedure.query(async ({ ctx }) => {
		if (!ctx.engineUrl) return { online: false as const, version: null };
		try {
			const res = await fetch(`${ctx.engineUrl}/health`, {
				signal: AbortSignal.timeout(2500),
			});
			const body = (await res.json()) as { fastf1: string };
			return { online: res.ok, version: body.fastf1 };
		} catch {
			return { online: false as const, version: null };
		}
	}),

	tyreDeg: publicProcedure
		.input(z.object({ sessionKey: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const { s, q } = await sessionQuery(ctx, input.sessionKey);
			return cached(
				ctx,
				`engine:tyre-deg:${q}`,
				ttlFor(s) === TTL.historical ? TTL.historical : TTL.short,
				"engine",
				() => engineGet<TyreDegResult>(ctx, `/v1/tyre-deg?${q}`),
			);
		}),

	racePace: publicProcedure
		.input(z.object({ sessionKey: z.number().int() }))
		.query(async ({ ctx, input }) => {
			const { s, q } = await sessionQuery(ctx, input.sessionKey);
			return cached(
				ctx,
				`engine:race-pace:${q}`,
				ttlFor(s) === TTL.historical ? TTL.historical : TTL.short,
				"engine",
				() => engineGet<RacePaceResult>(ctx, `/v1/race-pace?${q}`),
			);
		}),
});
