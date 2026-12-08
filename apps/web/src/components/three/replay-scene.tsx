"use client";

import {
	Billboard,
	Environment,
	Lightformer,
	OrbitControls,
	Text,
} from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type FrameStore, isOut, type ReplayMeta } from "@/lib/replay";
import { makeWorld } from "@/lib/track";
import {
	DRAWN_HALF_WIDTH,
	type Projection,
	TrackLine,
	widenOffset,
} from "@/lib/track-line";

import { CarModel, preloadReplayModels } from "./car-model";

export type Clock = { t: number; playing: boolean; speed: number };

/**
 * overview: free orbit over the circuit
 * chase:    behind and above the followed car
 * onboard:  the T-cam on top of the airbox, looking down the nose
 * tv:       trackside broadcast cameras that cut as the car passes
 */
export type CameraMode = "overview" | "chase" | "onboard" | "tv";

/**
 * Car size. Positions along the track are real, so a car drawn bigger than
 * life eats the gap in front of it: at 3x, a car 0.3 s behind looks glued to
 * the one ahead and the grid becomes one blob. So cars near the camera are
 * close to life size (real gaps, like on TV) and only grow with distance,
 * where they'd otherwise be too small to see: about the same size on screen.
 */
const NEAR_SCALE = 1.25;
const FAR_SCALE = 3;
/** camera distance (m) per unit of scale */
const SCALE_DIST = 140;
/** the car the camera rides with: fixed size, so the camera rig stays put */
const RIDE_SCALE = NEAR_SCALE;
const carScale = (dist: number) =>
	THREE.MathUtils.clamp(dist / SCALE_DIST, NEAR_SCALE, FAR_SCALE);
const HALF = DRAWN_HALF_WIDTH;
/** a retired car still sitting still this long after it stopped is gone */
const RETIRED_CAP = 150;
/** T-cam, in the car's own metres (nose +X): just above and behind the airbox */
const TCAM = new THREE.Vector3(-0.75, 1.55, 0);
const TCAM_LOOK = new THREE.Vector3(8, 0.5, 0);
/** spacing of the trackside TV cameras along the lap, metres */
const TV_SPACING = 300;
/** seconds a TV shot is held before the next cut */
const TV_MIN_SHOT = 2.5;

const FOV: Record<CameraMode, number> = {
	overview: 45,
	chase: 50,
	onboard: 72,
	tv: 20,
};

function useTrack(meta: ReplayMeta) {
	return useMemo(() => {
		const outline = meta.circuit?.outline ?? [];
		const toWorld = makeWorld(outline, meta.circuit?.rotation ?? 0);
		const pts = outline.map(([x, y]) => {
			const [wx, wz] = toWorld(x, y);
			return new THREE.Vector3(wx, 0, wz);
		});
		if (pts.length < 3) return { toWorld, pts, line: null };
		// one sample every ~2 m: the shared centre line for the road and the cars
		const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal");
		const n = Math.max(200, Math.round(curve.getLength() / 2));
		const samples = curve.getSpacedPoints(n).slice(0, n);
		return { toWorld, pts, line: new TrackLine(samples) };
	}, [meta]);
}

/** broadcast camera posts around the outside of the lap */
function useTvPosts(pts: THREE.Vector3[]) {
	return useMemo(() => {
		if (pts.length < 3) return [];
		const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal");
		const n = Math.max(8, Math.round(curve.getLength() / TV_SPACING));
		const posts: THREE.Vector3[] = [];
		for (let i = 0; i < n; i++) {
			const u = i / n;
			const p = curve.getPointAt(u);
			const dir = curve.getTangentAt(u);
			const side = new THREE.Vector3(-dir.z, 0, dir.x);
			// the side further from the circuit's centre is the outside
			const a = p.clone().addScaledVector(side, HALF + 32);
			const b = p.clone().addScaledVector(side, -(HALF + 32));
			const post = a.lengthSq() > b.lengthSq() ? a : b;
			post.y = 14;
			posts.push(post);
		}
		return posts;
	}, [pts]);
}

