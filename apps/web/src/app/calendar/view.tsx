"use client";

import { Calendar03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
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
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@pitwall/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import Link from "next/link";

import { ErrorState, Loading } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import { dateRange } from "@/lib/format";
import { useQueryState } from "@/lib/use-query-state";
import { useTRPC } from "@/utils/trpc";

export function CalendarView() {
	const trpc = useTRPC();
	const { getNumber, set } = useQueryState();
	const year = getNumber("y") ?? new Date().getFullYear();
	const seasons = useQuery(trpc.calendar.seasons.queryOptions());
	const meetings = useQuery(trpc.calendar.meetings.queryOptions({ year }));
	const items = (seasons.data ?? [year]).map((y) => ({
		value: String(y),
		label: String(y),
	}));
	let round = 0;

	return (
		<div className="mx-auto max-w-7xl">
			<PageHeader
				icon={Calendar03Icon}
				eyebrow={`${year} season`}
				title="Calendar"
				description="Every weekend and every session. Completed sessions open the full analysis."
			>
				<Select
					items={items}
					value={String(year)}
					onValueChange={(v) => v && set({ y: v })}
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

			{meetings.isLoading && <Loading height={400} />}
			{meetings.error && <ErrorState message={meetings.error.message} />}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{meetings.data?.map((m, i) => {
					if (!m.isTesting && !m.cancelled) round++;
					const finished = new Date(m.end).getTime() < Date.now();
					return (
						<motion.div
							key={m.meetingKey}
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ delay: Math.min(i * 0.025, 0.5) }}
						>
							<Card
								className={`h-full ${finished ? "" : "border-dashed"} ${m.cancelled ? "opacity-50" : ""}`}
							>
								<CardHeader>
									<CardDescription className="flex items-center justify-between font-mono text-xs uppercase">
										<span>
											{m.isTesting
												? "Testing"
												: m.cancelled
													? "Cancelled"
													: `Round ${round}`}
										</span>
										<span>{dateRange(m.start, m.end)}</span>
									</CardDescription>
									<CardTitle className="flex items-center gap-2">
										{m.flag && (
											<img
												src={m.flag}
												alt=""
												className="h-3.5 w-5 object-cover"
											/>
										)}
										{m.name}
									</CardTitle>
									<CardDescription>
										{m.circuit} · {m.country}
									</CardDescription>
								</CardHeader>
								<CardContent className="flex items-end justify-between gap-3">
									<div className="flex flex-wrap gap-1">
										{m.sessions.map((s) =>
											s.done && !s.cancelled ? (
												<Badge
													key={s.sessionKey}
													variant="secondary"
													render={<Link href={`/session/${s.sessionKey}`} />}
												>
													<HugeiconsIcon
														icon={Tick02Icon}
														data-icon="inline-start"
													/>
													{s.name}
												</Badge>
											) : (
												<Badge
													key={s.sessionKey}
													variant="outline"
													className="text-muted-foreground"
												>
													{s.cancelled ? `${s.name} (cancelled)` : s.name}
												</Badge>
											),
										)}
									</div>
									{m.circuitImage && (
										<img
											src={m.circuitImage}
											alt={`${m.circuit} layout`}
											className="h-14 w-20 shrink-0 object-contain opacity-80 dark:invert"
										/>
									)}
								</CardContent>
							</Card>
						</motion.div>
					);
				})}
			</div>
		</div>
	);
}
