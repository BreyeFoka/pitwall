import type { Context } from "../context";
import { cached, TTL } from "./cache";
import { getJson } from "./http";
import type { Corner } from "./telemetry";

type RawCircuit = {
	x: number[];
	y: number[];
	rotation: number;
	corners: {
		number: number;
		letter?: string;
		angle: number;
		trackPosition: { x: number; y: number };
	}[];
	pitLoss?: { normal?: string; sc?: string; vsc?: string };
	circuitName: string;
};

export type CircuitInfo = {
	name: string;
	rotation: number;
	outline: [number, number][];
	corners: Corner[];
	pitLoss: { normal: number | null; sc: number | null; vsc: number | null };
};

const num = (v: string | undefined) =>
	v === undefined || v === "" ? null : Number(v);

/**
 * Track outline + official corner markers (same coordinate frame as OpenF1
 * location data), courtesy of the MultiViewer circuit API that OpenF1 links to.
 */
export async function circuitInfo(
	ctx: Context,
	circuitKey: number,
	year: number,
): Promise<CircuitInfo | null> {
	const url = `https://api.multiviewer.app/api/v1/circuits/${circuitKey}/${year}`;
	try {
		return await cached(ctx, url, TTL.historical, "multiviewer", async () => {
			const raw = await getJson<RawCircuit>(url);
			return {
				name: raw.circuitName,
				rotation: raw.rotation ?? 0,
				outline: raw.x.map((x, i) => [x, raw.y[i] ?? 0] as [number, number]),
				corners: raw.corners.map((c) => ({
					number: c.number,
					letter: c.letter || undefined,
					angle: c.angle,
					x: c.trackPosition.x,
					y: c.trackPosition.y,
				})),
				pitLoss: {
					normal: num(raw.pitLoss?.normal),
					sc: num(raw.pitLoss?.sc),
					vsc: num(raw.pitLoss?.vsc),
				},
			};
		});
	} catch {
		return null;
	}
}
