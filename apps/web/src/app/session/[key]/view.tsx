"use client";

import {
	Analytics01Icon,
	Dna01Icon,
	FastWindIcon,
	Megaphone01Icon,
	PlayCircleIcon,
	RacingFlagIcon,
	RainIcon,
	StopWatchIcon,
	ThermometerIcon,
	TireIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@pitwall/ui/components/avatar";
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
import { Label } from "@pitwall/ui/components/label";
import { ScrollArea } from "@pitwall/ui/components/scroll-area";
import { Switch } from "@pitwall/ui/components/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@pitwall/ui/components/table";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@pitwall/ui/components/tabs";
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
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import {
	CompoundBadge,
	ErrorState,
	FlagBadge,
	Legend,
	Loading,
	StatTile,
	TeamStripe,
} from "@/components/f1/bits";
import { TrackMap } from "@/components/f1/track-map";
import { compound } from "@/lib/colors";
import { gap, lapTime, num } from "@/lib/format";
import { useTRPC } from "@/utils/trpc";

export function SessionView() {
	const { key } = useParams<{ key: string }>();
	const sessionKey = Number(key);
	const trpc = useTRPC();
	const q = useQuery(trpc.session.overview.queryOptions({ sessionKey }));

	if (q.isLoading) return <Loading label="Loading session" height={480} />;
	if (q.error || !q.data) return <ErrorState message={q.error?.message} />;
	const { session, entries, weather, raceControl, circuit } = q.data;
	const isRace = session.type === "Race";
	const link = (path: string) => `${path}?y=${session.year}&s=${session.key}`;
	const winner = entries[0];
	const fastest = [...entries]
		.filter((e) => e.bestLap)
		.sort((a, b) => a.bestLap! - b.bestLap!)[0];
	const trap = [...entries]
		.filter((e) => e.topSpeed)
		.sort((a, b) => b.topSpeed! - a.topSpeed!)[0];

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			<div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
				<div>
					<div className="text-primary flex items-center gap-2 font-mono text-xs tracking-[0.2em] uppercase">
						{session.flag && (
							<img
								src={session.flag}
								alt=""
								className="h-3 w-4.5 object-cover"
							/>
						)}
						{session.year} · {session.circuit}
					</div>
					<h1 className="text-3xl font-bold tracking-tight">
						{session.meetingName}{" "}
						<span className="text-muted-foreground">· {session.name}</span>
					</h1>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						nativeButton={false}
						variant="outline"
						render={<Link href={link("/telemetry")} />}
					>
						<HugeiconsIcon icon={Analytics01Icon} data-icon="inline-start" />{" "}
						Telemetry duel
					</Button>
					<Button
						nativeButton={false}
						variant="outline"
						render={<Link href={link("/car-dna")} />}
					>
						<HugeiconsIcon icon={Dna01Icon} data-icon="inline-start" /> Car DNA
					</Button>
					{isRace && (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={link("/tyres")} />}
							>
								<HugeiconsIcon icon={TireIcon} data-icon="inline-start" /> Tyre
								lab
							</Button>
							<Button
								nativeButton={false}
								render={<Link href={link("/replay")} />}
							>
								<HugeiconsIcon icon={PlayCircleIcon} data-icon="inline-start" />{" "}
								Replay
							</Button>
						</>
					)}
				</div>
			</div>

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<StatTile
					icon={RacingFlagIcon}
					label={isRace ? "Winner" : "Fastest"}
					value={winner?.code ?? "—"}
					sub={winner?.team}
				/>
				<StatTile
					icon={StopWatchIcon}
					label="Fastest lap"
					value={lapTime(fastest?.bestLap)}
					sub={
						fastest
							? `${fastest.code} · lap ${fastest.bestLapNumber}`
							: undefined
					}
					delay={0.05}
				/>
				<StatTile
					icon={FastWindIcon}
					label="Speed trap"
					value={trap?.topSpeed ? `${trap.topSpeed} km/h` : "—"}
					sub={trap?.code}
					delay={0.1}
				/>
				<StatTile
					icon={weather.rain ? RainIcon : ThermometerIcon}
					label="Track temp"
					value={
						weather.trackMin !== null
							? `${num(weather.trackMin)}–${num(weather.trackMax)}°C`
							: "—"
					}
					sub={`Air ${num(weather.airMin)}–${num(weather.airMax)}°C${weather.rain ? " · rain" : ""}`}
					delay={0.15}
				/>
			</div>

			<Tabs defaultValue="results">
				<TabsList variant="line">
					<TabsTrigger value="results">Results</TabsTrigger>
					<TabsTrigger value="laps">Lap times</TabsTrigger>
					{isRace && <TabsTrigger value="strategy">Strategy</TabsTrigger>}
					<TabsTrigger value="control">Race control</TabsTrigger>
					<TabsTrigger value="weather">Weather</TabsTrigger>
				</TabsList>

				<TabsContent value="results">
					<div className="grid gap-6 xl:grid-cols-[1fr_340px]">
						<Card>
							<CardContent>
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead className="w-10">Pos</TableHead>
											<TableHead>Driver</TableHead>
											<TableHead className="text-right">
												{isRace ? "Gap" : "Best"}
											</TableHead>
											<TableHead className="hidden text-right md:table-cell">
												S1
											</TableHead>
											<TableHead className="hidden text-right md:table-cell">
												S2
											</TableHead>
											<TableHead className="hidden text-right md:table-cell">
												S3
											</TableHead>
											<TableHead className="hidden text-right lg:table-cell">
												<Tooltip>
													<TooltipTrigger className="underline decoration-dotted">
														Ideal
													</TooltipTrigger>
													<TooltipContent>
														Sum of the driver's best three sectors
													</TooltipContent>
												</Tooltip>
											</TableHead>
											<TableHead className="text-right">Trap</TableHead>
											{isRace && <TableHead>Tyres</TableHead>}
										</TableRow>
									</TableHeader>
									<TableBody>
										{entries.map((e, i) => (
											<motion.tr
												key={e.number}
												initial={{ opacity: 0 }}
												animate={{ opacity: 1 }}
												transition={{ delay: i * 0.02 }}
												className="hover:bg-muted/50 border-b transition-colors"
											>
												<TableCell className="font-mono">
													{e.status ?? e.position ?? "—"}
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-2">
														<TeamStripe colour={e.colour} className="h-7" />
														<Avatar className="bg-muted size-7">
															{e.headshot && (
																<AvatarImage src={e.headshot} alt="" />
															)}
															<AvatarFallback className="text-[9px]">
																{e.code}
															</AvatarFallback>
														</Avatar>
														<div className="leading-tight">
															<div className="font-mono font-bold">
																{e.code}
															</div>
															<div className="text-muted-foreground text-xs">
																{e.team}
															</div>
														</div>
													</div>
												</TableCell>
												<TableCell className="tabular text-right font-mono">
													{isRace
														? Array.isArray(e.gap)
															? gap(e.gap.at(-1) as number | string | null)
															: gap(e.gap as number | string | null)
														: lapTime(e.bestLap)}
												</TableCell>
												{[e.bestS1, e.bestS2, e.bestS3].map((s, k) => (
													<TableCell
														// biome-ignore lint/suspicious/noArrayIndexKey: fixed three sectors
														key={k}
														className="text-muted-foreground tabular hidden text-right font-mono md:table-cell"
													>
														{s?.toFixed(3) ?? "—"}
													</TableCell>
												))}
												<TableCell className="tabular hidden text-right font-mono lg:table-cell">
													{lapTime(e.idealLap)}
												</TableCell>
												<TableCell className="tabular text-right font-mono">
													{e.topSpeed ?? "—"}
												</TableCell>
												{isRace && (
													<TableCell>
														<div className="flex gap-0.5">
															{e.stints.map((s) => (
																<CompoundBadge
																	key={s.stint}
																	value={s.compound}
																	size={16}
																/>
															))}
														</div>
													</TableCell>
												)}
											</motion.tr>
										))}
									</TableBody>
								</Table>
							</CardContent>
						</Card>
						{circuit && (
							<Card>
								<CardHeader>
									<CardTitle>{circuit.name}</CardTitle>
									<CardDescription>
										{circuit.corners.length} corners
										{circuit.pitLoss.normal
											? ` · pit loss ≈ ${circuit.pitLoss.normal.toFixed(1)}s`
											: ""}
										{circuit.pitLoss.sc
											? ` (${circuit.pitLoss.sc.toFixed(1)}s under SC)`
											: ""}
									</CardDescription>
								</CardHeader>
								<CardContent>
									<TrackMap
										outline={circuit.outline}
										rotation={circuit.rotation}
										corners={circuit.corners}
										height={300}
									/>
								</CardContent>
							</Card>
						)}
					</div>
				</TabsContent>

				<TabsContent value="laps">
					<LapChart
						sessionKey={sessionKey}
						defaultCodes={entries.slice(0, 4).map((e) => e.code)}
					/>
				</TabsContent>

				{isRace && (
					<TabsContent value="strategy">
						<Strategy
							entries={entries}
							totalLaps={session.totalLaps}
							pits={q.data.pits}
						/>
					</TabsContent>
				)}

				<TabsContent value="control">
					<Card>
						<CardHeader>
							<CardTitle className="flex items-center gap-2">
								<HugeiconsIcon icon={Megaphone01Icon} className="size-4" /> Race
								control
							</CardTitle>
							<CardDescription>{raceControl.length} messages</CardDescription>
						</CardHeader>
						<CardContent>
							<ScrollArea className="h-[480px] pr-3">
								<div className="grid gap-1">
									{raceControl.map((r, i) => (
										<div
											// biome-ignore lint/suspicious/noArrayIndexKey: messages have no id
											key={i}
											className="grid grid-cols-[4.5rem_3rem_1fr] items-start gap-2 border-b py-1.5 text-sm last:border-0"
										>
											<span className="text-muted-foreground font-mono text-xs">
												{new Date(r.t).toLocaleTimeString([], {
													hour: "2-digit",
													minute: "2-digit",
													second: "2-digit",
												})}
											</span>
											<span className="text-muted-foreground font-mono text-xs">
												{r.lap ? `L${r.lap}` : ""}
											</span>
											<span className="flex items-start gap-2">
												{r.flag && <FlagBadge flag={r.flag} />}
												<span>{r.message}</span>
											</span>
										</div>
									))}
								</div>
							</ScrollArea>
						</CardContent>
					</Card>
				</TabsContent>

				<TabsContent value="weather">
					<WeatherChart samples={weather.samples} />
				</TabsContent>
			</Tabs>
		</div>
	);
}

