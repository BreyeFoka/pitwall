"use client";

import { useMemo } from "react";
import * as THREE from "three";

/**
 * A procedurally built, generic open-wheel race car (no third-party model, no
 * team trademarks). Forward is +X, up is +Y. Real-world scale: ~5.6 m long.
 *
 * `detail="low"` drops the small parts for the 20-car replay.
 */
export type CarLivery = {
	primary: string;
	secondary?: string;
	accent?: string;
	tyre?: string;
};

const carbon = new THREE.MeshStandardMaterial({
	color: "#141414",
	roughness: 0.55,
	metalness: 0.3,
});
const rubber = new THREE.MeshStandardMaterial({
	color: "#0b0b0b",
	roughness: 0.9,
});
const rimMat = new THREE.MeshStandardMaterial({
	color: "#2a2a2a",
	roughness: 0.35,
	metalness: 0.8,
});
const visor = new THREE.MeshStandardMaterial({
	color: "#050505",
	roughness: 0.1,
	metalness: 0.9,
});

function sideProfile() {
	// monocoque + engine cover seen from the side (x forward, y up)
	const s = new THREE.Shape();
	s.moveTo(2.75, 0.12); // nose tip
	s.bezierCurveTo(2.4, 0.16, 1.6, 0.42, 1.0, 0.52); // nose rising to cockpit
	s.lineTo(0.55, 0.62);
	s.lineTo(0.2, 0.66); // cockpit rim
	s.lineTo(-0.15, 0.95); // airbox
	s.lineTo(-0.45, 0.98);
	s.bezierCurveTo(-1.2, 0.8, -1.7, 0.5, -2.2, 0.38); // engine cover sloping down
	s.lineTo(-2.35, 0.2);
	s.lineTo(-2.35, 0.08);
	s.lineTo(2.75, 0.08);
	return s;
}

function sidepodPlan() {
	// sidepod seen from above (x forward, y = lateral)
	const s = new THREE.Shape();
	s.moveTo(0.55, 0);
	s.lineTo(0.55, 0.42);
	s.bezierCurveTo(0.2, 0.5, -0.6, 0.48, -1.3, 0.3);
	s.lineTo(-1.6, 0.18);
	s.lineTo(-1.6, 0);
	return s;
}

function Wheel({
	position,
	front,
	tyre,
}: {
	position: [number, number, number];
	front: boolean;
	tyre: string;
}) {
	const r = 0.36;
	const w = front ? 0.34 : 0.4;
	return (
		<group position={position} rotation={[Math.PI / 2, 0, 0]}>
			<mesh material={rubber} castShadow>
				<cylinderGeometry args={[r, r, w, 28]} />
			</mesh>
			<mesh material={rimMat} position={[0, 0.002, 0]}>
				<cylinderGeometry args={[r * 0.62, r * 0.62, w + 0.01, 20]} />
			</mesh>
			{/* compound sidewall stripe */}
			{[1, -1].map((side) => (
				<mesh
					key={side}
					position={[0, (side * (w + 0.012)) / 2, 0]}
					rotation={[Math.PI / 2, 0, 0]}
				>
					<torusGeometry args={[r * 0.8, 0.012, 6, 40]} />
					<meshStandardMaterial
						color={tyre}
						emissive={tyre}
						emissiveIntensity={0.25}
					/>
				</mesh>
			))}
		</group>
	);
}

