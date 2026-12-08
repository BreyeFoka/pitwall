#!/usr/bin/env node
/**
 * Builds one car from a file you downloaded yourself.
 *
 * Usage: pnpm -F web model:optimize <source.zip|source.glb> <id>
 *   e.g. pnpm -F web model:optimize ~/Downloads/2026-ferrari-sf-26.zip sf26
 *
 * <id> is a model id from src/lib/car-models.json. See scripts/lib/optimize.mjs.
 */
import path from "node:path";
import { optimizeModel } from "./lib/optimize.mjs";

const [src, id] = process.argv.slice(2);
if (!src || !id) {
	console.error("usage: optimize-model.mjs <source.zip|source.glb> <id>");
	process.exit(1);
}
await optimizeModel(path.resolve(src), id);
