"use client";

import { GarageIcon, Rotate01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@pitwall/ui/components/badge";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@pitwall/ui/components/card";
import { Label } from "@pitwall/ui/components/label";
import { Progress } from "@pitwall/ui/components/progress";
import { Switch } from "@pitwall/ui/components/switch";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@pitwall/ui/components/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@pitwall/ui/components/tooltip";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import { CompoundBadge, Loading } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import { carModelFor, MODEL_CREDIT } from "@/lib/car-model";
import { COMPOUND } from "@/lib/colors";
import { lapTime, num } from "@/lib/format";
import { useQueryState } from "@/lib/use-query-state";
import { useTRPC } from "@/utils/trpc";

const GarageScene = dynamic(() => import("@/components/three/garage-scene"), {
	ssr: false,
	loading: () => <Loading label="Rolling the car out" height={560} />,
});

const TYRE_HEX: Record<string, string> = {
	SOFT: "#e8002d",
	MEDIUM: "#ffd12e",
	HARD: "#f0f0f0",
	INTERMEDIATE: "#43b02a",
	WET: "#0067ad",
};

const SCORES = [
	["topSpeed", "Top speed"],
	["highSpeed", "Fast corners"],
	["mediumSpeed", "Medium corners"],
	["lowSpeed", "Slow corners"],
	["traction", "Traction"],
	["braking", "Braking"],
] as const;

const norm = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z]/g, "")
		.slice(0, 5);

