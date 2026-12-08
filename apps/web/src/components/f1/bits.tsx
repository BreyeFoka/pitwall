"use client";

import { AlertCircleIcon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@pitwall/ui/components/badge";
import { Card, CardContent } from "@pitwall/ui/components/card";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@pitwall/ui/components/empty";
import { Skeleton } from "@pitwall/ui/components/skeleton";
import { Spinner } from "@pitwall/ui/components/spinner";
import { motion } from "motion/react";

import { compound } from "@/lib/colors";

export function TeamStripe({
	colour,
	className = "",
}: {
	colour: string;
	className?: string;
}) {
	return (
		<span
			className={`inline-block w-1 self-stretch ${className}`}
			style={{ background: colour }}
		/>
	);
}

export function DriverChip({
	code,
	colour,
	sub,
	className = "",
}: {
	code: string;
	colour: string;
	sub?: string;
	className?: string;
}) {
	return (
		<span className={`inline-flex items-stretch gap-2 ${className}`}>
			<TeamStripe colour={colour} />
			<span className="flex flex-col leading-tight">
				<span className="font-mono font-bold">{code}</span>
				{sub && (
					<span className="text-muted-foreground text-[11px]">{sub}</span>
				)}
			</span>
		</span>
	);
}

export function CompoundBadge({
	value,
	size = 18,
}: {
	value: string | null | undefined;
	size?: number;
}) {
	const c = compound(value);
	return (
		<span
			title={c.label}
			className="bg-background inline-flex shrink-0 items-center justify-center rounded-full border-[3px] font-mono font-bold"
			style={{
				borderColor: c.colour,
				width: size,
				height: size,
				fontSize: size * 0.45,
			}}
		>
			{c.letter}
		</span>
	);
}

export function StatTile({
	label,
	value,
	sub,
	icon,
	delay = 0,
}: {
	label: string;
	value: React.ReactNode;
	sub?: React.ReactNode;
	icon?: IconSvgElement;
	delay?: number;
}) {
	return (
		<motion.div
			initial={{ opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.35, delay }}
		>
			<Card className="h-full">
				<CardContent className="flex flex-col gap-1">
					<div className="text-muted-foreground flex items-center gap-2 text-xs tracking-wider uppercase">
						{icon && <HugeiconsIcon icon={icon} className="size-3.5" />}
						{label}
					</div>
					<div className="tabular font-mono text-2xl font-bold">{value}</div>
					{sub && <div className="text-muted-foreground text-xs">{sub}</div>}
				</CardContent>
			</Card>
		</motion.div>
	);
}

export function Loading({
	label = "Loading",
	height = 320,
}: {
	label?: string;
	height?: number;
}) {
	return (
		<div
			className="rounded-xl relative overflow-hidden border"
			style={{ height }}
		>
			<Skeleton className="absolute inset-0" />
			<div className="text-muted-foreground absolute inset-0 flex items-center justify-center gap-2 text-sm">
				<Spinner /> {label}
			</div>
		</div>
	);
}

export function ErrorState({
	title = "Couldn't load this",
	message,
}: {
	title?: string;
	message?: string;
}) {
	return (
		<Empty className="rounded-lg border">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<HugeiconsIcon icon={AlertCircleIcon} />
				</EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				{message && <EmptyDescription>{message}</EmptyDescription>}
			</EmptyHeader>
		</Empty>
	);
}

/** Small legend row: a swatch beside each label, text stays in text colour. */
export function Legend({
	items,
}: {
	items: { label: string; colour: string; dashed?: boolean }[];
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
			{items.map((i) => (
				<span key={i.label} className="inline-flex items-center gap-1.5">
					<span
						className="inline-block h-0.5 w-4"
						style={{
							background: i.dashed
								? `repeating-linear-gradient(90deg, ${i.colour} 0 4px, transparent 4px 7px)`
								: i.colour,
						}}
					/>
					<span className="font-mono">{i.label}</span>
				</span>
			))}
		</div>
	);
}

export function FlagBadge({ flag }: { flag: string }) {
	const tone: Record<string, string> = {
		GREEN: "bg-emerald-600 text-white",
		CLEAR: "bg-emerald-600 text-white",
		YELLOW: "bg-yellow-400 text-black",
		"DOUBLE YELLOW": "bg-yellow-400 text-black",
		RED: "bg-red-600 text-white",
		BLUE: "bg-blue-600 text-white",
		CHEQUERED: "bg-foreground text-background",
		"BLACK AND WHITE": "bg-foreground text-background",
	};
	return (
		<Badge className={`shrink-0 ${tone[flag] ?? "bg-muted text-foreground"}`}>
			{flag}
		</Badge>
	);
}
