"use client";

import { motion } from "motion/react";
import { useMemo } from "react";

import { makeProjector, type Projector } from "@/lib/track";

type Corner = {
	number: number;
	letter?: string;
	x: number;
	y: number;
	angle: number;
};

/**
 * SVG circuit map. `outline` is drawn as the base track; `children` gets the
 * projector so callers can overlay coloured segments, cars or markers.
 */
export function TrackMap({
	outline,
	rotation,
	corners,
	height = 320,
	viewWidth = 800,
	viewHeight = 560,
	showCorners = true,
	animate = true,
	children,
}: {
	outline: readonly (readonly [number, number])[];
	rotation: number;
	corners?: Corner[];
	height?: number | string;
	viewWidth?: number;
	viewHeight?: number;
	showCorners?: boolean;
	animate?: boolean;
	children?: (p: Projector) => React.ReactNode;
}) {
	const proj = useMemo(
		() => makeProjector(outline, rotation, viewWidth, viewHeight, 36),
		[outline, rotation, viewWidth, viewHeight],
	);
	const d = useMemo(() => {
		if (!outline.length) return "";
		return `${outline
			.map(([x, y], i) => {
				const [sx, sy] = proj.project(x, y);
				return `${i ? "L" : "M"}${sx.toFixed(1)},${sy.toFixed(1)}`;
			})
			.join(" ")} Z`;
	}, [outline, proj]);

	return (
		<svg
			viewBox={`0 0 ${viewWidth} ${viewHeight}`}
			className="w-full select-none"
			style={{ height }}
			role="img"
			aria-label="Circuit map"
		>
			<path
				d={d}
				fill="none"
				stroke="var(--border)"
				strokeWidth={18}
				strokeLinejoin="round"
			/>
			<motion.path
				d={d}
				fill="none"
				stroke="var(--muted-foreground)"
				strokeOpacity={0.55}
				strokeWidth={4}
				strokeLinejoin="round"
				initial={animate ? { pathLength: 0 } : false}
				animate={{ pathLength: 1 }}
				transition={{ duration: 1.4, ease: "easeInOut" }}
			/>
			{children?.(proj)}
			{showCorners &&
				corners?.map((c) => {
					const [x, y] = proj.project(c.x, c.y);
					// push the label outward along the corner's angle
					const a = ((c.angle + rotation) * Math.PI) / 180;
					const lx = x + Math.cos(a) * 28;
					const ly = y - Math.sin(a) * 28;
					return (
						<g key={`${c.number}${c.letter ?? ""}`}>
							<circle
								cx={lx}
								cy={ly}
								r={13}
								fill="var(--card)"
								stroke="var(--border)"
							/>
							<text
								x={lx}
								y={ly}
								textAnchor="middle"
								dominantBaseline="central"
								className="fill-muted-foreground font-mono"
								fontSize={13}
							>
								{c.number}
								{c.letter ?? ""}
							</text>
						</g>
					);
				})}
		</svg>
	);
}
