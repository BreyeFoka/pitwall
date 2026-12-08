"use client";

import {
	Add01Icon,
	Analytics01Icon,
	Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@pitwall/ui/components/badge";
import { Button } from "@pitwall/ui/components/button";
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
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@pitwall/ui/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@pitwall/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { memo, useEffect, useMemo, useSyncExternalStore } from "react";
import {
	Area,
	AreaChart,
	CartesianGrid,
	Line,
	LineChart,
	ReferenceLine,
	XAxis,
	YAxis,
} from "recharts";

import { DriverChip, ErrorState, Legend, Loading } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import {
	SessionPicker,
	useSessionSelection,
} from "@/components/f1/session-picker";
import { TrackMap } from "@/components/f1/track-map";
import { seriesColours } from "@/lib/colors";
import { lapTime, signed } from "@/lib/format";
import type { Outputs } from "@/lib/types";
import { useTRPC } from "@/utils/trpc";

/* ---- hover store: charts publish the hovered distance, the map subscribes ---- */
let hovered: number | null = null;
const listeners = new Set<() => void>();
const hoverStore = {
	set(d: number | null) {
		if (d === hovered) return;
		hovered = d;
		for (const l of listeners) l();
	},
	subscribe(l: () => void) {
		listeners.add(l);
		return () => listeners.delete(l);
	},
	get: () => hovered,
};
const useHovered = () =>
	useSyncExternalStore(hoverStore.subscribe, hoverStore.get, () => null);

type Pick = { driver: number; lap?: number };

function parsePicks(raw: string | null): Pick[] {
	if (!raw) return [];
	return raw
		.split(",")
		.map((p) => {
			const [driver, lap] = p.split(":").map(Number);
			return { driver: driver!, lap: lap || undefined };
		})
		.filter((p) => Number.isFinite(p.driver))
		.slice(0, 3);
}
const serialise = (picks: Pick[]) =>
	picks.map((p) => (p.lap ? `${p.driver}:${p.lap}` : `${p.driver}`)).join(",");

export function TelemetryView() {
	const trpc = useTRPC();
	const sel = useSessionSelection("any");
	const picks = parsePicks(sel.params.get("d"));

	const overview = useQuery({
		...trpc.session.overview.queryOptions({ sessionKey: sel.sessionKey ?? 0 }),
		enabled: !!sel.sessionKey,
	});
	const lapsQ = useQuery({
		...trpc.session.laps.queryOptions({ sessionKey: sel.sessionKey ?? 0 }),
		enabled: !!sel.sessionKey,
	});
	const entries = useMemo(
		() =>
			[...(overview.data?.entries ?? [])]
				.filter((e) => e.bestLap)
				.sort((a, b) => a.bestLap! - b.bestLap!),
		[overview.data],
	);

	// default: the two fastest drivers of the session
	useEffect(() => {
		if (!sel.sessionKey || picks.length || entries.length < 2) return;
		sel.set({
			d: serialise([
				{ driver: entries[0]!.number },
				{ driver: entries[1]!.number },
			]),
		});
	}, [sel, picks.length, entries]);

	const validPicks = picks.filter((p) =>
		entries.some((e) => e.number === p.driver),
	);
	const compare = useQuery({
		...trpc.telemetry.compare.queryOptions({
			sessionKey: sel.sessionKey ?? 0,
			laps: validPicks,
		}),
		enabled: !!sel.sessionKey && validPicks.length > 0,
		retry: false,
	});

	const setPick = (i: number, p: Pick | null) => {
		const next = [...picks];
		if (p) next[i] = p;
		else next.splice(i, 1);
		sel.set({ d: serialise(next) || null });
	};

	const data = compare.data;
	const { colours, safe } = seriesColours(
		data?.drivers.map((d) => d.colour) ?? [],
	);

	return (
		<div className="mx-auto grid max-w-[1500px] gap-6">
			<PageHeader
				icon={Analytics01Icon}
				eyebrow="Car performance"
				title="Telemetry duel"
				description="Two or three laps on one distance axis. Speed, pedals, gears and the running time gap, with the track coloured by whoever was quicker through each mini-sector."
			>
				<SessionPicker sel={sel} />
			</PageHeader>

			{/* driver / lap pickers */}
			<div className="flex flex-wrap items-center gap-2">
				{picks.map((p, i) => {
					const driverLaps =
						lapsQ.data
							?.find((d) => d.number === p.driver)
							?.laps.filter((l) => l.time && !l.pitOut)
							.map((l) => ({
								value: String(l.lap),
								label: `Lap ${l.lap} · ${lapTime(l.time)}`,
							})) ?? [];
					const driverItems = entries.map((e) => ({
						value: String(e.number),
						label: `${e.code} · ${lapTime(e.bestLap)}`,
					}));
					const lapItems = [
						{ value: "best", label: "Fastest lap" },
						...driverLaps,
					];
					return (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: slot position is the identity (reference = slot 0)
							key={`${i}-${p.driver}`}
							className="rounded-lg bg-card flex items-center gap-1 border p-1"
							style={{
								borderLeft: `3px solid ${colours[i] ?? "var(--border)"}`,
							}}
						>
							<Select
								items={driverItems}
								value={String(p.driver)}
								onValueChange={(v) => v && setPick(i, { driver: Number(v) })}
							>
								<SelectTrigger
									size="sm"
									className="w-36 border-0 font-mono"
									aria-label="Driver"
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{driverItems.map((d) => (
										<SelectItem
											key={d.value}
											value={d.value}
											className="font-mono"
										>
											{d.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Select
								items={lapItems}
								value={p.lap ? String(p.lap) : "best"}
								onValueChange={(v) =>
									setPick(i, {
										driver: p.driver,
										lap: v === "best" || !v ? undefined : Number(v),
									})
								}
							>
								<SelectTrigger
									size="sm"
									className="w-44 border-0"
									aria-label="Lap"
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{lapItems.map((l) => (
										<SelectItem key={l.value} value={l.value}>
											{l.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{picks.length > 1 && (
								<Button
									size="icon-sm"
									variant="ghost"
									aria-label="Remove"
									onClick={() => setPick(i, null)}
								>
									<HugeiconsIcon icon={Cancel01Icon} />
								</Button>
							)}
						</div>
					);
				})}
				{picks.length < 3 && entries.length > 0 && (
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							const free = entries.find(
								(e) => !picks.some((p) => p.driver === e.number),
							);
							if (free) setPick(picks.length, { driver: free.number });
						}}
					>
						<HugeiconsIcon icon={Add01Icon} data-icon="inline-start" /> Add
						driver
					</Button>
				)}
				{safe && (
					<Badge variant="outline" className="text-muted-foreground">
						team colours too similar: using high-contrast palette
					</Badge>
				)}
			</div>

			{(compare.isLoading || (sel.loading && !data)) && (
				<Loading label="Pulling car telemetry" height={520} />
			)}
			{compare.error && (
				<ErrorState
					title="No telemetry for this lap"
					message={compare.error.message}
				/>
			)}

			{data && (
				<>
					<div className="grid gap-3 md:grid-cols-3">
						{data.drivers.map((d, i) => {
							const delta = (d.lapTime ?? 0) - (data.drivers[0]!.lapTime ?? 0);
							return (
								<motion.div
									key={d.number}
									initial={{ opacity: 0, y: 8 }}
									animate={{ opacity: 1, y: 0 }}
									transition={{ delay: i * 0.06 }}
								>
									<Card
										className="h-full"
										style={{ borderTop: `3px solid ${colours[i]}` }}
									>
										<CardContent className="grid gap-2">
											<div className="flex items-start justify-between">
												<DriverChip
													code={d.code}
													colour={colours[i]!}
													sub={`${d.team} · lap ${d.lap}`}
												/>
												<div className="text-right">
													<div className="tabular font-mono text-2xl font-bold">
														{lapTime(d.lapTime)}
													</div>
													<div className="text-muted-foreground font-mono text-xs">
														{i === 0 ? "reference" : signed(delta, 3, "s")}
													</div>
												</div>
											</div>
											<div className="grid grid-cols-4 gap-2 font-mono text-xs">
												{d.sectors.map((s, k) => (
													// biome-ignore lint/suspicious/noArrayIndexKey: three fixed sectors
													<div key={k}>
														<div className="text-muted-foreground">
															S{k + 1}
														</div>
														<div className="tabular">
															{s?.toFixed(3) ?? "—"}
														</div>
													</div>
												))}
												<div>
													<div className="text-muted-foreground">Trap</div>
													<div className="tabular">{d.speedTrap ?? "—"}</div>
												</div>
											</div>
										</CardContent>
									</Card>
								</motion.div>
							);
						})}
					</div>

					<div className="grid gap-6 xl:grid-cols-[420px_1fr]">
						<Card className="xl:sticky xl:top-16 xl:self-start">
							<CardHeader>
								<CardTitle>Mini-sector dominance</CardTitle>
								<CardDescription>
									{data.minisectors.length} equal slices of the lap, coloured by
									the quicker car. Hover the charts to follow the cars.
								</CardDescription>
							</CardHeader>
							<CardContent className="grid gap-3">
								<DominanceMap data={data} colours={colours} />
								<div className="grid gap-1">
									{data.drivers.map((d, i) => {
										const won = data.minisectors.filter(
											(m) => m.fastest === i,
										).length;
										return (
											<div
												key={d.number}
												className="flex items-center gap-2 text-xs"
											>
												<span className="w-10 font-mono font-bold">
													{d.code}
												</span>
												<div className="bg-muted h-2 flex-1">
													<motion.div
														className="h-full"
														style={{ background: colours[i] }}
														initial={{ width: 0 }}
														animate={{
															width: `${(won / data.minisectors.length) * 100}%`,
														}}
														transition={{ duration: 0.8 }}
													/>
												</div>
												<span className="w-16 text-right font-mono">
													{won} sectors
												</span>
											</div>
										);
									})}
								</div>
							</CardContent>
						</Card>

						<Card>
							<CardHeader>
								<CardTitle>Telemetry trace</CardTitle>
								<CardDescription>
									Lap distance {data.lapLength} m. OpenF1 car data at ~3.7 Hz,
									aligned by distance. Delta is time behind{" "}
									{data.drivers[0]?.code} at each point.
								</CardDescription>
							</CardHeader>
							<CardContent className="grid gap-1">
								<Legend
									items={data.drivers.map((d, i) => ({
										label: d.code,
										colour: colours[i]!,
									}))}
								/>
								<TraceCharts data={data} colours={colours} />
							</CardContent>
						</Card>
					</div>

					<CornerTable data={data} colours={colours} />
				</>
			)}
		</div>
	);
}

type Compare = Outputs["telemetry"]["compare"];

function DominanceMap({ data, colours }: { data: Compare; colours: string[] }) {
	const hoveredD = useHovered();
	const outline = useMemo(
		() => data.track.map((p) => [p.x, p.y] as [number, number]),
		[data.track],
	);
	const marker =
		hoveredD === null
			? null
			: data.track.reduce(
					(b, p) =>
						Math.abs(p.d - hoveredD) < Math.abs(b.d - hoveredD) ? p : b,
					data.track[0]!,
				);

	return (
		<TrackMap
			outline={outline}
			rotation={data.rotation}
			showCorners={false}
			height={340}
			animate={false}
		>
			{(proj) => (
				<>
					{data.minisectors.map((m) => {
						const pts = data.track.filter((p) => p.sector === m.index);
						const next = data.track.find((p) => p.sector === m.index + 1);
						if (next) pts.push(next);
						const d = pts
							.map((p, i) => {
								const [x, y] = proj.project(p.x, p.y);
								return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
							})
							.join(" ");
						return (
							<motion.path
								key={m.index}
								d={d}
								fill="none"
								stroke={colours[m.fastest]}
								strokeWidth={9}
								strokeLinecap="round"
								initial={{ pathLength: 0 }}
								animate={{ pathLength: 1 }}
								transition={{ duration: 0.25, delay: m.index * 0.04 }}
							>
								<title>
									{`Mini-sector ${m.index + 1}: ${data.drivers[m.fastest]?.code} by ${(
										[...m.times].sort((a, b) => a - b)[1]! -
											Math.min(...m.times)
									).toFixed(3)}s`}
								</title>
							</motion.path>
						);
					})}
					{data.corners.map((c) => {
						const p = data.track.reduce(
							(b, q) => (Math.abs(q.d - c.d) < Math.abs(b.d - c.d) ? q : b),
							data.track[0]!,
						);
						const [x, y] = proj.project(p.x, p.y);
						return (
							<text
								key={c.label}
								x={x + 12}
								y={y - 10}
								className="fill-muted-foreground font-mono"
								fontSize={13}
							>
								{c.label}
							</text>
						);
					})}
					{(() => {
						const start = data.track[0];
						if (!start) return null;
						const [x, y] = proj.project(start.x, start.y);
						return (
							<rect
								x={x - 3}
								y={y - 12}
								width={6}
								height={24}
								fill="var(--foreground)"
							/>
						);
					})()}
					{marker &&
						(() => {
							const [x, y] = proj.project(marker.x, marker.y);
							return (
								<g>
									<circle
										cx={x}
										cy={y}
										r={11}
										fill="var(--background)"
										stroke="var(--foreground)"
										strokeWidth={3}
									/>
									<text
										x={x}
										y={y - 18}
										textAnchor="middle"
										className="fill-foreground font-mono"
										fontSize={14}
									>
										{marker.speed} km/h · G{marker.gear}
									</text>
								</g>
							);
						})()}
				</>
			)}
		</TrackMap>
	);
}

const TraceCharts = memo(function TraceCharts({
	data,
	colours,
}: {
	data: Compare;
	colours: string[];
}) {
	const n = data.drivers.length;
	const config = Object.fromEntries(
		data.drivers.map((d, i) => [`s${i}`, { label: d.code, color: colours[i] }]),
	) as ChartConfig;
	const rows = data.channels;

	const onMove = (state: { activeLabel?: string | number }) => {
		hoverStore.set(
			state?.activeLabel === undefined ? null : Number(state.activeLabel),
		);
	};
	const onLeave = () => hoverStore.set(null);

	const xAxis = (show: boolean) => (
		<XAxis
			dataKey="d"
			type="number"
			domain={[0, data.lapLength]}
			tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}km`}
			hide={!show}
			tickLine={false}
			axisLine={false}
			fontSize={10}
		/>
	);
	const corners = data.corners.map((c) => (
		<ReferenceLine
			key={c.label}
			x={c.d}
			stroke="var(--chart-grid)"
			strokeDasharray="2 3"
			label={{
				value: c.label,
				position: "insideTop",
				fontSize: 9,
				fill: "var(--muted-foreground)",
			}}
		/>
	));

	const tooltip = (
		unit: string,
		key: string,
		fmt: (v: number) => string = (v) => String(v),
	) => (
		<ChartTooltip
			cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.4 }}
			content={({ payload, label }) => {
				const row = payload?.[0]?.payload as Record<string, number> | undefined;
				if (!row) return null;
				return (
					<div className="rounded-lg bg-popover grid gap-0.5 border px-2.5 py-1.5 font-mono text-[11px] shadow">
						<div className="text-muted-foreground">{label} m</div>
						{data.drivers.map((d, i) => (
							<div key={d.number} className="flex items-center gap-2">
								<span className="size-2" style={{ background: colours[i] }} />
								<span className="w-8">{d.code}</span>
								<span>
									{fmt(row[`${key}${i}`] ?? 0)}
									{unit}
								</span>
							</div>
						))}
					</div>
				);
			}}
		/>
	);

	const common = {
		data: rows,
		syncId: "telemetry",
		syncMethod: "value" as const,
		onMouseMove: onMove,
		onMouseLeave: onLeave,
		margin: { left: 0, right: 8, top: 4, bottom: 0 },
	};

	const panel = (title: string, height: number, chart: React.ReactElement) => (
		<div>
			<div className="text-muted-foreground font-mono text-[10px] tracking-widest uppercase">
				{title}
			</div>
			<ChartContainer config={config} className="w-full" style={{ height }}>
				{chart}
			</ChartContainer>
		</div>
	);

	return (
		<div className="grid gap-1">
			{panel(
				"Speed · km/h",
				240,
				<LineChart {...common}>
					<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
					{xAxis(false)}
					<YAxis
						width={36}
						tickLine={false}
						axisLine={false}
						fontSize={10}
						domain={[50, "dataMax + 10"]}
					/>
					{corners}
					{tooltip(" km/h", "speed")}
					{data.drivers.map((d, i) => (
						<Line
							key={d.number}
							dataKey={`speed${i}`}
							stroke={colours[i]}
							strokeWidth={1.6}
							dot={false}
							isAnimationActive={false}
						/>
					))}
				</LineChart>,
			)}
			{n > 1 &&
				panel(
					`Delta to ${data.drivers[0]?.code} · s`,
					130,
					<LineChart {...common}>
						<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
						{xAxis(false)}
						<YAxis width={36} tickLine={false} axisLine={false} fontSize={10} />
						<ReferenceLine y={0} stroke="var(--muted-foreground)" />
						{tooltip("s", "delta", (v) => signed(v, 3))}
						{data.drivers.map((d, i) =>
							i === 0 ? null : (
								<Line
									key={d.number}
									dataKey={`delta${i}`}
									stroke={colours[i]}
									strokeWidth={1.8}
									dot={false}
									isAnimationActive={false}
								/>
							),
						)}
					</LineChart>,
				)}
			{panel(
				"Throttle · %",
				100,
				<LineChart {...common}>
					<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
					{xAxis(false)}
					<YAxis
						width={36}
						tickLine={false}
						axisLine={false}
						fontSize={10}
						domain={[0, 100]}
						ticks={[0, 50, 100]}
					/>
					{tooltip("%", "throttle")}
					{data.drivers.map((d, i) => (
						<Line
							key={d.number}
							dataKey={`throttle${i}`}
							stroke={colours[i]}
							strokeWidth={1.4}
							dot={false}
							isAnimationActive={false}
						/>
					))}
				</LineChart>,
			)}
			{panel(
				"Brake",
				26 + 18 * n,
				<AreaChart {...common}>
					{xAxis(false)}
					<YAxis hide domain={[0, n]} />
					{tooltip("", "brake", (v) => (v ? "on" : "off"))}
					{data.drivers.map((d, i) => (
						<Area
							key={d.number}
							dataKey={(r: Record<string, number>) =>
								r[`brake${i}`]
									? [n - i - 0.85, n - i - 0.15]
									: [n - i - 0.5, n - i - 0.5]
							}
							type="stepAfter"
							stroke="none"
							fill={colours[i]}
							fillOpacity={0.9}
							isAnimationActive={false}
						/>
					))}
				</AreaChart>,
			)}
			{panel(
				"Gear",
				110,
				<LineChart {...common}>
					<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
					{xAxis(false)}
					<YAxis
						width={36}
						tickLine={false}
						axisLine={false}
						fontSize={10}
						domain={[1, 8]}
						ticks={[2, 4, 6, 8]}
					/>
					{tooltip("", "gear")}
					{data.drivers.map((d, i) => (
						<Line
							key={d.number}
							dataKey={`gear${i}`}
							type="stepAfter"
							stroke={colours[i]}
							strokeWidth={1.4}
							dot={false}
							isAnimationActive={false}
						/>
					))}
				</LineChart>,
			)}
			{panel(
				"RPM",
				120,
				<LineChart {...common}>
					<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
					{xAxis(true)}
					<YAxis
						width={36}
						tickLine={false}
						axisLine={false}
						fontSize={10}
						domain={["dataMin - 500", "dataMax + 200"]}
						tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
					/>
					{tooltip(" rpm", "rpm")}
					{data.drivers.map((d, i) => (
						<Line
							key={d.number}
							dataKey={`rpm${i}`}
							stroke={colours[i]}
							strokeWidth={1.2}
							dot={false}
							isAnimationActive={false}
						/>
					))}
				</LineChart>,
			)}
		</div>
	);
});

function CornerTable({ data, colours }: { data: Compare; colours: string[] }) {
	const corners = data.drivers[0]?.corners ?? [];
	if (!corners.length) return null;
	return (
		<Card>
			<CardHeader>
				<CardTitle>Corner by corner</CardTitle>
				<CardDescription>
					Minimum (apex) speed per official corner, with entry and exit speed
					120 m either side and where braking began. The highest apex speed is
					marked for each corner.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Corner</TableHead>
							{data.drivers.map((d, i) => (
								<TableHead key={d.number} className="text-right">
									<span className="inline-flex items-center gap-1.5 font-mono">
										<span
											className="size-2"
											style={{ background: colours[i] }}
										/>
										{d.code} apex · gear
									</span>
								</TableHead>
							))}
							{data.drivers.map((d) => (
								<TableHead
									key={`${d.number}-io`}
									className="hidden text-right lg:table-cell"
								>
									{d.code} in → out
								</TableHead>
							))}
							{data.drivers.map((d) => (
								<TableHead
									key={`${d.number}-b`}
									className="hidden text-right md:table-cell"
								>
									{d.code} brake
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{corners.map((c, ci) => {
							const apexes = data.drivers.map(
								(d) => d.corners[ci]?.minSpeed ?? 0,
							);
							const best = Math.max(...apexes);
							return (
								<TableRow key={c.corner}>
									<TableCell className="font-mono font-bold">
										{c.corner}
									</TableCell>
									{data.drivers.map((d) => {
										const s = d.corners[ci];
										const top = s?.minSpeed === best && data.drivers.length > 1;
										return (
											<TableCell
												key={d.number}
												className="tabular text-right font-mono"
											>
												<span
													className={
														top
															? "text-foreground font-bold"
															: "text-muted-foreground"
													}
												>
													{s?.minSpeed ?? "—"}
												</span>
												{top && " ▲"}
												<span className="text-muted-foreground ml-2 text-xs">
													G{s?.gear}
												</span>
											</TableCell>
										);
									})}
									{data.drivers.map((d) => {
										const s = d.corners[ci];
										return (
											<TableCell
												key={`${d.number}-io`}
												className="text-muted-foreground tabular hidden text-right font-mono lg:table-cell"
											>
												{s?.entrySpeed} → {s?.exitSpeed}
											</TableCell>
										);
									})}
									{data.drivers.map((d) => {
										const s = d.corners[ci];
										return (
											<TableCell
												key={`${d.number}-b`}
												className="text-muted-foreground tabular hidden text-right font-mono md:table-cell"
											>
												{s?.brakePoint ? `${s.brakePoint} m` : "lift"}
											</TableCell>
										);
									})}
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</CardContent>
		</Card>
	);
}
