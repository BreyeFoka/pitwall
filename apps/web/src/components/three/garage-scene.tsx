"use client";

import {
	ContactShadows,
	Environment,
	Grid,
	Lightformer,
	OrbitControls,
	useProgress,
} from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";

import { CarModel } from "./car-model";
import type { CarLivery } from "./f1-car";

function Turntable({
	team,
	livery,
	spin,
}: {
	team: string | undefined;
	livery: CarLivery;
	spin: boolean;
}) {
	const ref = useRef<THREE.Group>(null);
	useFrame((_, dt) => {
		if (spin && ref.current) ref.current.rotation.y += dt * 0.25;
	});
	return (
		<group ref={ref}>
			<CarModel team={team} livery={livery} />
		</group>
	);
}

/** download progress of the car, over the canvas */
function LoadingBar() {
	const { active, progress } = useProgress();
	if (!active) return null;
	return (
		<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
			<div className="grid w-48 gap-2 text-center font-mono text-[11px] tracking-widest text-white/70 uppercase">
				Rolling the car out
				<div className="h-0.5 bg-white/15">
					<div
						className="h-full bg-white/80 transition-[width]"
						style={{ width: `${progress}%` }}
					/>
				</div>
			</div>
		</div>
	);
}

export default function GarageScene({
	team,
	livery,
	spin,
}: {
	team: string | undefined;
	livery: CarLivery;
	spin: boolean;
}) {
	return (
		<>
			<Canvas
				shadows
				dpr={[1, 2]}
				camera={{ position: [4.6, 2.1, 4.6], fov: 35 }}
				gl={{ antialias: true }}
			>
				<color attach="background" args={["#0c0d10"]} />
				<fog attach="fog" args={["#0c0d10", 12, 30]} />
				<ambientLight intensity={0.25} />
				<spotLight
					position={[4, 8, 4]}
					angle={0.5}
					penumbra={0.6}
					intensity={120}
					castShadow
					shadow-mapSize={[2048, 2048]}
				/>
				<spotLight
					position={[-6, 5, -3]}
					angle={0.6}
					penumbra={1}
					intensity={40}
					color={livery.primary}
				/>
				<Turntable team={team} livery={livery} spin={spin} />
				<ContactShadows
					position={[0, 0.001, 0]}
					opacity={0.75}
					scale={12}
					blur={2.2}
					far={3}
				/>
				<Grid
					position={[0, 0, 0]}
					args={[40, 40]}
					cellSize={0.5}
					cellThickness={0.6}
					cellColor="#24262c"
					sectionSize={2.5}
					sectionThickness={1}
					sectionColor="#3a3d45"
					fadeDistance={22}
					infiniteGrid
				/>
				{/* studio lighting built from light panels: no HDR download needed */}
				<Environment resolution={256}>
					<Lightformer
						form="rect"
						intensity={3}
						position={[0, 6, 0]}
						rotation-x={Math.PI / 2}
						scale={[10, 3, 1]}
					/>
					<Lightformer
						form="rect"
						intensity={1.5}
						position={[-6, 2, 0]}
						rotation-y={Math.PI / 2}
						scale={[10, 2, 1]}
					/>
					<Lightformer
						form="rect"
						intensity={1.5}
						position={[6, 2, 0]}
						rotation-y={-Math.PI / 2}
						scale={[10, 2, 1]}
					/>
					<Lightformer
						form="ring"
						intensity={2}
						color={livery.primary}
						position={[0, 3, -8]}
						scale={4}
					/>
				</Environment>
				<OrbitControls
					enablePan={false}
					minDistance={4}
					maxDistance={14}
					maxPolarAngle={Math.PI / 2.05}
					target={[0, 0.4, 0]}
				/>
			</Canvas>
			<LoadingBar />
		</>
	);
}
