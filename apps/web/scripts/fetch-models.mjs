#!/usr/bin/env node
/**
 * Downloads every car in src/lib/car-models.json from Sketchfab and builds it.
 * Cars already in public/models are skipped unless you pass --force.
 *
 * Sketchfab only serves downloads to signed-in users, so this needs your
 * personal API token (https://sketchfab.com/settings/password, "API token"):
 *
 *   SKETCHFAB_API_TOKEN=... pnpm -F web model:fetch [id ...] [--force]
 *
 * Downloads are kept in apps/web/.model-src/ (git-ignored) so a rebuild
 * doesn't download again.
 */
import { createWriteStream } from "node:fs";
import { access, mkdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MANIFEST, OUT_DIR, optimizeModel, WEB } from "./lib/optimize.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const token = process.env.SKETCHFAB_API_TOKEN;

const { models } = JSON.parse(await readFile(MANIFEST, "utf8"));
const exists = (p) =>
	access(p).then(
		() => true,
		() => false,
	);

const wanted = [];
for (const m of models) {
	if (only.length && !only.includes(m.id)) continue;
	if (!force && (await exists(path.join(OUT_DIR, `${m.id}.glb`)))) {
		console.log(`${m.id}: already built, skipping (--force to rebuild)`);
		continue;
	}
	wanted.push(m);
}
if (!wanted.length) process.exit(0);

const cache = path.join(WEB, ".model-src");
await mkdir(cache, { recursive: true });

async function download(m) {
	const file = path.join(cache, `${m.id}.zip`);
	if (await exists(file)) return file;
	if (!token) return null;
	const res = await fetch(
		`https://api.sketchfab.com/v3/models/${m.uid}/download`,
		{ headers: { Authorization: `Token ${token}` } },
	);
	if (!res.ok)
		throw new Error(`Sketchfab said ${res.status}: ${await res.text()}`);
	const formats = await res.json();
	// "source" is the uploader's own .glb + textures (what the site's Download
	// button gives); "glb" is Sketchfab's conversion, used if there is no source
	const pick = formats.source ?? formats.glb;
	if (!pick?.url) throw new Error("no downloadable format");
	const target = formats.source ? file : file.replace(/\.zip$/, ".glb");
	// write to .part and rename at the end, so a dropped connection never
	// leaves a truncated file that a later run would take as complete
	const part = `${target}.part`;
	for (let attempt = 1; ; attempt++) {
		console.log(
			`${m.id}: downloading ${(pick.size / 1e6).toFixed(0)} MB${attempt > 1 ? ` (try ${attempt})` : ""}…`,
		);
		try {
			const body = await fetch(pick.url);
			if (!body.ok || !body.body)
				throw new Error(`download failed: ${body.status}`);
			await pipeline(Readable.fromWeb(body.body), createWriteStream(part));
			await rename(part, target);
			return target;
		} catch (e) {
			await rm(part, { force: true });
			if (attempt >= 3) throw e;
			await new Promise((r) => setTimeout(r, 3000 * attempt));
		}
	}
}

const failed = [];
const manual = [];
for (const m of wanted) {
	try {
		const glb = path.join(cache, `${m.id}.glb`);
		const src = (await exists(glb)) ? glb : await download(m);
		if (!src) {
			manual.push(m);
			continue;
		}
		await optimizeModel(src, m.id);
	} catch (e) {
		console.error(`${m.id}: ${e.message}`);
		failed.push(m.id);
	}
}

if (manual.length) {
	console.log(
		"\nNo SKETCHFAB_API_TOKEN set. Either set one, or download these yourself",
		"(Download 3D Model > glb / Original format) and run model:optimize on each:\n",
	);
	for (const m of manual)
		console.log(`  ${m.id.padEnd(6)} https://sketchfab.com/3d-models/${m.uid}`);
}
if (failed.length) {
	console.error(`\nfailed: ${failed.join(", ")}`);
	process.exit(1);
}
