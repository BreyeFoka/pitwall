"use client";

import {
	ArrowDown02Icon,
	ArrowUp02Icon,
	ChartIncreaseIcon,
} from "@hugeicons/core-free-icons";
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
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@pitwall/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { ErrorState, Loading } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import { useQueryState } from "@/lib/use-query-state";
import { useTRPC } from "@/utils/trpc";

export function DevelopmentView() {
	const trpc = useTRPC();
	const { getNumber, params, set } = useQueryState();
	const year = getNumber("y") ?? new Date().getFullYear();
	const seasons = useQuery(trpc.calendar.seasons.queryOptions());
	const q = useQuery(trpc.performance.seasonPace.queryOptions({ year }));
	const teams = q.data?.teams ?? [];
	const focus =
		params.get("t")?.split(",").filter(Boolean) ??
		teams.slice(0, 3).map((t) => t.id);
	const items = (seasons.data ?? [year]).map((y) => ({
		value: String(y),
		label: String(y),
	}));

	const toggle = (id: string) => {
		const next = focus.includes(id)
			? focus.filter((f) => f !== id)
			: [...focus, id].slice(-4);
		set({ t: next.join(",") || null });
	};

	const config = Object.fromEntries(
		teams.map((t) => [t.id, { label: t.name, color: t.colour }]),
	) as ChartConfig;
	// draw the greyed field first, highlighted teams on top
	const ordered = [...teams].sort(
		(a, b) => Number(focus.includes(a.id)) - Number(focus.includes(b.id)),
	);

	return (
		<div className="mx-auto grid max-w-7xl gap-6">
			<PageHeader
				icon={ChartIncreaseIcon}
				eyebrow="Car performance over a season"
				title="The development race"
				description="Each constructor's best qualifying lap as a % gap to pole, round by round. Qualifying is the cleanest read on raw car pace: a line trending down means upgrades are working."
			>
				<Select
					items={items}
					value={String(year)}
					onValueChange={(v) => v && set({ y: v, t: null })}
				>
					<SelectTrigger className="w-24" aria-label="Season">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{items.map((i) => (
							<SelectItem key={i.value} value={i.value}>
								{i.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</PageHeader>

			{q.isLoading && <Loading height={460} />}
			{q.error && <ErrorState message={q.error.message} />}
			{q.data && (
				<div className="grid gap-6 xl:grid-cols-[1fr_320px]">
					<Card>
						<CardHeader>
							<CardTitle>Gap to pole (%)</CardTitle>
							<CardDescription>
								0% = pole. Highlighted teams are in colour, the rest of the
								field in grey. Click teams on the right to change focus (up to
								4).
							</CardDescription>
						</CardHeader>
						<CardContent>
							<ChartContainer config={config} className="h-[460px] w-full">
								<LineChart
									data={q.data.rounds}
									margin={{ left: 0, right: 56, top: 8 }}
								>
									<CartesianGrid vertical={false} stroke="var(--chart-grid)" />
									<XAxis
										dataKey="race"
										tickLine={false}
										axisLine={false}
										fontSize={10}
										interval={0}
										angle={-40}
										textAnchor="end"
										height={60}
									/>
									<YAxis
										reversed
										tickLine={false}
										axisLine={false}
										width={44}
										fontSize={10}
										tickFormatter={(v: number) => `${v.toFixed(1)}%`}
										domain={[0, "auto"]}
									/>
									<ChartTooltip
										content={({ payload, label }) => {
											if (!payload?.length) return null;
											const rows = payload
												.filter((p) => typeof p.value === "number")
												.sort((a, b) => Number(a.value) - Number(b.value));
											return (
												<div className="rounded-lg bg-popover grid gap-0.5 border px-3 py-2 text-xs shadow">
													<div className="font-medium">{label}</div>
													{rows.map((p) => {
														const t = teams.find((x) => x.id === p.dataKey);
														return (
															<div
																key={String(p.dataKey)}
																className={`flex items-center gap-2 font-mono ${focus.includes(String(p.dataKey)) ? "" : "opacity-50"}`}
															>
																<span
																	className="size-2"
																	style={{ background: t?.colour }}
																/>
																<span className="w-28 truncate font-sans">
																	{t?.name}
																</span>
																<span>
																	{Number(p.value) === 0
																		? "POLE"
																		: `+${Number(p.value).toFixed(2)}%`}
																</span>
															</div>
														);
													})}
												</div>
											);
										}}
									/>
									{ordered.map((t) => {
										const on = focus.includes(t.id);
										return (
											<Line
												isAnimationActive={false}
												key={t.id}
												dataKey={t.id}
												stroke={on ? t.colour : "var(--muted-foreground)"}
												strokeOpacity={on ? 1 : 0.25}
												strokeWidth={on ? 2.5 : 1.2}
												dot={
													on ? { r: 3, strokeWidth: 0, fill: t.colour } : false
												}
												activeDot={on ? { r: 5 } : false}
												connectNulls
												label={
													on
														? ({
																x,
																y,
																index,
															}: {
																x?: number | string;
																y?: number | string;
																index?: number;
															}) =>
																index === q.data.rounds.length - 1 ? (
																	<text
																		x={Number(x ?? 0) + 8}
																		y={Number(y ?? 0)}
																		dominantBaseline="central"
																		fontSize={10}
																		className="fill-foreground font-mono"
																	>
																		{t.name.split(" ")[0]}
																	</text>
																) : null
														: undefined
												}
											/>
										);
									})}
								</LineChart>
							</ChartContainer>
						</CardContent>
					</Card>

					<Card>
						<CardHeader>
							<CardTitle>Season ranking</CardTitle>
							<CardDescription>
								Average gap to pole. Trend compares the second half of the
								season with the first.
							</CardDescription>
						</CardHeader>
						<CardContent className="grid gap-1">
							{teams.map((t, i) => {
								const on = focus.includes(t.id);
								const improving = (t.trend ?? 0) < -0.05;
								const worsening = (t.trend ?? 0) > 0.05;
								return (
									<motion.button
										type="button"
										key={t.id}
										onClick={() => toggle(t.id)}
										initial={{ opacity: 0, x: 8 }}
										animate={{ opacity: 1, x: 0 }}
										transition={{ delay: i * 0.03 }}
										className={`grid grid-cols-[1.2rem_4px_1fr_auto] items-center gap-2 border px-2 py-1.5 text-left transition-colors ${on ? "border-foreground/30 bg-muted" : "hover:bg-muted/50 border-transparent"}`}
									>
										<span className="text-muted-foreground font-mono text-xs">
											{i + 1}
										</span>
										<span className="h-6" style={{ background: t.colour }} />
										<span className="leading-tight">
											<span className="block text-sm">{t.name}</span>
											<span className="text-muted-foreground font-mono text-xs">
												avg +{t.average?.toFixed(2)}% · {t.poles} poles
											</span>
										</span>
										{t.trend !== null && (
											<Badge
												variant={improving ? "secondary" : "outline"}
												className="font-mono"
											>
												{improving && (
													<HugeiconsIcon
														icon={ArrowDown02Icon}
														data-icon="inline-start"
													/>
												)}
												{worsening && (
													<HugeiconsIcon
														icon={ArrowUp02Icon}
														data-icon="inline-start"
													/>
												)}
												{t.trend > 0 ? "+" : ""}
												{t.trend.toFixed(2)}
											</Badge>
										)}
									</motion.button>
								);
							})}
						</CardContent>
					</Card>
				</div>
			)}
		</div>
	);
}
