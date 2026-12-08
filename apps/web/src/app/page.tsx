"use client";

import {
	Analytics01Icon,
	ArrowRight01Icon,
	Calendar03Icon,
	ChampionIcon,
	ChartIncreaseIcon,
	Dna01Icon,
	GarageIcon,
	PlayCircleIcon,
	RacingFlagIcon,
	TireIcon,
	UserGroupIcon,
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
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import Link from "next/link";
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts";

import {
	DriverChip,
	ErrorState,
	Loading,
	StatTile,
} from "@/components/f1/bits";
import { dateRange, relativeDays } from "@/lib/format";
import { useTRPC } from "@/utils/trpc";

const labs = [
	{
		href: "/telemetry",
		icon: Analytics01Icon,
		title: "Telemetry duel",
		text: "Overlay any two or three laps: speed, throttle, brake, gear, delta and who owns every mini-sector.",
	},
	{
		href: "/car-dna",
		icon: Dna01Icon,
		title: "Car DNA",
		text: "What each car is good at: straight-line speed, slow vs fast corners, traction and braking.",
	},
	{
		href: "/development",
		icon: ChartIncreaseIcon,
		title: "Development race",
		text: "Qualifying gap to pole, round by round. See who brought upgrades that worked.",
	},
	{
		href: "/tyres",
		icon: TireIcon,
		title: "Tyre lab",
		text: "Fuel-corrected degradation per compound and race-pace spread, modelled in Python.",
	},
	{
		href: "/replay",
		icon: PlayCircleIcon,
		title: "Race replay",
		text: "Every car on track in 2D or 3D with the live order, gaps, tyres and race control.",
	},
	{
		href: "/garage",
		icon: GarageIcon,
		title: "3D garage",
		text: "Spin a procedurally built car in any team livery next to its performance profile.",
	},
] as const;

export default function Dashboard() {
	const trpc = useTRPC();
	const year = new Date().getFullYear();
	const meetings = useQuery(trpc.calendar.meetings.queryOptions({ year }));
	const standings = useQuery(trpc.calendar.standings.queryOptions({ year }));

	const races = (meetings.data ?? []).filter(
		(m) => !m.isTesting && !m.cancelled,
	);
	const done = races.filter((m) =>
		m.sessions.some((s) => s.name === "Race" && s.done),
	);
	const next = races.find((m) => new Date(m.end).getTime() > Date.now());
	const last = done.at(-1);
	const lastRace = last?.sessions.find((s) => s.name === "Race");

	const lastOverview = useQuery({
		...trpc.session.overview.queryOptions({
			sessionKey: lastRace?.sessionKey ?? 0,
		}),
		enabled: !!lastRace,
	});

	const drivers = standings.data?.drivers ?? [];
	const teams = standings.data?.constructors ?? [];
	const leader = drivers[0];
	const topTeam = teams[0];
	const podium = (lastOverview.data?.entries ?? []).slice(0, 3);

	const chartData = drivers.slice(0, 12).map((d) => ({
		code: d.code,
		points: d.points,
		colour: d.colour,
		name: d.name,
	}));
	const config = {
		points: { label: "Points", color: "var(--chart-1)" },
	} satisfies ChartConfig;

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			{/* hero */}
			<motion.section
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				className="rounded-2xl bg-card relative overflow-hidden border"
			>
				<div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_right,black,transparent_70%)] opacity-40" />
				<div className="relative grid gap-6 p-6 md:grid-cols-[1.3fr_1fr] md:p-8">
					<div className="flex flex-col justify-between gap-6">
						<div>
							<div className="text-primary font-mono text-xs tracking-[0.25em] uppercase">
								{year} season · round {done.length} of {races.length || "—"}
							</div>
							<h1 className="mt-2 text-4xl font-black tracking-tight italic md:text-5xl">
								The pit wall,
								<br />
								<span className="text-primary">
									for fans who read telemetry.
								</span>
							</h1>
							<p className="text-muted-foreground mt-3 max-w-xl">
								Not another results page. Pitwall pulls the car data behind
								every lap so you can see why a car is fast, where it loses time
								and how the order changes over a season.
							</p>
						</div>
						<div className="flex flex-wrap gap-2">
							<Button nativeButton={false} render={<Link href="/telemetry" />}>
								<HugeiconsIcon
									icon={Analytics01Icon}
									data-icon="inline-start"
								/>{" "}
								Start a telemetry duel
							</Button>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href="/replay" />}
							>
								<HugeiconsIcon icon={PlayCircleIcon} data-icon="inline-start" />{" "}
								Watch a replay
							</Button>
						</div>
					</div>
					<div className="grid gap-3">
						{next ? (
							<Card className="bg-background/60">
								<CardHeader>
									<CardDescription className="flex items-center gap-2">
										<HugeiconsIcon icon={Calendar03Icon} className="size-4" />{" "}
										Next up · {relativeDays(next.start)}
									</CardDescription>
									<CardTitle className="flex items-center gap-2 text-xl">
										{next.flag && (
											<img
												src={next.flag}
												alt=""
												className="h-4 w-6 object-cover"
											/>
										)}
										{next.name}
									</CardTitle>
								</CardHeader>
								<CardContent className="text-muted-foreground text-sm">
									{next.circuit} · {dateRange(next.start, next.end)}
								</CardContent>
							</Card>
						) : (
							<Card className="bg-background/60">
								<CardHeader>
									<CardDescription className="flex items-center gap-2">
										<HugeiconsIcon icon={RacingFlagIcon} className="size-4" />{" "}
										Season complete
									</CardDescription>
									<CardTitle className="text-xl">
										{leader
											? `${leader.name} is the ${year} champion`
											: "See you next season"}
									</CardTitle>
								</CardHeader>
							</Card>
						)}
						{last && (
							<Card className="bg-background/60">
								<CardHeader>
									<CardDescription>Last race · {last.name}</CardDescription>
								</CardHeader>
								<CardContent className="grid grid-cols-3 gap-2">
									{podium.length === 0 && (
										<div className="text-muted-foreground col-span-3 text-sm">
											Loading podium…
										</div>
									)}
									{podium.map((p, i) => (
										<motion.div
											key={p.number}
											initial={{ opacity: 0, y: 10 }}
											animate={{ opacity: 1, y: 0 }}
											transition={{ delay: 0.1 * i }}
											className="flex flex-col items-start gap-1"
										>
											<span className="text-muted-foreground font-mono text-2xl font-black">
												P{i + 1}
											</span>
											<DriverChip
												code={p.code}
												colour={p.colour}
												sub={p.team}
											/>
										</motion.div>
									))}
								</CardContent>
								{lastRace && (
									<CardContent>
										<Button
											nativeButton={false}
											variant="link"
											className="px-0"
											render={<Link href={`/session/${lastRace.sessionKey}`} />}
										>
											Full race analysis{" "}
											<HugeiconsIcon
												icon={ArrowRight01Icon}
												data-icon="inline-end"
											/>
										</Button>
									</CardContent>
								)}
							</Card>
						)}
					</div>
				</div>
			</motion.section>

			{/* stat tiles */}
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<StatTile
					icon={ChampionIcon}
					label="Drivers' leader"
					value={leader?.code ?? "—"}
					sub={
						leader ? `${leader.points} pts · ${leader.wins} wins` : undefined
					}
				/>
				<StatTile
					icon={UserGroupIcon}
					label="Constructors' leader"
					value={topTeam?.name ?? "—"}
					sub={topTeam ? `${topTeam.points} pts` : undefined}
					delay={0.05}
				/>
				<StatTile
					icon={RacingFlagIcon}
					label="Races run"
					value={`${done.length}/${races.length || "—"}`}
					delay={0.1}
				/>
				<StatTile
					icon={ChartIncreaseIcon}
					label="Title gap P1–P2"
					value={drivers[1] ? `${drivers[1].gap} pts` : "—"}
					sub={
						drivers[1] ? `${leader?.code} over ${drivers[1].code}` : undefined
					}
					delay={0.15}
				/>
			</div>

			<div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
				<Card>
					<CardHeader>
						<CardTitle>Drivers' championship</CardTitle>
						<CardDescription>
							Top 12 after round {standings.data?.round ?? "—"}, coloured by
							team
						</CardDescription>
					</CardHeader>
					<CardContent>
						{standings.isLoading ? (
							<Loading height={360} />
						) : standings.error ? (
							<ErrorState message={standings.error.message} />
						) : (
							<ChartContainer config={config} className="h-[360px] w-full">
								<BarChart
									data={chartData}
									layout="vertical"
									margin={{ left: 4, right: 40 }}
									barCategoryGap={4}
								>
									<YAxis
										dataKey="code"
										type="category"
										tickLine={false}
										axisLine={false}
										width={40}
										className="font-mono"
									/>
									<XAxis type="number" hide />
									<ChartTooltip
										cursor={{ fill: "var(--muted)", opacity: 0.4 }}
										content={({ payload }) => {
											const p = payload?.[0]?.payload as
												| (typeof chartData)[number]
												| undefined;
											if (!p) return null;
											return (
												<div className="rounded-lg bg-popover border px-3 py-2 text-xs shadow">
													<div className="font-medium">{p.name}</div>
													<div className="font-mono">{p.points} pts</div>
												</div>
											);
										}}
									/>
									<Bar dataKey="points" radius={[0, 4, 4, 0]} isAnimationActive>
										{chartData.map((d) => (
											<Cell key={d.code} fill={d.colour} />
										))}
										<LabelList
											dataKey="points"
											position="right"
											className="fill-foreground font-mono"
											fontSize={11}
										/>
									</Bar>
								</BarChart>
							</ChartContainer>
						)}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Constructors</CardTitle>
						<CardDescription>Share of the leader's points</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-3">
						{standings.isLoading && <Loading height={300} />}
						{teams.map((t, i) => (
							<motion.div
								key={t.name}
								initial={{ opacity: 0, x: -8 }}
								animate={{ opacity: 1, x: 0 }}
								transition={{ delay: i * 0.03 }}
								className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3"
							>
								<span className="text-muted-foreground font-mono text-xs">
									{t.position}
								</span>
								<div className="grid gap-1">
									<div className="flex items-center gap-2 text-sm">
										<span className="size-2" style={{ background: t.colour }} />
										{t.name}
									</div>
									<div className="bg-muted h-1">
										<motion.div
											className="h-full"
											style={{ background: t.colour }}
											initial={{ width: 0 }}
											animate={{
												width: `${(t.points / (teams[0]?.points || 1)) * 100}%`,
											}}
											transition={{ duration: 0.8, delay: i * 0.03 }}
										/>
									</div>
								</div>
								<span className="tabular font-mono text-sm">{t.points}</span>
							</motion.div>
						))}
					</CardContent>
				</Card>
			</div>

			<section>
				<div className="mb-3 flex items-center gap-2">
					<h2 className="text-lg font-semibold">Labs</h2>
					<Badge variant="outline">car performance</Badge>
				</div>
				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{labs.map((l, i) => (
						<motion.div
							key={l.href}
							initial={{ opacity: 0, y: 12 }}
							whileInView={{ opacity: 1, y: 0 }}
							viewport={{ once: true }}
							transition={{ delay: i * 0.05 }}
						>
							<Link href={l.href} className="group block h-full">
								<Card className="group-hover:border-primary/60 h-full transition-colors">
									<CardHeader>
										<div className="rounded-lg text-primary mb-2 flex size-9 items-center justify-center border transition-transform group-hover:-translate-y-0.5">
											<HugeiconsIcon
												icon={l.icon}
												strokeWidth={1.8}
												className="size-5"
											/>
										</div>
										<CardTitle className="flex items-center justify-between">
											{l.title}
											<HugeiconsIcon
												icon={ArrowRight01Icon}
												className="size-4 opacity-0 transition-opacity group-hover:opacity-100"
											/>
										</CardTitle>
										<CardDescription>{l.text}</CardDescription>
									</CardHeader>
								</Card>
							</Link>
						</motion.div>
					))}
				</div>
			</section>
		</div>
	);
}
