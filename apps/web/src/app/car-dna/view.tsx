"use client";

import { Dna01Icon } from "@hugeicons/core-free-icons";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@pitwall/ui/components/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
} from "@pitwall/ui/components/chart";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@pitwall/ui/components/table";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@pitwall/ui/components/toggle-group";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useMemo } from "react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	LabelList,
	PolarAngleAxis,
	PolarGrid,
	Radar,
	RadarChart,
	ReferenceLine,
	Scatter,
	ScatterChart,
	XAxis,
	YAxis,
	ZAxis,
} from "recharts";

import { ErrorState, Legend, Loading, TeamStripe } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import {
	SessionPicker,
	useSessionSelection,
} from "@/components/f1/session-picker";
import { seriesColours } from "@/lib/colors";
import { lapTime, num } from "@/lib/format";
import type { Outputs } from "@/lib/types";
import { useTRPC } from "@/utils/trpc";

type Team = Outputs["performance"]["carProfile"]["teams"][number];

const AXES = [
	{ key: "topSpeed", label: "Top speed" },
	{ key: "highSpeed", label: "Fast corners" },
	{ key: "mediumSpeed", label: "Mid corners" },
	{ key: "lowSpeed", label: "Slow corners" },
	{ key: "traction", label: "Traction" },
	{ key: "braking", label: "Braking" },
] as const;

const short = (team: string) =>
	team
		.replace(/ F1 Team| Racing| Team/g, "")
		.replace("Red Bull", "RBR")
		.replace("Aston Martin", "Aston")
		.replace("Racing Bulls", "RB")
		.trim();

export function CarDnaView() {
	const trpc = useTRPC();
	const sel = useSessionSelection("quali");
	const q = useQuery({
		...trpc.performance.carProfile.queryOptions({
			sessionKey: sel.sessionKey ?? 0,
		}),
		enabled: !!sel.sessionKey,
	});
	const teams = q.data?.teams ?? [];
	const picked = (sel.params.get("t")?.split(",") ?? []).filter((t) =>
		teams.some((x) => x.team === t),
	);
	const active = picked.length ? picked : teams.slice(0, 2).map((t) => t.team);
	const activeTeams = active
		.map((a) => teams.find((t) => t.team === a)!)
		.filter(Boolean);
	const { colours } = seriesColours(activeTeams.map((t) => t.colour));

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			<PageHeader
				icon={Dna01Icon}
				eyebrow="Car performance"
				title="Car DNA"
				description="Each team's quickest lap broken into what the car is good at. Qualifying laps work best: everyone is on low fuel and soft tyres, so the differences come from the car."
			>
				<SessionPicker sel={sel} />
			</PageHeader>

			{q.isLoading && (
				<Loading
					label="Profiling every car (first load fetches ~11 laps of telemetry)"
					height={480}
				/>
			)}
			{q.error && <ErrorState message={q.error.message} />}

			{q.data && (
				<>
					<div className="flex flex-wrap items-center gap-3">
						<span className="text-muted-foreground text-sm">
							Compare (up to 3):
						</span>
						<ToggleGroup
							multiple
							variant="outline"
							size="sm"
							spacing={1}
							value={active}
							onValueChange={(v) =>
								sel.set({ t: (v as string[]).slice(-3).join(",") || null })
							}
							className="flex-wrap"
						>
							{teams.map((t) => (
								<ToggleGroupItem
									key={t.team}
									value={t.team}
									className="text-xs"
								>
									<span className="size-2" style={{ background: t.colour }} />
									{short(t.team)}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</div>

					<div className="grid gap-6 lg:grid-cols-2">
						<Card>
							<CardHeader>
								<CardTitle>Performance radar</CardTitle>
								<CardDescription>
									Scores are relative to this session's field: 100 = best car on
									that trait, 35 = worst.
								</CardDescription>
							</CardHeader>
							<CardContent className="grid gap-3">
								<Legend
									items={activeTeams.map((t, i) => ({
										label: `${short(t.team)} · ${t.driver}`,
										colour: colours[i]!,
									}))}
								/>
								<RadarView teams={activeTeams} colours={colours} />
							</CardContent>
						</Card>
						<Card>
							<CardHeader>
								<CardTitle>Drag vs downforce map</CardTitle>
								<CardDescription>
									Speed trap (straight-line speed, low drag ↑) against average
									medium-speed apex speed (grip and downforce →). Top-right is
									the efficient car.
								</CardDescription>
							</CardHeader>
							<CardContent>
								<EfficiencyMap teams={teams} active={active} />
							</CardContent>
						</Card>
					</div>

					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
						<MetricBars
							title="Speed trap"
							unit=" km/h"
							teams={teams}
							active={active}
							value={(t) => t.speedTrap ?? t.metrics.topSpeed}
						/>
						<MetricBars
							title="Traction"
							unit=" km/h"
							sub="speed gained in 2 s after slow apexes"
							teams={teams}
							active={active}
							value={(t) => t.metrics.traction}
							digits={1}
						/>
						<MetricBars
							title="Peak braking"
							unit=" g"
							sub="mean of the five hardest stops"
							teams={teams}
							active={active}
							value={(t) => t.metrics.braking}
							digits={2}
						/>
						<MetricBars
							title="Full throttle"
							unit="%"
							sub="share of the lap at ≥98% throttle"
							teams={teams}
							active={active}
							value={(t) => t.metrics.fullThrottlePct}
							digits={1}
						/>
					</div>

					<Card>
						<CardHeader>
							<CardTitle>All metrics</CardTitle>
							<CardDescription>
								Raw numbers behind the scores, from each team's fastest lap.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Team</TableHead>
										<TableHead className="text-right">Lap</TableHead>
										<TableHead className="text-right">Gap</TableHead>
										<TableHead className="text-right">Trap</TableHead>
										<TableHead className="text-right">Max</TableHead>
										<TableHead className="text-right">Slow apex</TableHead>
										<TableHead className="text-right">Med apex</TableHead>
										<TableHead className="text-right">Fast apex</TableHead>
										<TableHead className="text-right">Traction</TableHead>
										<TableHead className="text-right">Braking</TableHead>
										<TableHead className="text-right">Throttle</TableHead>
										<TableHead className="text-right">Shifts</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{teams.map((t) => (
										<TableRow key={t.team}>
											<TableCell>
												<div className="flex items-center gap-2">
													<TeamStripe colour={t.colour} className="h-6" />
													<div className="leading-tight">
														<div className="font-medium">{t.team}</div>
														<div className="text-muted-foreground font-mono text-xs">
															{t.driver} · lap {t.lap}
														</div>
													</div>
												</div>
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{lapTime(t.lapTime)}
											</TableCell>
											<TableCell className="text-muted-foreground tabular text-right font-mono">
												{t.gap ? `+${t.gap.toFixed(3)}` : "—"}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{t.speedTrap ?? "—"}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{t.metrics.topSpeed}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.lowSpeedApex, 1)}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.mediumSpeedApex, 1)}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.highSpeedApex, 1)}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.traction, 1)}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.braking, 2, "g")}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{num(t.metrics.fullThrottlePct, 1, "%")}
											</TableCell>
											<TableCell className="tabular text-right font-mono">
												{t.metrics.gearShifts}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</CardContent>
					</Card>
				</>
			)}
		</div>
	);
}

