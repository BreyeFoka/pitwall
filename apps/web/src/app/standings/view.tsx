"use client";

import { ChampionIcon } from "@hugeicons/core-free-icons";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@pitwall/ui/components/avatar";
import { Card, CardContent } from "@pitwall/ui/components/card";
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
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@pitwall/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";

import { ErrorState, Loading, TeamStripe } from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import { useQueryState } from "@/lib/use-query-state";
import { useTRPC } from "@/utils/trpc";

export function StandingsView() {
	const trpc = useTRPC();
	const { getNumber, set } = useQueryState();
	const year = getNumber("y") ?? new Date().getFullYear();
	const seasons = useQuery(trpc.calendar.seasons.queryOptions());
	const q = useQuery(trpc.calendar.standings.queryOptions({ year }));
	const items = (seasons.data ?? [year]).map((y) => ({
		value: String(y),
		label: String(y),
	}));
	const maxPts = q.data?.drivers[0]?.points || 1;
	const maxTeam = q.data?.constructors[0]?.points || 1;

	return (
		<div className="mx-auto max-w-5xl">
			<PageHeader
				icon={ChampionIcon}
				eyebrow={`After round ${q.data?.round ?? "—"}`}
				title={`${year} standings`}
				description="Championship tables from the Jolpica (Ergast) archive."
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
			{q.isLoading && <Loading />}
			{q.error && <ErrorState message={q.error.message} />}
			{q.data && (
				<Tabs defaultValue="drivers">
					<TabsList>
						<TabsTrigger value="drivers">Drivers</TabsTrigger>
						<TabsTrigger value="constructors">Constructors</TabsTrigger>
					</TabsList>
					<TabsContent value="drivers">
						<Card>
							<CardContent>
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead className="w-10">Pos</TableHead>
											<TableHead>Driver</TableHead>
											<TableHead className="hidden md:table-cell">
												Team
											</TableHead>
											<TableHead className="w-1/3">Points</TableHead>
											<TableHead className="text-right">Wins</TableHead>
											<TableHead className="text-right">Gap</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{q.data.drivers.map((d) => (
											<TableRow key={d.code + d.name}>
												<TableCell className="font-mono">
													{d.position ?? "—"}
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-3">
														<TeamStripe colour={d.colour} className="h-8" />
														<Avatar className="bg-muted size-8">
															{d.headshot && (
																<AvatarImage src={d.headshot} alt="" />
															)}
															<AvatarFallback className="font-mono text-[10px]">
																{d.code}
															</AvatarFallback>
														</Avatar>
														<div className="leading-tight">
															<div className="font-medium">{d.name}</div>
															<div className="text-muted-foreground font-mono text-xs">
																{d.code} {d.number && `#${d.number}`}
															</div>
														</div>
													</div>
												</TableCell>
												<TableCell className="text-muted-foreground hidden md:table-cell">
													{d.team}
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-2">
														<div className="bg-muted h-1.5 flex-1">
															<div
																className="h-full transition-all duration-700"
																style={{
																	width: `${(d.points / maxPts) * 100}%`,
																	background: d.colour,
																}}
															/>
														</div>
														<span className="tabular w-10 text-right font-mono">
															{d.points}
														</span>
													</div>
												</TableCell>
												<TableCell className="text-right font-mono">
													{d.wins}
												</TableCell>
												<TableCell className="text-muted-foreground text-right font-mono">
													{d.gap ? `−${d.gap}` : "—"}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</CardContent>
						</Card>
					</TabsContent>
					<TabsContent value="constructors">
						<Card>
							<CardContent>
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead className="w-10">Pos</TableHead>
											<TableHead>Constructor</TableHead>
											<TableHead className="w-1/2">Points</TableHead>
											<TableHead className="text-right">Wins</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{q.data.constructors.map((c) => (
											<TableRow key={c.name}>
												<TableCell className="font-mono">
													{c.position ?? "—"}
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-3">
														<TeamStripe colour={c.colour} className="h-6" />
														<span className="font-medium">{c.name}</span>
													</div>
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-2">
														<div className="bg-muted h-1.5 flex-1">
															<div
																className="h-full transition-all duration-700"
																style={{
																	width: `${(c.points / maxTeam) * 100}%`,
																	background: c.colour,
																}}
															/>
														</div>
														<span className="tabular w-12 text-right font-mono">
															{c.points}
														</span>
													</div>
												</TableCell>
												<TableCell className="text-right font-mono">
													{c.wins}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</CardContent>
						</Card>
					</TabsContent>
				</Tabs>
			)}
		</div>
	);
}
