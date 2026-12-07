import type { Context as ApiContext } from "@pitwall/api/context";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { db } from "./services";

export type CreateContextOptions = {
	context: HonoContext;
};

export async function createContext(
	_options: CreateContextOptions,
): Promise<ApiContext> {
	return {
		db,
		engineUrl: ENV.TELEMETRY_ENGINE_URL ?? null,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;
