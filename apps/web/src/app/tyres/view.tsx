"use client";

import { ServerStack01Icon, TireIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@pitwall/ui/components/badge";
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
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@pitwall/ui/components/empty";
import { Kbd } from "@pitwall/ui/components/kbd";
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
import { motion } from "motion/react";
import { useMemo } from "react";
import {
	CartesianGrid,
	ComposedChart,
	Line,
	Scatter,
	XAxis,
	YAxis,
} from "recharts";

import { CompoundBadge, ErrorState, Loading } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import {
	SessionPicker,
	useSessionSelection,
} from "@/components/f1/session-picker";
import { compound } from "@/lib/colors";
import { lapTime } from "@/lib/format";
import type { Outputs } from "@/lib/types";
import { useTRPC } from "@/utils/trpc";

type Deg = Outputs["engine"]["tyreDeg"];

export function TyresView() {
	const trpc = useTRPC();
	const sel = useSessionSelection("race");
	const status = useQuery({
		...trpc.engine.status.queryOptions(),
		retry: false,
	});
	const online = status.data?.online === true;
	const enabled = !!sel.sessionKey && online;
	const deg = useQuery({
		...trpc.engine.tyreDeg.queryOptions({ sessionKey: sel.sessionKey ?? 0 }),
		enabled,
		retry: false,
	});
	const pace = useQuery({
		...trpc.engine.racePace.queryOptions({ sessionKey: sel.sessionKey ?? 0 }),
		enabled,
		retry: false,
	});

	const codes = pace.data?.drivers.map((d) => d.code) ?? [];
	const picked =
		sel.params.get("d")?.split(",").filter(Boolean) ?? codes.slice(0, 3);

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			<PageHeader
				icon={TireIcon}
				eyebrow="Python engine · race sessions"
				title="Tyre lab"
				description="How fast each compound fell away and who had the strongest race pace. Laps run under safety car, VSC or red flag, pit laps and outliers are removed, and lap times are fuel-corrected, so what's left is tyre wear."
			>
				<SessionPicker sel={sel} />
			</PageHeader>

			{status.isLoading && <Loading height={200} />}
			{status.data && !online && (
				<Empty className="rounded-lg border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={ServerStack01Icon} />
						</EmptyMedia>
						<EmptyTitle>The Python telemetry engine is offline</EmptyTitle>
						<EmptyDescription>
							Tyre and race-pace models run in the FastAPI service in{" "}
							<code>services/telemetry</code>.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Kbd>pnpm dev:engine</Kbd>
					</EmptyContent>
				</Empty>
			)}

			{online && (deg.isLoading || pace.isLoading) && (
				<Loading label="Modelling degradation" height={420} />
			)}
			{deg.error && <ErrorState message={deg.error.message} />}

			{deg.data && (
				<>
					<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
						{deg.data.compounds
							.filter((c) => c.compound !== "UNKNOWN")
							.map((c, i) => (
								<motion.div
									key={c.compound}
									initial={{ opacity: 0, y: 8 }}
									animate={{ opacity: 1, y: 0 }}
									transition={{ delay: i * 0.05 }}
								>
									<Card className="h-full">
										<CardContent className="flex items-center gap-4">
											<CompoundBadge value={c.compound} size={44} />
											<div>
												<div className="text-muted-foreground text-xs tracking-wider uppercase">
													{compound(c.compound).label}
												</div>
												<div className="tabular font-mono text-2xl font-bold">
													{c.slope !== null
														? `${c.slope > 0 ? "+" : ""}${c.slope.toFixed(3)}s`
														: "—"}
												</div>
												<div className="text-muted-foreground text-xs">
													per lap of age · {c.stints} stints · {c.laps} laps
												</div>
											</div>
										</CardContent>
									</Card>
								</motion.div>
							))}
					</div>

					<Card>
						<CardHeader>
							<CardTitle>Degradation by driver</CardTitle>
							<CardDescription>
								Fuel-corrected lap time against tyre age. Each dot is a lap
								coloured by compound; lines are the fitted wear rate per stint.
								Fuel effect is {deg.data.fuelCorrection}s per lap. Source:{" "}
								{deg.data.source}.
							</CardDescription>
						</CardHeader>
						<CardContent className="grid gap-4">
							<ToggleGroup
								multiple
								variant="outline"
								size="sm"
								spacing={1}
								value={picked}
								onValueChange={(v) =>
									sel.set({ d: (v as string[]).slice(-3).join(",") || null })
								}
								className="flex-wrap"
							>
								{codes.map((c) => (
									<ToggleGroupItem
										key={c}
										value={c}
										className="font-mono text-xs"
									>
										{c}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							<div className="grid gap-4 lg:grid-cols-3">
								{picked
									.map((code) => deg.data.drivers.find((d) => d.code === code))
									.filter((d): d is Deg["drivers"][number] => !!d)
									.map((d) => (
										<DriverDeg key={d.code} driver={d} />
									))}
							</div>
						</CardContent>
					</Card>
				</>
			)}

			{pace.data && <RacePace data={pace.data} />}
		</div>
	);
}

function DriverDeg({ driver }: { driver: Deg["drivers"][number] }) {
	const points = driver.stints.flatMap((s) =>
		s.laps.map((l) => ({
			age: l.age,
			corrected: l.corrected,
			raw: l.time,
			lap: l.lap,
			compound: s.compound,
		})),
	);
	const lo = Math.min(...points.map((p) => p.corrected));
	const hi = Math.max(...points.map((p) => p.corrected));
	const fits = driver.stints
		.filter((s) => s.slope !== null && s.laps.length > 1)
		.map((s) => {
			const ages = s.laps.map((l) => l.age);
			const meanAge = ages.reduce((a, b) => a + b, 0) / ages.length;
			const meanT = s.laps.reduce((a, l) => a + l.corrected, 0) / s.laps.length;
			const at = (x: number) => meanT + s.slope! * (x - meanAge);
			return {
				stint: s.stint,
				compound: s.compound,
				slope: s.slope!,
				r2: s.r2,
				line: [
					{ age: Math.min(...ages), fit: at(Math.min(...ages)) },
					{ age: Math.max(...ages), fit: at(Math.max(...ages)) },
				],
			};
		});
	const config = {
		corrected: { label: "Lap", color: "var(--chart-1)" },
	} satisfies ChartConfig;

	return (
		<div className="rounded-lg border p-3">
			<div className="mb-2 flex items-center justify-between">
				<span className="inline-flex items-center gap-2 font-mono font-bold">
					<span className="h-4 w-1" style={{ background: driver.colour }} />
					{driver.code}
					<span className="text-muted-foreground font-sans text-xs font-normal">
						{driver.team}
					</span>
				</span>
				<div className="flex gap-1">
					{fits.map((f) => (
						<Tooltip key={f.stint}>
							<TooltipTrigger
								render={<Badge variant="outline" className="gap-1 font-mono" />}
							>
								<CompoundBadge value={f.compound} size={12} />
								{f.slope > 0 ? "+" : ""}
								{f.slope.toFixed(3)}
							</TooltipTrigger>
							<TooltipContent>
								Stint {f.stint}: {f.slope.toFixed(3)} s/lap wear
								{f.r2 !== null ? ` · fit r² ${f.r2.toFixed(2)}` : ""}
							</TooltipContent>
						</Tooltip>
					))}
				</div>
			</div>
			<ChartContainer config={config} className="h-[240px] w-full">
				<ComposedChart margin={{ left: 0, right: 8, top: 4 }}>
					<CartesianGrid stroke="var(--chart-grid)" />
					<XAxis
						dataKey="age"
						type="number"
						domain={[0, "dataMax + 1"]}
						fontSize={10}
						tickLine={false}
						unit=" laps"
					/>
					<YAxis
						type="number"
						domain={[Math.floor(lo - 0.3), Math.ceil(hi + 0.3)]}
						fontSize={10}
						tickLine={false}
						width={48}
						tickFormatter={(v: number) => lapTime(v, 1)}
					/>
					<ChartTooltip
						cursor={false}
						content={({ payload }) => {
							const p = payload?.[0]?.payload as
								| (typeof points)[number]
								| undefined;
							if (!p || p.lap === undefined) return null;
							return (
								<div className="rounded-lg bg-popover grid gap-0.5 border px-3 py-2 font-mono text-xs shadow">
									<div className="flex items-center gap-1.5">
										<CompoundBadge value={p.compound} size={14} /> Lap {p.lap} ·
										age {p.age}
									</div>
									<div>Raw {lapTime(p.raw)}</div>
									<div>Fuel-corrected {lapTime(p.corrected)}</div>
								</div>
							);
						}}
					/>
					{Object.entries(
						points.reduce<Record<string, typeof points>>((acc, p) => {
							const list = acc[p.compound] ?? [];
							list.push(p);
							acc[p.compound] = list;
							return acc;
						}, {}),
					).map(([c, pts]) => (
						<Scatter
							key={c}
							data={pts}
							dataKey="corrected"
							fill={compound(c).colour}
							stroke="var(--background)"
							strokeWidth={1}
							isAnimationActive={false}
						/>
					))}
					{fits.map((f) => (
						<Line
							key={f.stint}
							data={f.line}
							dataKey="fit"
							stroke="var(--foreground)"
							strokeWidth={2}
							strokeDasharray="5 3"
							dot={false}
							isAnimationActive={false}
						/>
					))}
				</ComposedChart>
			</ChartContainer>
		</div>
	);
}

function RacePace({ data }: { data: Outputs["engine"]["racePace"] }) {
	const { min, max } = useMemo(() => {
		const all = data.drivers.flatMap((d) => [
			d.q1 - (d.q3 - d.q1) * 1.5,
			d.q3 + (d.q3 - d.q1) * 1.5,
		]);
		return { min: Math.min(...all), max: Math.max(...all) };
	}, [data]);
	const lo = Math.max(min, Math.min(...data.drivers.map((d) => d.min)));
	const hi = Math.min(max, Math.max(...data.drivers.map((d) => d.max)));
	const pos = (v: number) =>
		`${Math.min(100, Math.max(0, ((v - lo) / (hi - lo || 1)) * 100))}%`;
	const best = data.drivers[0]?.median ?? 0;

	return (
		<Card>
			<CardHeader>
				<CardTitle>Race pace</CardTitle>
				<CardDescription>
					Distribution of clean green-flag laps per driver, sorted by median.
					Box = middle 50% of laps, tick = median, whiskers = fastest/slowest
					clean lap. A short box means a consistent driver.
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-1">
				{data.drivers.map((d, i) => (
					<Tooltip key={d.code}>
						<TooltipTrigger
							render={
								<motion.div
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									transition={{ delay: i * 0.02 }}
									className="hover:bg-muted/40 grid grid-cols-[3rem_1fr_5.5rem] items-center gap-3 py-0.5"
								/>
							}
						>
							<span className="font-mono text-xs font-bold">{d.code}</span>
							<div className="relative h-5">
								<div
									className="bg-muted-foreground/60 absolute top-1/2 h-px"
									style={{
										left: pos(d.min),
										right: `calc(100% - ${pos(d.max)})`,
									}}
								/>
								<motion.div
									className="absolute top-0.5 bottom-0.5 rounded-sm"
									style={{
										left: pos(d.q1),
										width: `calc(${pos(d.q3)} - ${pos(d.q1)})`,
										background: d.colour,
										opacity: 0.85,
									}}
									initial={{ scaleX: 0 }}
									animate={{ scaleX: 1 }}
									transition={{ duration: 0.5, delay: i * 0.02 }}
								/>
								<div
									className="bg-foreground absolute top-0 bottom-0 w-0.5"
									style={{ left: pos(d.median) }}
								/>
							</div>
							<span className="tabular text-right font-mono text-xs">
								{lapTime(d.median)}
								<span className="text-muted-foreground ml-1">
									{i ? `+${(d.median - best).toFixed(2)}` : ""}
								</span>
							</span>
						</TooltipTrigger>
						<TooltipContent>
							{d.code} ({d.team}): median {lapTime(d.median)}, middle 50%{" "}
							{lapTime(d.q1)}–{lapTime(d.q3)}, σ {d.consistency.toFixed(2)}s
							over {d.laps.length} laps
						</TooltipContent>
					</Tooltip>
				))}
				<div className="text-muted-foreground grid grid-cols-[3rem_1fr_5.5rem] gap-3 font-mono text-[10px]">
					<span />
					<div className="flex justify-between">
						<span>{lapTime(lo, 1)}</span>
						<span>{lapTime(hi, 1)}</span>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
