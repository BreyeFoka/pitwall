/**
 * Turns a downloaded car model into the two files the app loads:
 *
 *   public/models/<id>.glb      garage: full detail, 2048px textures
 *   public/models/<id>-lod.glb  replay: ~1/6 of the triangles, cockpit
 *                               parts dropped, 512px textures, no normal maps
 *
 * Both are normalised to the app's car convention: nose along +X, +Y up,
 * centred on the origin, wheels on y = 0, metres. The nose is found from
 * the geometry (the rear wing is the tallest part of the car), so a new
 * model needs no per-file settings.
 */
import { execFileSync } from "node:child_process";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
	dedup,
	getBounds,
	join,
	meshopt,
	prune,
	simplify,
	textureCompress,
	weld,
} from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
export const WEB = path.resolve(here, "../..");
export const OUT_DIR = path.join(WEB, "public/models");
export const MANIFEST = path.join(WEB, "src/lib/car-models.json");
const BUILT = path.join(WEB, "src/lib/car-models.built.json");

/**
 * Materials the sources wrongly mark as opaque: glass needs blending, decals
 * and numbers need alpha cut-outs. The 2026 series shares its material names.
 */
const BLEND = /glass/i;
const MASK = /decal|number|clearled|clared/i;
/** parts smaller than this (bounding-box diagonal, metres) are dropped from the LOD */
const LOD_MIN_PART = 0.45;
const LOD_RATIO = 0.15;

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
	.registerExtensions(ALL_EXTENSIONS)
	.registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const triangles = (doc) =>
	doc
		.getRoot()
		.listMeshes()
		.flatMap((m) => m.listPrimitives())
		.reduce((n, p) => {
			const idx = p.getIndices() ?? p.getAttribute("POSITION");
			return n + Math.floor((idx?.getCount() ?? 0) / 3);
		}, 0);

/** world-space vertex sample: every 5th vertex is plenty for a direction test */
function* worldVertices(doc) {
	const v = [0, 0, 0];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute("POSITION");
			if (!pos) continue;
			for (let i = 0; i < pos.getCount(); i += 5) {
				pos.getElement(i, v);
				yield [
					m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
					m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
					m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
				];
			}
		}
	}
}

/**
 * Degrees about +Y that turn the nose to +X. The car's long axis is its
 * longest horizontal side; the rear wing (the top fifth of the car's height)
 * sits behind the middle of it.
 */
function noseRotation(doc, scene) {
	const { min, max } = getBounds(scene);
	const axis = max[0] - min[0] > max[2] - min[2] ? 0 : 2;
	const mid = (min[axis] + max[axis]) / 2;
	const top = min[1] + (max[1] - min[1]) * 0.8;
	const high = [];
	for (const p of worldVertices(doc)) if (p[1] > top) high.push(p[axis]);
	high.sort((a, b) => a - b);
	const median = high[Math.floor(high.length / 2)] ?? mid;
	const noseSign = median < mid ? 1 : -1;
	// rotation about +Y: +Z -> +X is +90°, +X stays at 0°
	if (axis === 0) return noseSign > 0 ? 0 : 180;
	return noseSign > 0 ? 90 : -90;
}

function normalise(doc) {
	const scene =
		doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
	const deg = noseRotation(doc, scene);
	const half = (deg * Math.PI) / 180 / 2;
	const root = doc
		.createNode("car")
		.setRotation([0, Math.sin(half), 0, Math.cos(half)]);
	for (const child of scene.listChildren()) {
		scene.removeChild(child);
		root.addChild(child);
	}
	scene.addChild(root);
	const { min, max } = getBounds(scene);
	root.setTranslation([
		-(min[0] + max[0]) / 2,
		-min[1],
		-(min[2] + max[2]) / 2,
	]);
	const size = max.map((v, i) => v - min[i]);
	console.log(
		`  nose turned ${deg}°, size (l x h x w): ${size.map((s) => s.toFixed(2)).join(" x ")} m`,
	);
	// a 2026 car is ~5.5 m long and 1.9 m wide: anything else is in the wrong units
	if (size[0] < 4.5 || size[0] > 6.5 || size[2] < 1.6 || size[2] > 2.2)
		throw new Error(
			`unexpected size ${size.map((s) => s.toFixed(2)).join(" x ")}: is the model in metres?`,
		);
}

