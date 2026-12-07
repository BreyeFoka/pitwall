import { createDb } from "@pitwall/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