function RadarView({ teams, colours }: { teams: Team[]; colours: string[] }) {
	// skip traits nobody has data for (e.g. no fast corners on this layout)
	const axes = AXES.filter((a) => teams.some((t) => t.scores[a.key] !== null));
	const data = axes.map((a) => {
		const row: Record<string, string | number> = { axis: a.label };
		teams.forEach((t, i) => {
			row[`t${i}`] = t.scores[a.key] ?? 0;
		});
		return row;
	});
	const config = Object.fromEntries(
		teams.map((t, i) => [`t${i}`, { label: t.team, color: colours[i] }]),
	) as ChartConfig;
	return (
		<ChartContainer config={config} className="mx-auto aspect-square h-[380px]">
			<RadarChart data={data} outerRadius="68%">
				<PolarGrid stroke="var(--chart-grid)" />
				<PolarAngleAxis
					dataKey="axis"
					tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
				/>
				<ChartTooltip
					content={({ payload, label }) => {
						if (!payload?.length) return null;
						return (
							<div className="rounded-lg bg-popover grid gap-0.5 border px-3 py-2 text-xs shadow">
								<div className="font-medium">{label}</div>
								{payload.map((p, i) => (
									<div
										key={String(p.dataKey)}
										className="flex items-center gap-2 font-mono"
									>
										<span
											className="size-2"
											style={{ background: colours[i] }}
										/>
										<span className="w-24 truncate">
											{short(teams[i]?.team ?? "")}
										</span>
										<span>{String(p.value)}</span>
									</div>
								))}
							</div>
						);
					}}
				/>
				{teams.map((t, i) => (
					<Radar
						isAnimationActive={false}
						key={t.team}
						dataKey={`t${i}`}
						stroke={colours[i]}
						fill={colours[i]}
						fillOpacity={0.14}
						strokeWidth={2}
						dot={{ r: 3, fillOpacity: 1 }}
					/>
				))}
			</RadarChart>
		</ChartContainer>
	);
}

