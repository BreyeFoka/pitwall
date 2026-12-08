/**
 * Track projection: rotate OpenF1/MultiViewer coordinates by the circuit's
 * canonical rotation (same convention as FastF1), flip Y for screen space and
 * fit into a box.
 */
export type Projector = {
	project: (x: number, y: number) => [number, number];
	width: number;
	height: number;
};

export function makeProjector(
	points: readonly (readonly [number, number])[],
	rotationDeg: number,
	width: number,
	height: number,
	padding = 24,
): Projector {
	const a = (rotationDeg * Math.PI) / 180;
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	const rot = (x: number, y: number): [number, number] => [
		x * cos - y * sin,
		x * sin + y * cos,
	];
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const [x, y] of points) {
		const [rx, ry] = rot(x, y);
		minX = Math.min(minX, rx);
		maxX = Math.max(maxX, rx);
		minY = Math.min(minY, ry);
		maxY = Math.max(maxY, ry);
	}
	const scale = Math.min(
		(width - padding * 2) / (maxX - minX || 1),
		(height - padding * 2) / (maxY - minY || 1),
	);
	const offX = (width - (maxX - minX) * scale) / 2;
	const offY = (height - (maxY - minY) * scale) / 2;
	return {
		width,
		height,
		project: (x, y) => {
			const [rx, ry] = rot(x, y);
			return [
				offX + (rx - minX) * scale,
				height - (offY + (ry - minY) * scale),
			];
		},
	};
}

/** Same rotation, centred on the origin, in metres, for the 3D scene. */
export function makeWorld(
	points: readonly (readonly [number, number])[],
	rotationDeg: number,
) {
	const a = (rotationDeg * Math.PI) / 180;
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	let sx = 0;
	let sy = 0;
	for (const [x, y] of points) {
		sx += x;
		sy += y;
	}
	const cx = sx / Math.max(1, points.length);
	const cy = sy / Math.max(1, points.length);
	// OpenF1 units are decimetres; scale to metres
	return (x: number, y: number): [number, number] => {
		const dx = (x - cx) / 10;
		const dy = (y - cy) / 10;
		return [dx * cos - dy * sin, -(dx * sin + dy * cos)];
	};
}