function LapChart({
	sessionKey,
	defaultCodes,
}: {
	sessionKey: number;
	defaultCodes: string[];
}) {
	const trpc = useTRPC();
	const q = useQuery(trpc.session.laps.queryOptions({ sessionKey }));
	const [codes, setCodes] = useState<string[]>(defaultCodes);
	const [showSlow, setShowSlow] = useState(false);

	const { rows, series, domain } = useMemo(() => {
		const drivers = (q.data ?? []).filter((d) => codes.includes(d.code));
		const seenTeam = new Set<string>();
		const series = drivers.map((d) => {
			const dashed = seenTeam.has(d.team);
			seenTeam.add(d.team);
			return { code: d.code, colour: d.colour, dashed };
		});
		const byLap = new Map<number, Record<string, number>>();
		let lo = Number.POSITIVE_INFINITY;
		let hi = 0;
		for (const d of drivers) {
			const times = d.laps.map((l) => l.time).filter((t): t is number => !!t);
			const median =
				times.sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
			for (const l of d.laps) {
				if (!l.time) continue;
				if (!showSlow && (l.pitOut || l.time > median * 1.07)) continue;
				const row = byLap.get(l.lap) ?? { lap: l.lap };
				row[d.code] = l.time;
				byLap.set(l.lap, row);
				lo = Math.min(lo, l.time);
				hi = Math.max(hi, l.time);
			}
		}
		return {
			rows: [...byLap.values()].sort((a, b) => a.lap! - b.lap!),
			series,
			domain: [Math.floor(lo - 0.5), Math.ceil(hi + 0.5)] as [number, number],
		};
	}, [q.data, codes, showSlow]);

	const config = Object.fromEntries(
		series.map((s) => [s.code, { label: s.code, color: s.colour }]),
	) as ChartConfig;

	return (
		<Card>
			<CardHeader>
				<CardTitle>Lap times</CardTitle>
				<CardDescription>
					Pick drivers to compare. Teammates are drawn dashed. Pit and
					neutralised laps are hidden unless you include slow laps.
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-4">
				{q.isLoading && <Loading height={380} />}
				{q.data && (
					<>
						<div className="flex flex-wrap items-center justify-between gap-3">
							<ToggleGroup
								multiple
								value={codes}
								onValueChange={(v) => setCodes(v as string[])}
								size="sm"
								variant="outline"
								spacing={1}
								className="flex-wrap"
							>
								{q.data.map((d) => (
									<ToggleGroupItem
										key={d.code}
										value={d.code}
										className="font-mono text-xs"
									>
										<span
											className="size-1.5"
											style={{ background: d.colour }}
										/>
										{d.code}
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							<div className="flex items-center gap-2">
								<Switch
									id="slow-laps"
									checked={showSlow}
									onCheckedChange={setShowSlow}
								/>
								<Label htmlFor="slow-laps">Include slow laps</Label>
							</div>
						</div>
						<Legend
							items={series.map((s) => ({
								label: s.code,
								colour: s.colour,
								dashed: s.dashed,
							}))}
						/>
						<ChartContainer config={config} className="h-[380px] w-full">
							<LineChart data={rows} margin={{ left: 8, right: 16 }}>
								<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
								<XAxis
									dataKey="lap"
									tickLine={false}
									axisLine={false}
									fontSize={11}
								/>
								<YAxis
									domain={domain}
									tickFormatter={(v: number) => lapTime(v, 1)}
									tickLine={false}
									axisLine={false}
									width={56}
									fontSize={11}
								/>
								<ChartTooltip
									content={({ payload, label }) => {
										if (!payload?.length) return null;
										return (
											<div className="rounded-lg bg-popover grid gap-1 border px-3 py-2 text-xs shadow">
												<div className="font-medium">Lap {label}</div>
												{[...payload]
													.sort((a, b) => Number(a.value) - Number(b.value))
													.map((p) => (
														<div
															key={String(p.dataKey)}
															className="flex items-center gap-2 font-mono"
														>
															<span
																className="size-2"
																style={{ background: p.color }}
															/>
															<span className="w-9">{String(p.dataKey)}</span>
															<span>{lapTime(Number(p.value))}</span>
														</div>
													))}
											</div>
										);
									}}
								/>
								{series.map((s) => (
									<Line
										isAnimationActive={false}
										key={s.code}
										dataKey={s.code}
										stroke={s.colour}
										strokeWidth={2}
										strokeDasharray={s.dashed ? "5 3" : undefined}
										dot={false}
										activeDot={{
											r: 4,
											strokeWidth: 2,
											stroke: "var(--background)",
										}}
										connectNulls
									/>
								))}
							</LineChart>
						</ChartContainer>
					</>
				)}
			</CardContent>
		</Card>
	);
}

type Entry = {
	number: number;
	code: string;
	colour: string;
	stints: {
		stint: number;
		compound: string;
		from: number;
		to: number;
		ageAtStart: number;
	}[];
};

function Strategy({
	entries,
	totalLaps,
	pits,
}: {
	entries: Entry[];
	totalLaps: number;
	pits: {
		driver: number;
		lap: number;
		stop: number | null;
		lane: number | null;
	}[];
}) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>Tyre strategy</CardTitle>
				<CardDescription>
					Stints by compound, finishing order top to bottom. Hover a stint for
					laps and tyre age; numbers are stationary pit-stop times.
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-1.5">
				{entries.map((e, row) => (
					<div
						key={e.number}
						className="grid grid-cols-[3rem_1fr] items-center gap-2"
					>
						<span className="font-mono text-xs font-bold">{e.code}</span>
						<div className="relative flex h-6 gap-[2px]">
							{e.stints.map((s) => {
								const c = compound(s.compound);
								const laps = s.to - s.from + 1;
								const stop = pits.find(
									(p) => p.driver === e.number && p.lap === s.to,
								);
								return (
									<Tooltip key={s.stint}>
										<TooltipTrigger
											render={
												<motion.div
													initial={{ scaleX: 0 }}
													animate={{ scaleX: 1 }}
													transition={{ duration: 0.5, delay: row * 0.02 }}
													style={{
														width: `${(laps / Math.max(1, totalLaps)) * 100}%`,
														background: c.colour,
														transformOrigin: "left",
													}}
													className="relative flex h-full items-center justify-between px-1.5 font-mono text-[10px] font-bold text-black/80 first:rounded-l last:rounded-r"
												/>
											}
										>
											<span>{c.letter}</span>
											{stop?.stop && (
												<span className="font-normal">
													{stop.stop.toFixed(1)}s
												</span>
											)}
										</TooltipTrigger>
										<TooltipContent>
											{c.label} · laps {s.from}–{s.to} ({laps} laps) ·{" "}
											{s.ageAtStart ? `${s.ageAtStart} laps old` : "new"}
										</TooltipContent>
									</Tooltip>
								);
							})}
						</div>
					</div>
				))}
				<div className="text-muted-foreground mt-2 grid grid-cols-[3rem_1fr] gap-2 font-mono text-[10px]">
					<span />
					<div className="flex justify-between">
						<span>Lap 1</span>
						<span>Lap {totalLaps}</span>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}

function WeatherChart({
	samples,
}: {
	samples: {
		t: string;
		track: number;
		air: number;
		humidity: number;
		wind: number;
		rain: boolean;
	}[];
}) {
	const data = samples.map((s) => ({ ...s, time: new Date(s.t).getTime() }));
	const config = {
		track: { label: "Track", color: "var(--chart-2)" },
		air: { label: "Air", color: "var(--chart-1)" },
	} satisfies ChartConfig;
	return (
		<Card>
			<CardHeader>
				<CardTitle>Temperatures</CardTitle>
				<CardDescription>
					Track and air temperature through the session (°C)
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-3">
				<Legend
					items={[
						{ label: "Track", colour: "var(--chart-2)" },
						{ label: "Air", colour: "var(--chart-1)" },
					]}
				/>
				<ChartContainer config={config} className="h-[300px] w-full">
					<LineChart data={data} margin={{ left: 0, right: 16 }}>
						<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
						<XAxis
							dataKey="time"
							type="number"
							domain={["dataMin", "dataMax"]}
							tickFormatter={(v: number) =>
								new Date(v).toLocaleTimeString([], {
									hour: "2-digit",
									minute: "2-digit",
								})
							}
							tickLine={false}
							axisLine={false}
							fontSize={11}
						/>
						<YAxis
							tickLine={false}
							axisLine={false}
							width={32}
							fontSize={11}
							domain={["auto", "auto"]}
						/>
						<ChartTooltip
							content={({ payload }) => {
								const p = payload?.[0]?.payload as
									| (typeof data)[number]
									| undefined;
								if (!p) return null;
								return (
									<div className="rounded-lg bg-popover grid gap-0.5 border px-3 py-2 font-mono text-xs shadow">
										<div>{new Date(p.time).toLocaleTimeString()}</div>
										<div>Track {p.track.toFixed(1)}°C</div>
										<div>Air {p.air.toFixed(1)}°C</div>
										<div>
											Humidity {p.humidity}% · wind {p.wind} m/s
										</div>
										{p.rain && <div>Rain</div>}
									</div>
								);
							}}
						/>
						<Line
							isAnimationActive={false}
							dataKey="track"
							stroke="var(--chart-2)"
							strokeWidth={2}
							dot={false}
						/>
						<Line
							isAnimationActive={false}
							dataKey="air"
							stroke="var(--chart-1)"
							strokeWidth={2}
							dot={false}
						/>
					</LineChart>
				</ChartContainer>
			</CardContent>
		</Card>
	);
}
