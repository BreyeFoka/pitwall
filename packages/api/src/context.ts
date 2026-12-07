import type { Database } from "@pitwall/db";

export type Context = {
	db: Database | null;
	/** Base URL of the Python FastF1 telemetry engine, e.g. http://localhost:8000 */
	engineUrl: string | null;
};
