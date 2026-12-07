import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Upstream API response cache.
 *
 * OpenF1 and Jolpica are rate limited, and historical F1 data never changes,
 * so every upstream response is stored here keyed by its full URL.
 */
export const apiCache = pgTable(
	"api_cache",
	{
		key: text("key").primaryKey(),
		source: text("source").notNull(),
		payload: jsonb("payload").notNull(),
		fetchedAt: timestamp("fetched_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
	},
	(t) => [index("api_cache_expires_idx").on(t.expiresAt)],
);

/** Computed analytics (car profiles, lap comparisons) cached as finished results. */
export const analysisCache = pgTable("analysis_cache", {
	key: text("key").primaryKey(),
	kind: text("kind").notNull(),
	payload: jsonb("payload").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
	expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