export function GarageView() {
	const trpc = useTRPC();
	const { params, set } = useQueryState();
	const year = new Date().getFullYear();
	const standings = useQuery(trpc.calendar.standings.queryOptions({ year }));
	const meetings = useQuery(trpc.calendar.meetings.queryOptions({ year }));
	const [spin, setSpin] = useState(true);
	const [tyre, setTyre] = useState("SOFT");

	const teams = standings.data?.constructors ?? [];
	const team = teams.find((t) => t.name === params.get("team")) ?? teams[0];

	// latest qualifying for the performance card
	const lastQuali = useMemo(
		() =>
			(meetings.data ?? [])
				.flatMap((m) => m.sessions)
				.filter((s) => s.name === "Qualifying" && s.done)
				.at(-1),
		[meetings.data],
	);
	const profile = useQuery({
		...trpc.performance.carProfile.queryOptions({
			sessionKey: lastQuali?.sessionKey ?? 0,
		}),
		enabled: !!lastQuali,
	});
	const dna = profile.data?.teams.find(
		(t) =>
			norm(t.team).startsWith(norm(team?.name ?? "")) ||
			norm(team?.name ?? "").startsWith(norm(t.team)),
	);
	const model = carModelFor(team?.name);
	const drivers = (standings.data?.drivers ?? []).filter(
		(d) => d.team === team?.name,
	);

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			<PageHeader
				icon={GarageIcon}
				eyebrow="Experience"
				title="3D garage"
				description="Each team's own 2026 car in its real livery, next to that car's performance profile from the latest qualifying session."
			/>

			<div className="grid gap-6 xl:grid-cols-[1fr_340px]">
				<Card className="self-start overflow-hidden p-0">
					<div className="relative h-[560px]">
						<GarageScene
							team={team?.name}
							livery={{
								primary: team?.colour ?? "#e10600",
								secondary: "#151515",
								accent: "#f2f2f2",
								tyre: TYRE_HEX[tyre],
							}}
							spin={spin}
						/>
						<div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
							<AnimatePresence mode="wait">
								<motion.div
									key={team?.name}
									initial={{ opacity: 0, y: -6 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: 6 }}
									className="text-white"
								>
									<div className="font-mono text-[11px] tracking-[0.25em] uppercase opacity-70">
										P{team?.position} · {team?.points} pts
									</div>
									<div className="text-3xl font-black italic">
										{team?.name ?? "—"}
									</div>
									<div className="font-mono text-xs opacity-70">
										{drivers.map((d) => d.code).join(" · ")}
									</div>
								</motion.div>
							</AnimatePresence>
							<AnimatePresence mode="wait">
								<motion.div
									key={`${team?.name}-${model.id}`}
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									className="pointer-events-auto grid justify-items-end gap-1 text-right text-white"
								>
									{model.accurate ? (
										<Badge className="bg-white/90 text-black">
											{model.name}
										</Badge>
									) : (
										<Tooltip>
											<TooltipTrigger
												render={
													<Badge
														variant="outline"
														className="border-yellow-400/60 text-yellow-300"
													>
														Stand-in chassis
													</Badge>
												}
											/>
											<TooltipContent className="max-w-64">
												No accurate 3D model of this team's 2026 car has been
												published yet, so this is the {model.name} painted in
												the team colour.
											</TooltipContent>
										</Tooltip>
									)}
									<a
										href={MODEL_CREDIT.source(model.id)}
										target="_blank"
										rel="noreferrer"
										className="font-mono text-[10px] opacity-60 hover:opacity-100"
									>
										Model by {MODEL_CREDIT.author.name} ·{" "}
										{MODEL_CREDIT.license.name}
									</a>
								</motion.div>
							</AnimatePresence>
						</div>
						<div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent p-4 text-white">
							<ToggleGroup
								value={[tyre]}
								onValueChange={(v) => v[0] && setTyre(v[0] as string)}
								size="sm"
								spacing={1}
							>
								{Object.keys(TYRE_HEX).map((c) => (
									<ToggleGroupItem
										key={c}
										value={c}
										aria-label={COMPOUND[c]?.label}
										className="text-white"
									>
										<CompoundBadge value={c} size={18} />
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							<div className="flex items-center gap-4 text-xs">
								<HugeiconsIcon icon={Rotate01Icon} className="size-4" />
								<Label htmlFor="turntable" className="text-xs text-white">
									Turntable
								</Label>
								<Switch
									id="turntable"
									checked={spin}
									onCheckedChange={setSpin}
								/>
							</div>
						</div>
					</div>
				</Card>

				<div className="grid content-start gap-4">
					<Card>
						<CardHeader>
							<CardTitle>Paint shop</CardTitle>
							<CardDescription>
								{year} constructors, each in its own car
							</CardDescription>
						</CardHeader>
						<CardContent className="grid grid-cols-2 gap-1.5">
							{teams.map((t) => (
								<button
									type="button"
									key={t.name}
									onClick={() => set({ team: t.name })}
									className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${t.name === team?.name ? "border-primary/50 bg-primary/10" : "hover:bg-muted/50"}`}
								>
									<span
										className="size-3 shrink-0"
										style={{ background: t.colour }}
									/>
									<span className="truncate">{t.name}</span>
									{!carModelFor(t.name).accurate && (
										<span className="text-muted-foreground ml-auto shrink-0 font-mono text-[9px] uppercase">
											stand-in
										</span>
									)}
								</button>
							))}
						</CardContent>
					</Card>
					<Card>
						<CardHeader>
							<CardTitle>Performance profile</CardTitle>
							<CardDescription>
								{dna
									? `${dna.driver}'s ${lapTime(dna.lapTime)} in the latest qualifying (+${dna.gap.toFixed(3)}s)`
									: profile.isLoading
										? "Analysing the latest qualifying…"
										: "No profile available"}
							</CardDescription>
						</CardHeader>
						<CardContent className="grid gap-2.5">
							{SCORES.map(([k, label]) => (
								<div key={k} className="grid gap-1">
									<div className="flex justify-between text-xs">
										<span>{label}</span>
										<span className="text-muted-foreground font-mono">
											{dna?.scores[k] ?? "—"}
										</span>
									</div>
									<Progress value={dna?.scores[k] ?? 0} className="h-1.5" />
								</div>
							))}
							{dna && (
								<div className="mt-2 grid grid-cols-2 gap-2 font-mono text-xs">
									<div>
										<div className="text-muted-foreground">Speed trap</div>
										<div>{dna.speedTrap ?? "—"} km/h</div>
									</div>
									<div>
										<div className="text-muted-foreground">Peak braking</div>
										<div>{num(dna.metrics.braking, 2)} g</div>
									</div>
								</div>
							)}
						</CardContent>
					</Card>
				</div>
			</div>
		</div>
	);
}
