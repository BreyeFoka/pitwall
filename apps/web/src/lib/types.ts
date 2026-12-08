import type { AppRouter } from "@pitwall/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

export type Outputs = inferRouterOutputs<AppRouter>;