function EfficiencyMap({ teams, active }: { teams: Team[]; active: string[] }) {
	const points = teams
		.filter(
			(t) =>
				t.metrics.mediumSpeedApex !== null &&
				(t.speedTrap ?? t.metrics.topSpeed),
		)
		.map((t) => ({
			x: +(t.metrics.mediumSpeedApex ?? 0).toFixed(1),
			y: t.speedTrap ?? t.metrics.topSpeed,
			team: t.team,
			label: short(t.team),
			colour: t.colour,
			on: active.includes(t.team),
			lap: t.lapTime,
		}));
	const med = (xs: number[]) =>
		[...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
	const mx = med(points.map((p) => p.x));
	const my = med(points.map((p) => p.y));
	const config = {
		y: { label: "Speed trap", color: "var(--chart-1)" },
	} satisfies ChartConfig;
	return (
		<ChartContainer config={config} className="h-[380px] w-full">
			<ScatterChart margin={{ top: 16, right: 24, bottom: 16, left: 0 }}>
				<CartesianGrid stroke="var(--chart-grid)" />
				<XAxis
					dataKey="x"
					type="number"
					domain={["dataMin - 2", "dataMax + 2"]}
					name="Medium-speed apex"
					unit=" km/h"
					fontSize={10}
					tickLine={false}
					label={{
						value: "more grip →",
						position: "insideBottomRight",
						offset: -8,
						fontSize: 10,
						fill: "var(--muted-foreground)",
					}}
				/>
				<YAxis
					dataKey="y"
					type="number"
					domain={["dataMin - 3", "dataMax + 3"]}
					name="Speed trap"
					unit=""
					width={40}
					fontSize={10}
					tickLine={false}
					label={{
						value: "less drag ↑",
						angle: -90,
						position: "insideLeft",
						fontSize: 10,
						fill: "var(--muted-foreground)",
					}}
				/>
				<ZAxis range={[90, 90]} />
				<ReferenceLine
					x={mx}
					stroke="var(--muted-foreground)"
					strokeDasharray="3 3"
					strokeOpacity={0.5}
				/>
				<ReferenceLine
					y={my}
					stroke="var(--muted-foreground)"
					strokeDasharray="3 3"
					strokeOpacity={0.5}
				/>
				<ChartTooltip
					cursor={false}
					content={({ payload }) => {
						const p = payload?.[0]?.payload as
							| (typeof points)[number]
							| undefined;
						if (!p) return null;
						return (
							<div className="rounded-lg bg-popover grid gap-0.5 border px-3 py-2 font-mono text-xs shadow">
								<div className="font-sans font-medium">{p.team}</div>
								<div>Trap {p.y} km/h</div>
								<div>Medium apex {p.x} km/h</div>
								<div>Lap {lapTime(p.lap)}</div>
							</div>
						);
					}}
				/>
				<Scatter
					data={points}
					isAnimationActive={false}
					animationDuration={700}
				>
					{points.map((p) => (
						<Cell
							key={p.team}
							fill={p.colour}
							fillOpacity={p.on || active.length === 0 ? 1 : 0.35}
							stroke="var(--background)"
							strokeWidth={2}
						/>
					))}
					<LabelList
						dataKey="label"
						position="right"
						fontSize={10}
						className="fill-foreground"
						offset={8}
					/>
				</Scatter>
			</ScatterChart>
		</ChartContainer>
	);
}

function MetricBars({
	title,
	sub,
	unit,
	teams,
	active,
	value,
	digits = 0,
}: {
	title: string;
	sub?: string;
	unit: string;
	teams: Team[];
	active: string[];
	value: (t: Team) => number | null;
	digits?: number;
}) {
	const data = useMemo(
		() =>
			teams
				.map((t) => ({
					team: short(t.team),
					full: t.team,
					v: value(t),
					colour: t.colour,
				}))
				.filter(
					(d): d is { team: string; full: string; v: number; colour: string } =>
						d.v !== null,
				)
				.sort((a, b) => b.v - a.v),
		[teams, value],
	);
	const min = Math.min(...data.map((d) => d.v));
	const max = Math.max(...data.map((d) => d.v));
	const pad = (max - min) * 0.25 || 1;
	const config = {
		v: { label: title, color: "var(--chart-1)" },
	} satisfies ChartConfig;
	return (
		<motion.div
			initial={{ opacity: 0, y: 8 }}
			whileInView={{ opacity: 1, y: 0 }}
			viewport={{ once: true }}
		>
			<Card className="h-full">
				<CardHeader>
					<CardTitle className="text-sm">{title}</CardTitle>
					{sub && <CardDescription className="text-xs">{sub}</CardDescription>}
				</CardHeader>
				<CardContent>
					<ChartContainer config={config} className="h-[260px] w-full">
						<BarChart
							data={data}
							layout="vertical"
							margin={{ left: 0, right: 72 }}
							barCategoryGap={3}
						>
							<XAxis type="number" hide domain={[min - pad, max]} />
							<YAxis
								dataKey="team"
								type="category"
								width={62}
								tickLine={false}
								axisLine={false}
								fontSize={10}
							/>
							<Bar isAnimationActive={false} dataKey="v" radius={[0, 4, 4, 0]}>
								{data.map((d) => (
									<Cell
										key={d.full}
										fill={
											active.includes(d.full)
												? d.colour
												: "var(--muted-foreground)"
										}
										fillOpacity={active.includes(d.full) ? 1 : 0.35}
									/>
								))}
								<LabelList
									dataKey="v"
									position="right"
									fontSize={10}
									className="fill-foreground font-mono"
									formatter={(v: unknown) =>
										// non-breaking space: Recharts wraps labels at spaces
										`${Number(v).toFixed(digits)}${unit}`.replace(" ", "\u00a0")
									}
								/>
							</Bar>
						</BarChart>
					</ChartContainer>
				</CardContent>
			</Card>
		</motion.div>
	);
}