function fixAlpha(doc) {
	for (const mat of doc.getRoot().listMaterials()) {
		const name = mat.getName();
		if (BLEND.test(name)) mat.setAlphaMode("BLEND");
		else if (MASK.test(name)) mat.setAlphaMode("MASK").setAlphaCutoff(0.5);
	}
}

function dropSmallParts(doc) {
	let dropped = 0;
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute("POSITION");
			if (!pos) continue;
			const lo = pos.getMin([]);
			const hi = pos.getMax([]);
			const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
			if (diag < LOD_MIN_PART) {
				prim.dispose();
				dropped++;
			}
		}
	}
	console.log(`  dropped ${dropped} small parts`);
}

async function findGlb(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const p = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			const found = await findGlb(p);
			if (found) return found;
		} else if (/\.glb$/i.test(entry.name)) return p;
	}
	return null;
}

/** A .glb, or a Sketchfab .zip with one inside. Returns the .glb and a cleanup. */
async function resolveSource(src) {
	if (!/\.zip$/i.test(src)) return { glb: src, cleanup: async () => {} };
	const dir = await mkdtemp(path.join(os.tmpdir(), "pitwall-model-"));
	execFileSync("unzip", ["-q", "-o", src, "-d", dir]);
	const glb = await findGlb(dir);
	if (!glb) throw new Error(`no .glb inside ${src}`);
	return { glb, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

async function build(src, id, lod) {
	const doc = await io.read(src);
	const label = lod ? `${id}-lod` : id;
	console.log(`${label}: ${triangles(doc).toLocaleString()} triangles in`);
	normalise(doc);
	fixAlpha(doc);
	if (lod) {
		dropSmallParts(doc);
		for (const mat of doc.getRoot().listMaterials()) mat.setNormalTexture(null);
	}
	await doc.transform(
		dedup(),
		prune(),
		join(),
		weld(),
		...(lod
			? [
					simplify({
						simplifier: MeshoptSimplifier,
						ratio: LOD_RATIO,
						error: 0.002,
					}),
				]
			: []),
		textureCompress({
			encoder: sharp,
			targetFormat: "webp",
			resize: lod ? [512, 512] : [2048, 2048],
			quality: lod ? 75 : 85,
		}),
		prune(),
		meshopt({ encoder: MeshoptEncoder, level: "medium" }),
	);
	const out = path.join(OUT_DIR, `${label}.glb`);
	await io.write(out, doc);
	const { size } = await stat(out);
	console.log(
		`  -> public/models/${label}.glb: ${triangles(doc).toLocaleString()} triangles, ${(size / 1e6).toFixed(1)} MB`,
	);
}

/** Record that `id` is built, so the app loads it instead of the stand-in. */
async function markBuilt(id) {
	const built = new Set(JSON.parse(await readFile(BUILT, "utf8")));
	built.add(id);
	const { models } = JSON.parse(await readFile(MANIFEST, "utf8"));
	const order = models.map((m) => m.id);
	const list = [...built].sort((a, b) => order.indexOf(a) - order.indexOf(b));
	await writeFile(BUILT, `${JSON.stringify(list)}\n`);
}

export async function optimizeModel(src, id) {
	const { models } = JSON.parse(await readFile(MANIFEST, "utf8"));
	if (!models.some((m) => m.id === id))
		throw new Error(
			`"${id}" is not in src/lib/car-models.json (known: ${models.map((m) => m.id).join(", ")})`,
		);
	await mkdir(OUT_DIR, { recursive: true });
	const { glb, cleanup } = await resolveSource(src);
	try {
		await build(glb, id, false);
		await build(glb, id, true);
		await markBuilt(id);
	} finally {
		await cleanup();
	}
}
