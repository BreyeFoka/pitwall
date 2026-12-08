"use client";

import { useGLTF } from "@react-three/drei";
import { Component, type ReactNode, Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";

import { type CarModelChoice, carModelFor } from "@/lib/car-model";

import { type CarLivery, F1Car } from "./f1-car";

// Models are normalised like the procedural car: nose +X, +Y up, wheels on y = 0.

/** the stand-in chassis (RB22): its livery texture, repainted in the team colour */
const STAND_IN_PAINT = /^redbull_paint/;
/** the stand-in's Red Bull sponsor decals and number: hidden on other teams */
const STAND_IN_BRANDING = /^(redbull_decals|redbull_number)/;
/** tyre sidewall: its coloured Pirelli markings are recoloured per compound */
const SIDEWALL = /sidewall|t[iy]re_side/i;

function compoundSidewall(base: THREE.Material, colour: string) {
	const mat = base.clone() as THREE.MeshStandardMaterial;
	const uCompound = { value: new THREE.Color(colour) };
	mat.onBeforeCompile = (shader) => {
		shader.uniforms.uCompound = uCompound;
		shader.fragmentShader = shader.fragmentShader
			.replace(
				"#include <common>",
				"#include <common>\nuniform vec3 uCompound;",
			)
			.replace(
				"#include <map_fragment>",
				`#include <map_fragment>
				// the markings are coloured (red on most models, yellow on some) on grey
				// rubber: anything saturated is a marking, swap it for the compound colour
				float sat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))
					- min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
				float marking = smoothstep(0.12, 0.4, sat);
				diffuseColor.rgb = mix(diffuseColor.rgb, uCompound * 0.85, marking);`,
			);
	};
	mat.customProgramCacheKey = () => "pitwall-tyre-compound";
	return mat;
}

function RealCar({
	model,
	livery,
	detail,
}: {
	model: CarModelChoice;
	livery: CarLivery;
	detail: "high" | "low";
}) {
	const { scene } = useGLTF(model[detail]);

	const { car, owned } = useMemo(() => {
		const root = scene.clone(true);
		const owned: THREE.Material[] = [];
		const paint = model.accurate
			? null
			: new THREE.MeshPhysicalMaterial({
					name: "team_paint",
					color: livery.primary,
					roughness: 0.3,
					metalness: 0.4,
					clearcoat: 1,
					clearcoatRoughness: 0.12,
				});
		if (paint) owned.push(paint);
		const sidewalls = new Map<THREE.Material, THREE.Material>();

		root.traverse((o) => {
			if (!(o instanceof THREE.Mesh)) return;
			o.castShadow = true;
			o.receiveShadow = detail === "high";
			const mat = o.material as THREE.Material;
			if (paint && STAND_IN_PAINT.test(mat.name)) o.material = paint;
			else if (paint && STAND_IN_BRANDING.test(mat.name)) o.visible = false;
			else if (livery.tyre && SIDEWALL.test(mat.name)) {
				let s = sidewalls.get(mat);
				if (!s) {
					s = compoundSidewall(mat, livery.tyre);
					sidewalls.set(mat, s);
					owned.push(s);
				}
				o.material = s;
			}
		});
		return { car: root, owned };
	}, [scene, model.accurate, livery.primary, livery.tyre, detail]);

	// materials made here are ours to free; the model's own are shared via the cache
	useEffect(
		() => () => {
			for (const m of owned) m.dispose();
		},
		[owned],
	);

	return <primitive object={car} />;
}

/** If a model file is missing or broken, show the procedural car instead. */
class ModelBoundary extends Component<
	{ fallback: ReactNode; children: ReactNode },
	{ failed: boolean }
> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	componentDidCatch(error: unknown) {
		console.warn(
			"[pitwall] car model failed to load, using procedural car",
			error,
		);
	}
	render() {
		return this.state.failed ? this.props.fallback : this.props.children;
	}
}

/**
 * The team's own 2026 car in its real livery, or the stand-in chassis in the
 * team colour when no model of that car exists. Nothing (or `loading`) is
 * drawn while the file loads, so a placeholder car never flashes up.
 */
export function CarModel({
	team,
	livery,
	detail = "high",
	loading = null,
	...props
}: {
	team: string | undefined;
	livery: CarLivery;
	detail?: "high" | "low";
	/** shown while the file loads, e.g. the low-detail car while the high one arrives */
	loading?: ReactNode;
} & React.ComponentProps<"group">) {
	const model = carModelFor(team);
	return (
		<group {...props}>
			<ModelBoundary
				key={model.id}
				fallback={<F1Car livery={livery} detail={detail} />}
			>
				<Suspense fallback={loading}>
					<RealCar model={model} livery={livery} detail={detail} />
				</Suspense>
			</ModelBoundary>
		</group>
	);
}

/** start downloading every team's replay model before the cars appear */
export function preloadReplayModels(teams: (string | undefined)[]) {
	for (const file of new Set(teams.map((t) => carModelFor(t).low)))
		useGLTF.preload(file);
}
