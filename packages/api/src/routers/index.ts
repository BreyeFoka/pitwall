import { publicProcedure, router } from "../index";
import { calendarRouter } from "./calendar";
import { engineRouter } from "./engine";
import { performanceRouter } from "./performance";
import { replayRouter } from "./replay";
import { sessionRouter } from "./session";
import { telemetryRouter } from "./telemetry";

export const appRouter = router({
	healthCheck: publicProcedure.query(() => "OK"),
	calendar: calendarRouter,
	session: sessionRouter,
	telemetry: telemetryRouter,
	performance: performanceRouter,
	replay: replayRouter,
	engine: engineRouter,
});
export type AppRouter = typeof appRouter;
