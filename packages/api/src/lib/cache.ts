import { apiCache } from "@pitwall/db/schema/index";
import { eq } from "drizzle-orm";

import type { Context } from "../context";

/**
 * Two-level cache: an in-process LRU in front of a Postgres table.
 *
 * If the database is unreachable (no DATABASE_URL yet, Neon asleep, etc.) the
 * cache silently degrades to memory only, so the app keeps working locally.
 */

const MAX_MEMORY_ENTRIES = 600;
const memory = new Map<string, { value: unknown; expires: number }>();
const inflight = new Map<string, Promise<unknown>>();
/** while the DB is failing, skip it until this time (then try again) */
let dbDownUntil = 0;
const dbHealthy = () => Date.now() >= dbDownUntil;

function memGet(key: string) {
	const hit = memory.get(key);
	if (!hit) return undefined;
	if (hit.expires < Date.now()) {
		memory.delete(key);
		return undefined;
	}
	// refresh LRU position
	memory.delete(key);
	memory.set(key, hit);
	return hit.value;
}

function memSet(key: string, value: unknown, ttlMs: number) {
	memory.set(key, { value, expires: Date.now() + ttlMs });
	while (memory.size > MAX_MEMORY_ENTRIES) {
		const oldest = memory.keys().next().value;
		if (oldest === undefined) break;
		memory.delete(oldest);
	}
}

async function dbGet(ctx: Context, key: string) {
	if (!ctx.db || !dbHealthy()) return undefined;
	try {
		const rows = await ctx.db
			.select()
			.from(apiCache)
			.where(eq(apiCache.key, key))
			.limit(1);
		const row = rows[0];
		if (!row || row.expiresAt.getTime() < Date.now()) return undefined;
		return { value: row.payload, expires: row.expiresAt.getTime() };
	} catch (error) {
		markDbDown(error);
		return undefined;
	}
}

async function dbSet(
	ctx: Context,
	key: string,
	source: string,
	value: unknown,
	ttlMs: number,
) {
	if (!ctx.db || !dbHealthy()) return;
	const expiresAt = new Date(Date.now() + ttlMs);
	try {
		await ctx.db
			.insert(apiCache)
			.values({ key, source, payload: value, expiresAt })
			.onConflictDoUpdate({
				target: apiCache.key,
				set: { payload: value, expiresAt, fetchedAt: new Date() },
			});
	} catch (error) {
		markDbDown(error);
	}
}

function markDbDown(error: unknown) {
	if (!dbHealthy()) return;
	// try again in five minutes
	dbDownUntil = Date.now() + 5 * 60_000;
	console.warn(
		"[pitwall] Postgres cache unavailable, falling back to memory cache:",
		error instanceof Error ? error.message : error,
	);
}

export const TTL = {
	live: 20_000,
	short: 10 * 60_000,
	day: 24 * 60 * 60_000,
	historical: 365 * 24 * 60 * 60_000,
} as const;

export async function cached<T>(
	ctx: Context,
	key: string,
	ttlMs: number,
	source: string,
	load: () => Promise<T>,
): Promise<T> {
	const mem = memGet(key);
	if (mem !== undefined) return mem as T;

	const pending = inflight.get(key);
	if (pending) return pending as Promise<T>;

	const task = (async () => {
		const stored = await dbGet(ctx, key);
		if (stored) {
			memSet(key, stored.value, Math.min(stored.expires - Date.now(), TTL.day));
			return stored.value as T;
		}
		const value = await load();
		memSet(key, value, Math.min(ttlMs, TTL.day));
		// big responses are worth persisting only when they will not change
		if (ttlMs >= TTL.short) void dbSet(ctx, key, source, value, ttlMs);
		return value;
	})();

	inflight.set(key, task);
	try {
		return await task;
	} finally {
		inflight.delete(key);
	}
}