/** dusk gradient: the onboard and TV cameras look at the horizon */
function Sky({ radius }: { radius: number }) {
	const material = useMemo(
		() =>
			new THREE.ShaderMaterial({
				side: THREE.BackSide,
				depthWrite: false,
				fog: false,
				uniforms: {
					top: { value: new THREE.Color("#05060a") },
					horizon: { value: new THREE.Color("#2a303c") },
				},
				vertexShader: `varying float vH;
					void main() {
						vH = normalize(position).y;
						gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
					}`,
				fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying float vH;
					void main() {
						gl_FragColor = vec4(mix(horizon, top, pow(clamp(vH, 0.0, 1.0), 0.45)), 1.0);
						#include <tonemapping_fragment>
						#include <colorspace_fragment>
					}`,
			}),
		[],
	);
	useEffect(() => () => material.dispose(), [material]);
	return (
		<mesh material={material} renderOrder={-1}>
			<sphereGeometry args={[radius, 32, 16]} />
		</mesh>
	);
}

/** the road, white edge lines and striped kerbs, built along the centre line */
function TrackRibbon({ line }: { line: TrackLine | null }) {
	const parts = useMemo(() => {
		if (!line) return null;
		const n = line.n;
		const strip = (
			inner: number,
			outer: number,
			y: number,
			colour?: (i: number) => [number, number, number],
		) => {
			const pos: number[] = [];
			const col: number[] = [];
			const idx: number[] = [];
			for (let i = 0; i <= n; i++) {
				const { x, z, tx, tz } = line.at(i % n, 0);
				pos.push(
					x - tz * inner,
					y,
					z + tx * inner,
					x - tz * outer,
					y,
					z + tx * outer,
				);
				if (colour) {
					const c = colour(i);
					col.push(...c, ...c);
				}
				if (i < n) {
					const k = i * 2;
					idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
				}
			}
			const g = new THREE.BufferGeometry();
			g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
			if (colour)
				g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
			g.setIndex(idx);
			g.computeVertexNormals();
			return g;
		};
		// kerb stripes every ~4 m (two samples), red and white
		const stripe = (i: number): [number, number, number] =>
			Math.floor(i / 2) % 2 ? [0.86, 0.12, 0.14] : [0.92, 0.92, 0.92];
		return {
			road: strip(-HALF, HALF, 0.05),
			lines: [
				strip(HALF - 0.9, HALF - 0.3, 0.07),
				strip(-HALF + 0.3, -HALF + 0.9, 0.07),
			],
			kerbs: [
				strip(HALF, HALF + 2.2, 0.06, stripe),
				strip(-HALF - 2.2, -HALF, 0.06, stripe),
			],
		};
	}, [line]);

	useEffect(
		() => () => {
			if (!parts) return;
			for (const g of [parts.road, ...parts.lines, ...parts.kerbs]) g.dispose();
		},
		[parts],
	);

	if (!parts) return null;
	return (
		<group>
			<mesh geometry={parts.road} receiveShadow>
				<meshStandardMaterial
					color="#2a2c33"
					roughness={0.92}
					side={THREE.DoubleSide}
				/>
			</mesh>
			{parts.lines.map((g) => (
				<mesh key={g.uuid} geometry={g}>
					<meshBasicMaterial color="#d9dce3" side={THREE.DoubleSide} />
				</mesh>
			))}
			{parts.kerbs.map((g) => (
				<mesh key={g.uuid} geometry={g}>
					<meshStandardMaterial
						vertexColors
						roughness={0.7}
						side={THREE.DoubleSide}
					/>
				</mesh>
			))}
		</group>
	);
}

function StartLine({ line }: { line: TrackLine | null }) {
	if (!line) return null;
	const { x, z, tx, tz } = line.at(0, 0);
	const angle = Math.atan2(-tz, tx);
	return (
		<mesh position={[x, 0.08, z]} rotation={[-Math.PI / 2, 0, angle]}>
			<planeGeometry args={[3, HALF * 2]} />
			<meshBasicMaterial color="#ffffff" />
		</mesh>
	);
}

type CarRefs = React.RefObject<Map<number, THREE.Group>>;

/**
 * Moves every car to where it was at the clock's time. Frame callbacks run in
 * mount order, and the scene mounts this first, then the camera rig, then the
 * cars' labels: so the camera sees this frame's cars, and the labels face
 * this frame's camera (a TV cut would otherwise show them mirrored for a frame).
 */
/**
 * Two cars closer than this along the track (drawn metres: a car drawn near
 * the camera is ~7 m long) are kept at least SEP_WIDTH apart sideways.
 */
const SEP_LENGTH = 9;
const SEP_WIDTH = 3.4;
/** half the gap between the grid's two columns, real metres */
const GRID_OFFSET = 2.75;
/** metres after which a car is racing, no longer in its grid slot */
const GRID_FADE = 250;
/** the start is in the first minutes of the session */
const GRID_WINDOW = 900;

/** grid slot of each driver: their position before the session's first second */
function useGrid(meta: ReplayMeta) {
	return useMemo(() => {
		const out = new Map<number, number>();
		if (!/race|sprint/i.test(`${meta.session.type} ${meta.session.name}`))
			return out;
		for (const d of meta.drivers) {
			const first = d.positions[0];
			if (first && first[0] <= 0 && first[1] > 0) out.set(d.number, first[1]);
		}
		return out;
	}, [meta]);
}

function CarMotion({
	meta,
	store,
	clock,
	toWorld,
	line,
	refs,
}: {
	meta: ReplayMeta;
	store: FrameStore;
	clock: React.RefObject<Clock>;
	toWorld: (x: number, y: number) => [number, number];
	line: TrackLine | null;
	refs: CarRefs;
}) {
	const headings = useRef(new Map<number, number>());
	const grid = useGrid(meta);
	/** where each car stood on the grid, projected on the line */
	const slots = useRef(new Map<number, Projection>());
	/** when each car had left the grid behind (seen during playback) */
	const launched = useRef(new Map<number, number>());
	/** each car's segment on the line last frame, to search from */
	const hints = useRef(new Map<number, number>());

	const lastT = useRef(0);
	/** sideways nudge (drawn metres) keeping each car clear of the others */
	const nudges = useRef(new Map<number, number>());

	/** a raw OpenF1 position on the line, with its grid-slot offset */
	const project = (n: number, raw: [number, number], save: boolean) => {
		if (!line) return null;
		const [x, z] = toWorld(raw[0], raw[1]);
		const p = line.project(x, z, hints.current.get(n) ?? -1);
		if (save) hints.current.set(n, p.i);
		const side = gridSide(n, p);
		return side ? { ...p, d: p.d + side } : p;
	};

	/** where a car is drawn: on the widened track, or as-is with no line */
	const place = (
		raw: [number, number],
		p: Projection | null,
		extra: number,
	) => {
		if (line && p) return line.place(p, extra);
		const [x, z] = toWorld(raw[0], raw[1]);
		return { x, z, tx: 0, tz: 0 };
	};

	/**
	 * The grid is two staggered columns, but the timing feed snaps every car
	 * to one line, so the grid would be single file. Put each car on its
	 * side of its grid slot (odd slots left, even right) and fade that out
	 * over the first couple of hundred metres, once it's racing.
	 */
	const gridSide = (n: number, p: Projection) => {
		const t = clock.current?.t ?? 0;
		const slot = grid.get(n);
		if (!line || slot === undefined || t > GRID_WINDOW) return 0;
		if ((launched.current.get(n) ?? Number.POSITIVE_INFINITY) <= t) return 0;
		let home = slots.current.get(n);
		if (!home) {
			const at0 = store.position(n, 0);
			if (!at0) return 0;
			const [x, z] = toWorld(at0[0], at0[1]);
			home = line.project(x, z);
			slots.current.set(n, home);
		}
		let gone = line.ahead(home, p);
		// a metre or two behind its own slot (position noise) is still on it
		if (gone > line.n * line.step - 50) gone = 0;
		if (gone > GRID_FADE) {
			if (!launched.current.has(n)) launched.current.set(n, t);
			return 0;
		}
		const w = 1 - THREE.MathUtils.smoothstep(gone, 20, GRID_FADE);
		return (slot % 2 === 1 ? 1 : -1) * GRID_OFFSET * w;
	};

	/** stopped: moved less than 2 m over the last 3 s */
	const stopped = (n: number, t: number, here: [number, number]) => {
		const before = store.position(n, t - 3);
		if (!before) return false;
		return Math.hypot(here[0] - before[0], here[1] - before[1]) / 10 < 2;
	};

	useFrame((_, dt) => {
		const t = clock.current?.t ?? 0;
		// smoothing runs on replay time, so a car turns in step with its
		// corner at 16x as at 1x; after a seek, cars snap to their new heading
		const step = Math.abs(t - lastT.current);
		lastT.current = t;
		const seek = step > 5;
		const turn = seek ? 1 : 1 - Math.exp(-step * 12);
		// paused, a nudge still settles (it's not motion)
		const ease = seek ? 1 : 1 - Math.exp(-Math.max(step, dt) * 4);

		// 1. where each running car is on the line
		const cars: {
			n: number;
			g: THREE.Group;
			raw: [number, number];
			p: Projection | null;
			rawNext: [number, number] | null;
			next: Projection | null;
		}[] = [];
		for (const d of meta.drivers) {
			const g = refs.current.get(d.number);
			if (!g) continue;
			const raw = store.position(d.number, t);
			// a retired car is gone once it has stopped (or, at the latest, a
			// couple of minutes after it retired): marshals don't leave it on track
			const retired =
				isOut(d, t) &&
				d.retiredAt !== null &&
				(t > d.retiredAt + RETIRED_CAP ||
					(raw !== null && t > d.retiredAt + 10 && stopped(d.number, t, raw)));
			if (!raw || retired) {
				g.visible = false;
				hints.current.delete(d.number);
				nudges.current.delete(d.number);
				continue;
			}
			const rawNext = store.position(d.number, t + 0.4);
			cars.push({
				n: d.number,
				g,
				raw,
				p: project(d.number, raw, true),
				rawNext,
				next: rawNext ? project(d.number, rawNext, false) : null,
			});
		}

		// 2. keep cars from driving through each other. The timing feed snaps
		// every car to about the same line, so two cars side by side (an
		// overtake, the run to turn 1) would be drawn on top of each other.
		// Cars overlapping along the track are pushed apart sideways, each
		// towards the side the data has it on, eased in and out.
		const target = new Map<number, number>();
		if (line) {
			const lap = line.n * line.step;
			for (let i = 0; i < cars.length; i++) {
				const a = cars[i]!;
				if (!a.p) continue;
				const wa = widenOffset(a.p.d);
				if (Math.abs(wa) > HALF) continue; // in the pit lane
				for (let j = i + 1; j < cars.length; j++) {
					const b = cars[j]!;
					if (!b.p) continue;
					const wb = widenOffset(b.p.d);
					if (Math.abs(wb) > HALF) continue;
					let along = line.ahead(a.p, b.p);
					if (along > lap / 2) along -= lap;
					if (Math.abs(along) >= SEP_LENGTH) continue;
					const gap = wb - wa;
					if (Math.abs(gap) >= SEP_WIDTH) continue;
					// b goes left of a (+1) or right (-1): the data's side if it
					// has one, else whichever side they're already easing to
					const was =
						(nudges.current.get(b.n) ?? 0) - (nudges.current.get(a.n) ?? 0);
					const side =
						Math.abs(gap) > 0.3
							? Math.sign(gap)
							: Math.abs(was) > 0.05
								? Math.sign(was)
								: a.n < b.n
									? 1
									: -1;
					const weight =
						1 -
						THREE.MathUtils.smoothstep(
							Math.abs(along),
							SEP_LENGTH * 0.6,
							SEP_LENGTH,
						);
					const push = ((SEP_WIDTH - side * gap) / 2) * weight;
					target.set(a.n, (target.get(a.n) ?? 0) - side * push);
					target.set(b.n, (target.get(b.n) ?? 0) + side * push);
				}
			}
		}

		// 3. draw
		for (const c of cars) {
			const base = c.p ? widenOffset(c.p.d) : 0;
			// stay on the road
			const room = HALF - 1.3;
			const want = THREE.MathUtils.clamp(
				target.get(c.n) ?? 0,
				-room - base,
				room - base,
			);
			const nudge = THREE.MathUtils.lerp(
				nudges.current.get(c.n) ?? 0,
				want,
				ease,
			);
			nudges.current.set(c.n, nudge);
			const g = c.g;
			const here = place(c.raw, c.p, nudge);
			g.visible = true;
			g.position.set(here.x, 0.05, here.z);
			const next = c.rawNext ? place(c.rawNext, c.next, nudge) : null;
			// moving: face where the car is going; standing (the grid, a pit box):
			// face along the track instead of whichever way the scene started
			const moving = next && Math.hypot(next.x - here.x, next.z - here.z) > 0.6;
			const heading = moving
				? Math.atan2(-(next.z - here.z), next.x - here.x)
				: Math.atan2(-here.tz, here.tx);
			const prev = headings.current.get(c.n);
			if (prev === undefined || !line) {
				headings.current.set(c.n, heading);
				g.rotation.y = heading;
			} else {
				// shortest-path smoothing of the heading
				let diff = heading - prev;
				diff = Math.atan2(Math.sin(diff), Math.cos(diff));
				const h = prev + diff * turn;
				headings.current.set(c.n, h);
				g.rotation.y = h;
			}
		}
	});

	return null;
}

function Cars({
	meta,
	clock,
	follow,
	mode,
	refs,
	onPick,
}: {
	meta: ReplayMeta;
	clock: React.RefObject<Clock>;
	follow: number | null;
	mode: CameraMode;
	refs: CarRefs;
	onPick: (n: number) => void;
}) {
	const riding = follow !== null && mode !== "overview";
	const labels = useRef(new Map<number, THREE.Group>());
	const rings = useRef(new Map<number, THREE.Mesh>());
	/** the scaled part of each car: model and ring (labels size themselves) */
	const bodies = useRef(new Map<number, THREE.Group>());
	/** each driver's overtakes, given or taken, by time */
	const battles = useMemo(() => {
		const m = new Map<number, number[]>();
		for (const o of meta.overtakes)
			for (const n of [o.by, o.on]) {
				const list = m.get(n) ?? [];
				list.push(o.t);
				m.set(n, list);
			}
		return m;
	}, [meta]);

	useFrame(({ camera, clock: frameClock }) => {
		const t = clock.current?.t ?? 0;
		// a car in an overtake (from 3 s before to 3 s after) gets a pulsing
		// ring, even riding along (up the road: one next to the camera would
		// fill the shot); otherwise rings show only on the map view
		for (const [n, ring] of rings.current) {
			const fight =
				battles.get(n)?.some((x) => t > x - 3 && t < x + 3) ?? false;
			const car = refs.current.get(n);
			const far = car ? camera.position.distanceTo(car.position) > 45 : false;
			ring.visible = !riding || (fight && far && n !== follow);
			const pulse = fight
				? 1.15 + 0.2 * Math.sin(frameClock.elapsedTime * 9)
				: 1;
			ring.scale.setScalar(pulse);
			(ring.material as THREE.MeshBasicMaterial).opacity = fight ? 1 : 0.8;
		}
		// labels keep their size far away but shrink up close, where a
		// fixed-size label next to the camera would fill the view
		for (const [n, body] of bodies.current) {
			const car = refs.current.get(n);
			if (!car) continue;
			const dist = camera.position.distanceTo(car.position);
			const ridden = riding && n === follow;
			const s = ridden ? RIDE_SCALE : carScale(dist);
			body.scale.setScalar(s);
			// riding along, a car right behind the ridden one has the camera
			// inside it: leave it out of the shot rather than film its insides
			body.visible = ridden || !riding || dist > 9;
			const label = labels.current.get(n);
			if (!label) continue;
			// right beside the camera a label can't be read anyway; riding
			// along, far-off cars are specks on the horizon whose labels only
			// pile up on each other: label the cars around the camera
			label.visible = dist > 25 && (!riding || dist < 320);
			label.scale.setScalar(THREE.MathUtils.clamp(dist / 260, 0.12, 1));
			// sit the label just above the car at whatever size it's drawn
			label.position.y = 1.6 * s + 1.5;
		}
	});

	return (
		<>
			{meta.drivers.map((d) => {
				const livery = { primary: d.colour, secondary: "#151515" };
				const ridden = riding && follow === d.number;
				const low = <CarModel team={d.team} livery={livery} detail="low" />;
				return (
					// biome-ignore lint/a11y/noStaticElementInteractions: three.js object, not a DOM element
					<group
						key={d.number}
						ref={(g) => {
							if (g) refs.current.set(d.number, g);
						}}
						onClick={(e) => {
							e.stopPropagation();
							onPick(d.number);
						}}
					>
						<group
							ref={(b) => {
								if (b) bodies.current.set(d.number, b);
								else bodies.current.delete(d.number);
							}}
						>
							{/* the car the camera rides with gets the full-detail model */}
							{ridden ? (
								<CarModel
									team={d.team}
									livery={livery}
									detail="high"
									loading={low}
								/>
							) : (
								low
							)}
							{/* rings mark cars on the map and pulse in an overtake (see useFrame) */}
							<mesh
								ref={(m) => {
									if (m) rings.current.set(d.number, m);
									else rings.current.delete(d.number);
								}}
								rotation={[-Math.PI / 2, 0, 0]}
								position={[0, 0.12, 0]}
							>
								<ringGeometry args={[3, 3.8, 40]} />
								<meshBasicMaterial
									color={d.colour}
									transparent
									opacity={0.8}
									toneMapped={false}
								/>
							</mesh>
						</group>
						{/* no label on the ridden car: it would fill the view */}
						{!ridden && (
							<group
								position={[0, 9, 0]}
								ref={(g) => {
									if (g) labels.current.set(d.number, g);
									else labels.current.delete(d.number);
								}}
							>
								<Billboard>
									<Text
										fontSize={9}
										color="white"
										outlineWidth={0.4}
										outlineColor="#000"
										anchorX="center"
										anchorY="bottom"
									>
										{d.code}
									</Text>
								</Billboard>
							</group>
						)}
					</group>
				);
			})}
		</>
	);
}

/** Moves the camera for every mode except overview, where the user orbits. */
function CameraRig({
	mode,
	follow,
	refs,
	posts,
}: {
	mode: CameraMode;
	follow: number | null;
	refs: CarRefs;
	posts: THREE.Vector3[];
}) {
	const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
	const controls = useThree((s) => s.controls) as unknown as {
		target: THREE.Vector3;
		update: () => void;
	} | null;
	/** chase: camera offset from the car, smoothed so turns swing it gently */
	const chase = useRef<THREE.Vector3 | null>(null);
	const look = useRef(new THREE.Vector3());
	const post = useRef(-1);
	/** clock.elapsedTime of the last TV cut */
	const cutAt = useRef(0);
	const tmp = useMemo(
		() => ({
			a: new THREE.Vector3(),
			b: new THREE.Vector3(),
		}),
		[],
	);

	// per-mode lens; when handing back to the orbit, aim it at the car we rode with
	useEffect(() => {
		camera.fov = FOV[mode];
		camera.near = mode === "onboard" ? 0.3 : 1;
		camera.updateProjectionMatrix();
		chase.current = null;
		post.current = -1;
		if (mode === "overview" && controls && follow !== null) {
			const g = refs.current.get(follow);
			if (g) {
				controls.target.set(g.position.x, 4, g.position.z);
				controls.update();
			}
		}
	}, [mode, follow, camera, controls, refs]);

	useFrame(({ clock }, dt) => {
		if (mode === "overview" || follow === null) return;
		const g = refs.current.get(follow);
		if (!g?.visible) return;
		const { x, z } = g.position;
		const h = g.rotation.y;
		const fx = Math.cos(h);
		const fz = -Math.sin(h);

		if (mode === "onboard") {
			// rigidly bolted to the car, like the real T-cam
			camera.position.set(
				x + fx * TCAM.x * RIDE_SCALE,
				TCAM.y * RIDE_SCALE,
				z + fz * TCAM.x * RIDE_SCALE,
			);
			camera.lookAt(
				x + fx * TCAM_LOOK.x * RIDE_SCALE,
				TCAM_LOOK.y * RIDE_SCALE,
				z + fz * TCAM_LOOK.x * RIDE_SCALE,
			);
			return;
		}

		if (mode === "chase") {
			const swing = 1 - Math.exp(-dt * 4);
			const behind = tmp.a.set(-fx * 15, 5.5, -fz * 15);
			if (!chase.current) chase.current = behind.clone();
			else chase.current.lerp(behind, swing);
			// position = car + offset: the camera never lags behind a fast car
			camera.position.set(
				x + chase.current.x,
				chase.current.y,
				z + chase.current.z,
			);
			camera.lookAt(x + fx * 10, 1.2, z + fz * 10);
			return;
		}

		// tv: cut to the nearest trackside post, with hysteresis so it doesn't flicker
		if (!posts.length) return;
		const car = tmp.b.set(x, 3, z);
		let best = 0;
		let bestD = Number.POSITIVE_INFINITY;
		for (let i = 0; i < posts.length; i++) {
			const d = posts[i]!.distanceToSquared(car);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		// cut when another post is clearly closer, but hold each shot a moment
		// (at 16x the car passes a post every half second); a car that has run
		// far from the post (rewind, teleport after a red flag) cuts at once
		const cur = post.current;
		const curD =
			cur < 0 ? Number.POSITIVE_INFINITY : posts[cur]!.distanceTo(car);
		const held = clock.elapsedTime - cutAt.current;
		const cut =
			cur < 0 ||
			curD > TV_SPACING * 2 ||
			(held > TV_MIN_SHOT && bestD < (curD * 0.7) ** 2);
		if (cut) {
			cutAt.current = clock.elapsedTime;
			post.current = best;
			look.current.copy(car);
		}
		const p = posts[post.current]!;
		camera.position.copy(p);
		// the operator pans smoothly; after a cut the shot starts on the car
		look.current.lerp(car, 1 - Math.exp(-dt * 8));
		camera.lookAt(look.current);
		// zoom so the car stays about the same size in frame
		const dist = p.distanceTo(car);
		const fov = THREE.MathUtils.clamp(
			THREE.MathUtils.radToDeg(2 * Math.atan(11 / dist)),
			6,
			55,
		);
		camera.fov = cut ? fov : THREE.MathUtils.lerp(camera.fov, fov, 0.15);
		camera.updateProjectionMatrix();
	});

	return null;
}

function CornerLabels({
	meta,
	toWorld,
}: {
	meta: ReplayMeta;
	toWorld: (x: number, y: number) => [number, number];
}) {
	return (
		<>
			{meta.circuit?.corners.map((c) => {
				const [x, z] = toWorld(c.x, c.y);
				return (
					<Text
						key={`${c.number}${c.letter ?? ""}`}
						position={[x, 0.2, z]}
						rotation={[-Math.PI / 2, 0, 0]}
						fontSize={9}
						color="#8a8f99"
						anchorX="center"
						anchorY="middle"
					>
						{`${c.number}${c.letter ?? ""}`}
					</Text>
				);
			})}
		</>
	);
}

export default function ReplayScene({
	meta,
	store,
	clock,
	follow,
	mode,
	onPick,
}: {
	meta: ReplayMeta;
	store: FrameStore;
	clock: React.RefObject<Clock>;
	follow: number | null;
	mode: CameraMode;
	onPick: (n: number) => void;
}) {
	const { toWorld, pts, line } = useTrack(meta);
	const posts = useTvPosts(pts);
	const refs = useRef(new Map<number, THREE.Group>());
	const radius = useMemo(
		() => pts.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.z)), 200),
		[pts],
	);
	useEffect(() => preloadReplayModels(meta.drivers.map((d) => d.team)), [meta]);

	return (
		<Canvas
			dpr={[1, 1.75]}
			camera={{
				position: [radius * 0.2, radius * 1.1, radius * 1.0],
				fov: FOV.overview,
				near: 1,
				far: radius * 8,
			}}
		>
			<color attach="background" args={["#0b0c0f"]} />
			<fog attach="fog" args={["#1a1e26", radius * 1.5, radius * 4]} />
			<Sky radius={radius * 6} />
			<hemisphereLight args={["#b9c4d6", "#1a1c20", 0.6]} />
			<directionalLight
				position={[radius, radius * 1.5, radius * 0.5]}
				intensity={1.6}
			/>
			<Environment resolution={64}>
				<Lightformer
					form="rect"
					intensity={2}
					position={[0, 10, 0]}
					rotation-x={Math.PI / 2}
					scale={[20, 20, 1]}
				/>
			</Environment>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
				<planeGeometry args={[radius * 8, radius * 8]} />
				<meshStandardMaterial color="#15171b" roughness={1} />
			</mesh>
			<gridHelper
				args={[radius * 6, 60, "#22252b", "#1b1d22"]}
				position={[0, -0.02, 0]}
			/>
			<TrackRibbon line={line} />
			<StartLine line={line} />
			<CornerLabels meta={meta} toWorld={toWorld} />
			{/* order matters: cars move, then the camera, then labels face it */}
			<CarMotion
				meta={meta}
				store={store}
				clock={clock}
				toWorld={toWorld}
				line={line}
				refs={refs}
			/>
			<CameraRig mode={mode} follow={follow} refs={refs} posts={posts} />
			<Cars
				meta={meta}
				clock={clock}
				follow={follow}
				mode={mode}
				refs={refs}
				onPick={onPick}
			/>
			<OrbitControls
				makeDefault
				enabled={mode === "overview"}
				maxPolarAngle={Math.PI / 2.1}
				minDistance={20}
				maxDistance={radius * 4}
				enableDamping
			/>
		</Canvas>
	);
}
