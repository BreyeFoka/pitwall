/**
 * Which 3D car each team gets. Kept free of three.js so pages can import it
 * without pulling the 3D bundle.
 *
 * Every team with a published 2026 model gets its own car in its real livery.
 * Teams without one (or whose model isn't built yet) get the RB22 chassis
 * repainted in their colour, and the UI labels it as a stand-in.
 */
import built from "./car-models.built.json";
import manifest from "./car-models.json";

export type CarModelSpec = {
	id: string;
	name: string;
	/** garage file: full detail */
	high: string;
	/** replay file: ~50k triangles, small textures */
	low: string;
};

export type CarModelChoice = CarModelSpec & {
	/** false: a stand-in chassis repainted in the team colour */
	accurate: boolean;
};

const ready = new Set<string>(built);

const MODELS = manifest.models.map((m) => ({
	id: m.id,
	name: m.name,
	team: new RegExp(m.team, "i"),
	high: `/models/${m.id}.glb`,
	low: `/models/${m.id}-lod.glb`,
}));

/** the chassis repainted for teams without their own model */
const STAND_IN = MODELS.find((m) => m.id === "rb22")!;

export function carModelFor(team: string | undefined): CarModelChoice {
	const own = MODELS.find((m) => team && m.team.test(team));
	if (own && ready.has(own.id)) return { ...own, accurate: true };
	return { ...STAND_IN, accurate: false };
}

export const MODEL_CREDIT = {
	author: manifest.author,
	license: manifest.license,
	source: (id: string) => {
		const m = manifest.models.find((x) => x.id === id);
		return m ? `https://sketchfab.com/3d-models/${m.uid}` : manifest.author.url;
	},
};
