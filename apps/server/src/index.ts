import { trpcServer } from "@hono/trpc-server";
import { appRouter } from "@pitwall/api/routers/index";
import { initLogger } from "evlog";
import { createFsDrain } from "evlog/fs";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { createContext } from "./context";
import { ENV } from "./env.server";

initLogger({
	env: { service: "pitwall-server" },
});

const app = new Hono<EvlogVariables>();

app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	}),
);

app.use(
	"/*",
	cors({
		origin: ENV.CORS_ORIGIN,
		allowMethods: ["GET", "POST", "OPTIONS"],
	}),
);

app.use(
	"/trpc/*",
	trpcServer({
		endpoint: "/trpc",
		router: appRouter,
		createContext: (_opts, context) => {
			return createContext({ context });
		},
	}),
);

app.get("/", (c) => {
	return c.text("OK");
});

export default {
	port: Number(process.env.PORT ?? 3000),
	fetch: app.fetch,
	// telemetry crunching on a cold cache can take a while (OpenF1 is rate limited)
	idleTimeout: 255,
};