export function F1Car({
	livery,
	detail = "high",
	...props
}: {
	livery: CarLivery;
	detail?: "high" | "low";
} & React.ComponentProps<"group">) {
	const paint = useMemo(
		() =>
			new THREE.MeshPhysicalMaterial({
				color: livery.primary,
				roughness: 0.28,
				metalness: 0.35,
				clearcoat: 1,
				clearcoatRoughness: 0.15,
			}),
		[livery.primary],
	);
	const secondary = useMemo(
		() =>
			new THREE.MeshStandardMaterial({
				color: livery.secondary ?? "#1a1a1a",
				roughness: 0.45,
				metalness: 0.3,
			}),
		[livery.secondary],
	);
	const accent = useMemo(
		() =>
			new THREE.MeshStandardMaterial({
				color: livery.accent ?? "#f5f5f5",
				roughness: 0.4,
			}),
		[livery.accent],
	);
	const tyre = livery.tyre ?? "#e8002d";

	const body = useMemo(() => {
		const g = new THREE.ExtrudeGeometry(sideProfile(), {
			depth: 0.62,
			bevelEnabled: true,
			bevelThickness: 0.06,
			bevelSize: 0.06,
			bevelSegments: 3,
			curveSegments: 18,
		});
		g.translate(0, 0, -0.31);
		return g;
	}, []);
	const pod = useMemo(() => {
		const g = new THREE.ExtrudeGeometry(sidepodPlan(), {
			depth: 0.32,
			bevelEnabled: true,
			bevelThickness: 0.08,
			bevelSize: 0.06,
			bevelSegments: 3,
			curveSegments: 14,
		});
		g.rotateX(Math.PI / 2); // lay flat: shape y -> world z
		g.translate(0, 0.46, 0);
		return g;
	}, []);

	const low = detail === "low";

	return (
		<group {...props}>
			{/* floor + plank */}
			<mesh
				material={carbon}
				position={[-0.1, 0.06, 0]}
				castShadow
				receiveShadow
			>
				<boxGeometry args={[4.4, 0.04, 1.6]} />
			</mesh>
			{/* monocoque / engine cover */}
			<mesh geometry={body} material={paint} castShadow />
			{/* sidepods */}
			<mesh geometry={pod} material={paint} position={[0, 0, 0.3]} castShadow />
			<mesh
				geometry={pod}
				material={paint}
				position={[0, 0, -0.3]}
				scale={[1, 1, -1]}
				castShadow
			/>
			{/* cockpit opening */}
			<mesh material={carbon} position={[0.35, 0.68, 0]}>
				<boxGeometry args={[0.6, 0.04, 0.42]} />
			</mesh>
			{/* driver helmet */}
			<mesh material={accent} position={[0.18, 0.78, 0]} castShadow>
				<sphereGeometry args={[0.13, 20, 16]} />
			</mesh>
			<mesh material={visor} position={[0.27, 0.8, 0]} scale={[0.5, 0.4, 0.9]}>
				<sphereGeometry args={[0.12, 16, 12]} />
			</mesh>
			{/* halo */}
			{!low && (
				<group position={[0.32, 0.86, 0]}>
					<mesh material={carbon} rotation={[Math.PI / 2, 0, 0]}>
						<torusGeometry args={[0.32, 0.025, 8, 32, Math.PI]} />
					</mesh>
					<mesh
						material={carbon}
						position={[0.42, -0.12, 0]}
						rotation={[0, 0, -0.5]}
					>
						<cylinderGeometry args={[0.025, 0.03, 0.3, 8]} />
					</mesh>
				</group>
			)}
			{/* shark fin */}
			<mesh material={secondary} position={[-1.1, 0.88, 0]} castShadow>
				<boxGeometry args={[1.4, 0.22, 0.02]} />
			</mesh>
			{/* front wing: main plane + flaps + endplates */}
			<group position={[2.55, 0.1, 0]}>
				<mesh material={secondary} castShadow>
					<boxGeometry args={[0.45, 0.025, 1.9]} />
				</mesh>
				{!low &&
					[0, 1, 2].map((i) => (
						<mesh
							key={i}
							material={i === 2 ? paint : secondary}
							position={[-0.12 - i * 0.1, 0.05 + i * 0.045, 0]}
							rotation={[0, 0, 0.18 + i * 0.1]}
						>
							<boxGeometry args={[0.16, 0.012, 1.8 - i * 0.12]} />
						</mesh>
					))}
				{[0.95, -0.95].map((z) => (
					<mesh key={z} material={paint} position={[-0.1, 0.1, z]}>
						<boxGeometry args={[0.55, 0.22, 0.02]} />
					</mesh>
				))}
			</group>
			{/* rear wing */}
			<group position={[-2.2, 0.92, 0]}>
				<mesh material={paint} castShadow>
					<boxGeometry args={[0.35, 0.03, 1.0]} />
				</mesh>
				<mesh
					material={secondary}
					position={[0.05, 0.12, 0]}
					rotation={[0, 0, 0.35]}
				>
					<boxGeometry args={[0.22, 0.02, 1.0]} />
				</mesh>
				{[0.51, -0.51].map((z) => (
					<mesh key={z} material={secondary} position={[0, -0.12, z]}>
						<boxGeometry args={[0.55, 0.5, 0.025]} />
					</mesh>
				))}
				<mesh material={carbon} position={[0.1, -0.4, 0]}>
					<boxGeometry args={[0.06, 0.6, 0.06]} />
				</mesh>
			</group>
			{/* diffuser */}
			{!low && (
				<mesh
					material={carbon}
					position={[-2.25, 0.16, 0]}
					rotation={[0, 0, -0.35]}
				>
					<boxGeometry args={[0.5, 0.03, 1.0]} />
				</mesh>
			)}
			{/* suspension arms */}
			{!low &&
				[
					[1.75, 0.38],
					[-1.75, 0.4],
				].map(([x, y]) =>
					[0.55, -0.55].map((z) => (
						<mesh
							key={`${x}${z}`}
							material={carbon}
							position={[x!, y!, z * 0.95]}
							rotation={[0, 0, 0]}
						>
							<boxGeometry args={[0.06, 0.025, 0.6]} />
						</mesh>
					)),
				)}
			{/* wheels */}
			<Wheel position={[1.75, 0.36, 0.86]} front tyre={tyre} />
			<Wheel position={[1.75, 0.36, -0.86]} front tyre={tyre} />
			<Wheel position={[-1.75, 0.36, 0.84]} front={false} tyre={tyre} />
			<Wheel position={[-1.75, 0.36, -0.84]} front={false} tyre={tyre} />
		</group>
	);
}
