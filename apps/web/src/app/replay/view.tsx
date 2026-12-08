"use client";

import {
	ArrowDataTransferHorizontalIcon,
	ArrowDown01Icon,
	ArrowUp01Icon,
	Car01Icon,
	FlashIcon,
	Globe02Icon,
	GoBackward10SecIcon,
	GoForward10SecIcon,
	Megaphone01Icon,
	PauseIcon,
	PlayCircleIcon,
	PlayIcon,
	RankingIcon,
	Route01Icon,
	ThreeDViewIcon,
	Tv01Icon,
	Video01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Badge } from "@pitwall/ui/components/badge";
import { Button } from "@pitwall/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@pitwall/ui/components/card";
import { Slider } from "@pitwall/ui/components/slider";
import { Spinner } from "@pitwall/ui/components/spinner";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@pitwall/ui/components/toggle-group";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@pitwall/ui/components/tooltip";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
	CompoundBadge,
	ErrorState,
	FlagBadge,
	Loading,
} from "@/components/f1/bits";
import { PageHeader } from "@/components/f1/page-header";
import {
	SessionPicker,
	useSessionSelection,
} from "@/components/f1/session-picker";
import { TrackMap } from "@/components/f1/track-map";
import type { CameraMode, Clock } from "@/components/three/replay-scene";
import { carModelFor } from "@/lib/car-model";
import { clock as fmtClock } from "@/lib/format";
import {
	type BoardRow,
	currentLap,
	FrameStore,
	isOut,
	leaderboard,
	neutralPeriods,
	overtakesBetween,
	type ReplayMeta,
} from "@/lib/replay";
import { useTRPC } from "@/utils/trpc";

const ReplayScene = dynamic(() => import("@/components/three/replay-scene"), {
	ssr: false,
	loading: () => <Loading label="Building the circuit" height={560} />,
});

const SPEEDS = [1, 2, 4, 8, 16, 32];

const CAMERAS: {
	value: CameraMode;
	label: string;
	hint: string;
	icon: IconSvgElement;
}[] = [
	{
		value: "overview",
		label: "Overview",
		hint: "Free orbit over the circuit",
		icon: Globe02Icon,
	},
	{ value: "chase", label: "Chase", hint: "Behind the car", icon: Car01Icon },
	{
		value: "onboard",
		label: "Onboard",
		hint: "T-cam on top of the airbox",
		icon: Video01Icon,
	},
	{
		value: "tv",
		label: "TV",
		hint: "Trackside broadcast cameras",
		icon: Tv01Icon,
	},
];

export function ReplayView() {
	const trpc = useTRPC();
	const sel = useSessionSelection("race");
	const meta = useQuery({
		...trpc.replay.meta.queryOptions({ sessionKey: sel.sessionKey ?? 0 }),
		enabled: !!sel.sessionKey,
	});

	return (
		<div className="mx-auto grid max-w-[1600px] gap-4">
			<PageHeader
				icon={PlayCircleIcon}
				eyebrow="Experience"
				title="Race replay"
				description="Every car on track from OpenF1 position data, with the order, gaps, tyres and race control as they happened. Click any car, or pick a camera, to ride along onboard."
			>
				<SessionPicker sel={sel} />
			</PageHeader>
			{meta.isLoading && <Loading label="Loading timing data" height={560} />}
			{meta.error && <ErrorState message={meta.error.message} />}
			{meta.data && sel.sessionKey && (
				<Player
					key={sel.sessionKey}
					meta={meta.data}
					sessionKey={sel.sessionKey}
				/>
			)}
		</div>
	);
}

function Player({
	meta,
	sessionKey,
}: {
	meta: ReplayMeta;
	sessionKey: number;
}) {
	const trpc = useTRPC();
	const qc = useQueryClient();
	const store = useMemo(() => new FrameStore(meta.window), [meta.window]);
	const clock = useRef<Clock>({ t: 0, playing: false, speed: 4 });
	const [now, setNow] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [speed, setSpeed] = useState(4);
	const [mode, setMode] = useState<"2d" | "3d">("3d");
	const [camera, setCameraState] = useState<CameraMode>("overview");
	const [follow, setFollow] = useState<number | null>(null);
	/** follow the action: ride with whoever is about to make a pass */
	const [director, setDirector] = useState(false);
	const lastCut = useRef(Number.NEGATIVE_INFINITY);
	const [buffering, setBuffering] = useState(true);
	const [, force] = useState(0);

	// start at lights out: first lap-1 timestamp
	useEffect(() => {
		const starts = meta.drivers
			.map((d) => d.laps[0]?.[1])
			.filter((x): x is number => typeof x === "number");
		const t0 = starts.length ? Math.max(0, Math.min(...starts) - 3) : 0;
		clock.current.t = t0;
		setNow(t0);
	}, [meta]);

	const ensure = useCallback(
		(t: number) => {
			for (const ahead of [0, meta.window]) {
				const off = store.windowFor(t + ahead);
				if (
					off > meta.duration ||
					store.windows.has(off) ||
					store.pending.has(off)
				)
					continue;
				store.pending.add(off);
				qc.fetchQuery(
					trpc.replay.frames.queryOptions({
						sessionKey,
						start: meta.start,
						offset: off,
					}),
				)
					.then((f) => {
						store.add(f);
						force((x) => x + 1);
					})
					.catch(() => store.pending.delete(off));
			}
		},
		[meta, qc, sessionKey, store, trpc],
	);

	// playback loop
	useEffect(() => {
		let raf = 0;
		let last = performance.now();
		let lastUi = 0;
		const loop = (ts: number) => {
			const dt = (ts - last) / 1000;
			last = ts;
			const c = clock.current;
			const ready = store.has(c.t);
			if (c.playing && ready) c.t = Math.min(meta.duration, c.t + dt * c.speed);
			if (c.t >= meta.duration) {
				c.playing = false;
				setPlaying(false);
			}
			if (ts - lastUi > 66) {
				lastUi = ts;
				setNow(c.t);
				setBuffering(!ready);
				ensure(c.t);
			}
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [ensure, meta.duration, store]);

	const seek = (t: number) => {
		clock.current.t = Math.max(0, Math.min(meta.duration, t));
		setNow(clock.current.t);
		ensure(clock.current.t);
	};
	const toggle = () => {
		clock.current.playing = !clock.current.playing;
		setPlaying(clock.current.playing);
	};
	const changeSpeed = (s: number) => {
		clock.current.speed = s;
		setSpeed(s);
	};

	// keyboard: space play/pause, arrows seek
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement | null;
			if (target?.closest("input,textarea,[role=slider]")) return;
			// a focused button group (cameras, speeds) moves focus with the
			// arrows: don't also seek or switch cars
			if (target?.closest("[role=group]") && e.code.startsWith("Arrow")) return;
			if (e.code === "Space") {
				e.preventDefault();
				toggle();
			} else if (e.code === "ArrowRight") seek(clock.current.t + 10);
			else if (e.code === "ArrowLeft") seek(clock.current.t - 10);
			else if (e.code === "ArrowUp" || e.code === "ArrowDown") {
				e.preventDefault();
				step(e.code === "ArrowUp" ? -1 : 1);
			} else if (e.code === "KeyC") {
				const i = CAMERAS.findIndex((c) => c.value === camera);
				setCamera(CAMERAS[(i + 1) % CAMERAS.length]!.value);
			} else if (e.code === "Escape") stopRiding();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const board = useMemo(() => leaderboard(meta, now), [meta, now]);
	const followed = board.find((r) => r.number === follow);

	/** pick a camera; the ride-along cameras need a car, so take the leader */
	const setCamera = (c: CameraMode) => {
		setMode("3d");
		setCameraState(c);
		if (c !== "overview" && follow === null && board[0])
			setFollow(board[0].number);
	};
	/** click a car: ride with it (from the overview, start in the chase cam) */
	const pick = (n: number) => {
		setFollow(n);
		if (mode === "3d" && camera === "overview") setCameraState("chase");
	};
	const stopRiding = () => {
		setFollow(null);
		setCameraState("overview");
	};
	/** the car ahead (-1) or behind (+1) in the running order */
	const step = (dir: -1 | 1) => {
		const i = board.findIndex((r) => r.number === follow);
		const next = board[i < 0 ? 0 : (i + dir + board.length) % board.length];
		if (next) pick(next.number);
	};
	// the director: a few seconds before each overtake, cut to the car making
	// it (held at least 6 s of race time, so it doesn't flick between cars)
	useEffect(() => {
		if (!director) return;
		const next = overtakesBetween(meta, now - 1, now + 6)[0];
		if (!next || next.by === follow || Math.abs(now - lastCut.current) < 6)
			return;
		lastCut.current = now;
		setFollow(next.by);
		setMode("3d");
		if (camera === "overview") setCameraState("chase");
	}, [director, now, meta, follow, camera]);

	const driverBy = useMemo(
		() => new Map(meta.drivers.map((d) => [d.number, d])),
		[meta],
	);
	/** the pass happening right now, for the banner */
	const passing = overtakesBetween(meta, now - 3.5, now).at(-1);
	const second = Math.floor(now);
	const passes = useMemo(
		() => overtakesBetween(meta, 0, second),
		[meta, second],
	);
	const lap = currentLap(meta, now);
	const periods = useMemo(() => neutralPeriods(meta), [meta]);
	const activePeriod = periods.find((p) => now >= p.from && now <= p.to);
	const feed = meta.raceControl
		.filter((m) => m.t <= now)
		.slice(-6)
		.reverse();
	const leaderLaps = meta.drivers.reduce<[number, number, number | null][]>(
		(best, d) => (d.laps.length > best.length ? d.laps : best),
		[],
	);

	return (
		<div className="grid gap-4 xl:grid-cols-[1fr_360px]">
			<div className="grid content-start gap-3">
				<Card className="relative overflow-hidden p-0">
					<div className="relative h-[560px] bg-[#0b0c0f]">
						{mode === "2d" ? (
							<Map2D
								meta={meta}
								store={store}
								clock={clock}
								follow={follow}
								onPick={pick}
							/>
						) : (
							<ReplayScene
								meta={meta}
								store={store}
								clock={clock}
								follow={follow}
								mode={camera}
								onPick={pick}
							/>
						)}
						<div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5 font-mono text-white">
							<div className="text-3xl font-black italic">
								LAP {lap}
								<span className="text-lg text-white/50">/{meta.totalLaps}</span>
							</div>
							<div className="text-xs text-white/60">
								{fmtClock(now)} session time
							</div>
							<AnimatePresence>
								{activePeriod && (
									<motion.div
										initial={{ opacity: 0, x: -10 }}
										animate={{ opacity: 1, x: 0 }}
										exit={{ opacity: 0 }}
									>
										<Badge
											className={
												activePeriod.kind === "RED"
													? "bg-red-600 text-white"
													: "bg-yellow-400 text-black"
											}
										>
											{activePeriod.kind === "SC"
												? "SAFETY CAR"
												: activePeriod.kind === "VSC"
													? "VIRTUAL SAFETY CAR"
													: "RED FLAG"}
										</Badge>
									</motion.div>
								)}
							</AnimatePresence>
						</div>
						<div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2">
							{buffering && (
								<Badge variant="secondary" className="gap-1.5">
									<Spinner className="size-3" /> buffering positions
								</Badge>
							)}
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											size="sm"
											variant={director ? "default" : "outline"}
											className={director ? "" : "glass"}
											onClick={() => setDirector(!director)}
											aria-pressed={director}
										>
											<HugeiconsIcon icon={FlashIcon} />
											Follow the action
										</Button>
									}
								/>
								<TooltipContent className="max-w-60">
									Rides with whichever car is about to overtake, from OpenF1's
									record of every pass
								</TooltipContent>
							</Tooltip>
							<ToggleGroup
								value={mode === "3d" ? [camera] : []}
								onValueChange={(v) => v[0] && setCamera(v[0] as CameraMode)}
								variant="outline"
								size="sm"
								spacing={0}
								className="glass rounded-lg"
								aria-label="Camera"
							>
								{CAMERAS.map((c) => (
									<Tooltip key={c.value}>
										<TooltipTrigger
											render={
												<ToggleGroupItem value={c.value} aria-label={c.hint}>
													<HugeiconsIcon icon={c.icon} />
													{c.label}
												</ToggleGroupItem>
											}
										/>
										<TooltipContent>{c.hint}</TooltipContent>
									</Tooltip>
								))}
							</ToggleGroup>
							<ToggleGroup
								value={[mode]}
								onValueChange={(v) => v[0] && setMode(v[0] as "2d" | "3d")}
								variant="outline"
								size="sm"
								spacing={0}
								className="glass rounded-lg"
							>
								<ToggleGroupItem value="2d" aria-label="2D map">
									<HugeiconsIcon icon={Route01Icon} /> 2D
								</ToggleGroupItem>
								<ToggleGroupItem value="3d" aria-label="3D scene">
									<HugeiconsIcon icon={ThreeDViewIcon} /> 3D
								</ToggleGroupItem>
							</ToggleGroup>
						</div>
						<AnimatePresence>
							{passing && (
								<OvertakeBanner
									key={`${passing.t}-${passing.by}`}
									by={driverBy.get(passing.by)}
									on={driverBy.get(passing.on)}
									position={passing.position}
								/>
							)}
						</AnimatePresence>
						{followed ? (
							<RideAlongPanel
								row={followed}
								camera={mode === "3d" ? camera : null}
								onPrev={() => step(-1)}
								onNext={() => step(1)}
								onStop={stopRiding}
							/>
						) : (
							mode === "3d" && (
								<div className="glass pointer-events-none absolute bottom-3 left-3 rounded-full px-3.5 py-1.5 font-mono text-[11px] text-white/80">
									Click a car, or pick Onboard, to ride along ·{" "}
									<span className="text-white/50">C cycles cameras</span>
								</div>
							)
						)}
					</div>
				</Card>

				{/* transport + timeline */}
				<Card>
					<CardContent className="grid gap-3">
						<div className="flex flex-wrap items-center gap-2">
							<Button
								size="icon"
								variant="outline"
								aria-label="Back 10 s"
								onClick={() => seek(now - 10)}
							>
								<HugeiconsIcon icon={GoBackward10SecIcon} />
							</Button>
							<Button
								size="icon"
								onClick={toggle}
								aria-label={playing ? "Pause" : "Play"}
							>
								<HugeiconsIcon icon={playing ? PauseIcon : PlayIcon} />
							</Button>
							<Button
								size="icon"
								variant="outline"
								aria-label="Forward 10 s"
								onClick={() => seek(now + 10)}
							>
								<HugeiconsIcon icon={GoForward10SecIcon} />
							</Button>
							<ToggleGroup
								value={[String(speed)]}
								onValueChange={(v) => v[0] && changeSpeed(Number(v[0]))}
								variant="outline"
								size="sm"
								spacing={0}
								className="ml-2"
							>
								{SPEEDS.map((s) => (
									<ToggleGroupItem
										key={s}
										value={String(s)}
										className="font-mono text-xs"
									>
										{s}×
									</ToggleGroupItem>
								))}
							</ToggleGroup>
							<span className="text-muted-foreground ml-auto font-mono text-xs">
								space play/pause · ← → 10 s · ↑ ↓ car ahead/behind · C camera ·
								esc stop
							</span>
						</div>
						<div className="relative pt-3">
							{/* SC / VSC / red flag shading */}
							<div className="pointer-events-none absolute inset-x-0 top-0 h-2">
								{periods.map((p) => (
									<Tooltip key={`${p.kind}-${p.from}`}>
										<TooltipTrigger
											render={
												<div
													className={`pointer-events-auto absolute h-2 rounded-full ${p.kind === "RED" ? "bg-red-600" : "bg-yellow-400"}`}
													style={{
														left: `${(p.from / meta.duration) * 100}%`,
														width: `${Math.max(0.4, ((p.to - p.from) / meta.duration) * 100)}%`,
													}}
												/>
											}
										/>
										<TooltipContent>{p.kind}</TooltipContent>
									</Tooltip>
								))}
							</div>
							{/* every overtake, as a tick: the busy parts of the race stand out */}
							<div className="pointer-events-none absolute inset-x-0 top-0 h-2 opacity-70">
								{meta.overtakes.map((o) => (
									<span
										key={`${o.t}-${o.by}-${o.on}`}
										className="bg-foreground/50 absolute top-0.5 h-1.5 w-px"
										style={{ left: `${(o.t / meta.duration) * 100}%` }}
									/>
								))}
							</div>
							<Slider
								value={[now]}
								min={0}
								max={meta.duration}
								step={1}
								onValueChange={(v) => seek(Array.isArray(v) ? (v[0] ?? 0) : v)}
								aria-label="Timeline"
							/>
							<div className="text-muted-foreground relative mt-1 h-4 font-mono text-[10px]">
								{leaderLaps
									.filter(([n]) => n === 1 || n % 10 === 0)
									.map(([n, t]) => (
										<button
											type="button"
											key={n}
											className="hover:text-foreground absolute -translate-x-1/2"
											style={{ left: `${(t / meta.duration) * 100}%` }}
											onClick={() => seek(t)}
										>
											L{n}
										</button>
									))}
							</div>
						</div>
					</CardContent>
				</Card>
			</div>

			<div className="grid content-start gap-3">
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center justify-between">
							<span className="flex items-center gap-2">
								<HugeiconsIcon
									icon={RankingIcon}
									className="text-primary size-4"
								/>
								Order
							</span>
							<span className="text-muted-foreground font-mono text-xs">
								gap · int · tyre
							</span>
						</CardTitle>
					</CardHeader>
					<CardContent className="px-2">
						<LayoutGroup>
							<div className="grid">
								{board.map((r) => (
									<motion.button
										type="button"
										layout
										transition={{ type: "spring", stiffness: 500, damping: 40 }}
										key={r.number}
										onClick={() =>
											follow === r.number ? stopRiding() : pick(r.number)
										}
										className={`grid grid-cols-[1.4rem_3px_2.6rem_1fr_3.4rem_auto] items-center gap-2 rounded-md px-2 py-[3px] text-left text-xs ${follow === r.number ? "bg-primary/12 ring-primary/30 ring-1" : "hover:bg-muted/50"} ${r.out ? "opacity-45" : ""}`}
									>
										<span className="text-muted-foreground font-mono">
											{r.out ? "—" : r.position < 99 ? r.position : "—"}
										</span>
										<span className="h-4" style={{ background: r.colour }} />
										<span className="font-mono font-bold">{r.code}</span>
										<span className="text-muted-foreground tabular truncate text-right font-mono">
											{r.out ? (
												<Badge
													variant="destructive"
													className="h-4 px-1 text-[10px]"
												>
													{r.out}
												</Badge>
											) : r.inPit ? (
												<Badge
													variant="secondary"
													className="h-4 px-1 text-[10px]"
												>
													PIT
												</Badge>
											) : (
												fmtGap(r.position === 1 ? null : r.gap)
											)}
										</span>
										<span className="text-muted-foreground tabular text-right font-mono">
											{r.position === 1 || r.out ? "" : fmtGap(r.interval)}
										</span>
										<span className="text-muted-foreground flex items-center gap-1 font-mono text-[10px]">
											<CompoundBadge value={r.compound} size={15} />
											{r.tyreAge}
										</span>
									</motion.button>
								))}
							</div>
						</LayoutGroup>
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center justify-between text-sm">
							<span className="flex items-center gap-2">
								<HugeiconsIcon
									icon={ArrowDataTransferHorizontalIcon}
									className="text-primary size-4"
								/>
								Overtakes
							</span>
							<span className="text-muted-foreground font-mono text-xs">
								{passes.length} / {meta.overtakes.length}
							</span>
						</CardTitle>
					</CardHeader>
					<CardContent className="grid gap-1">
						{passes.length === 0 && (
							<span className="text-muted-foreground text-xs">
								{meta.overtakes.length
									? "No passes yet"
									: "No overtake data for this session"}
							</span>
						)}
						{passes
							.slice(-5)
							.reverse()
							.map((o) => {
								const a = driverBy.get(o.by);
								const b = driverBy.get(o.on);
								return (
									<button
										type="button"
										key={`${o.t}-${o.by}-${o.on}`}
										onClick={() => {
											seek(o.t - 5);
											pick(o.by);
										}}
										className="hover:bg-muted/50 -mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-xs"
									>
										<span className="text-muted-foreground w-7 shrink-0 font-mono">
											L{currentLap(meta, o.t)}
										</span>
										<span
											className="h-3 w-[3px] rounded-full"
											style={{ background: a?.colour }}
										/>
										<span className="font-mono font-bold">{a?.code}</span>
										<span className="text-muted-foreground">passes</span>
										<span className="font-mono">{b?.code}</span>
										<span className="text-muted-foreground ml-auto font-mono">
											P{o.position}
										</span>
									</button>
								);
							})}
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-sm">
							<HugeiconsIcon
								icon={Megaphone01Icon}
								className="text-primary size-4"
							/>{" "}
							Race control
						</CardTitle>
					</CardHeader>
					<CardContent className="grid gap-1.5">
						{feed.length === 0 && (
							<span className="text-muted-foreground text-xs">
								No messages yet
							</span>
						)}
						<AnimatePresence initial={false} mode="popLayout">
							{feed.map((m) => (
								<motion.div
									key={`${m.t}-${m.message}`}
									initial={{ opacity: 0, x: -6 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0 }}
									className="flex items-start gap-2 text-xs"
								>
									<span className="text-muted-foreground w-7 shrink-0 font-mono">
										{m.lap ? `L${m.lap}` : ""}
									</span>
									{m.flag && <FlagBadge flag={m.flag} />}
									<span>{m.message}</span>
								</motion.div>
							))}
						</AnimatePresence>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

/** "VER passes PIA for P2": shown for a few seconds as each pass happens. */
function OvertakeBanner({
	by,
	on,
	position,
}: {
	by: ReplayMeta["drivers"][number] | undefined;
	on: ReplayMeta["drivers"][number] | undefined;
	position: number;
}) {
	if (!by || !on) return null;
	return (
		<motion.div
			initial={{ opacity: 0, y: -12, scale: 0.96 }}
			animate={{ opacity: 1, y: 0, scale: 1 }}
			exit={{ opacity: 0, y: -8 }}
			className="glass pointer-events-none absolute top-16 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5 text-white shadow-2xl"
		>
			<span className="bg-primary rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-widest">
				OVERTAKE
			</span>
			<span className="flex items-center gap-1.5 font-mono text-sm font-bold">
				<span
					className="h-4 w-1 rounded-full"
					style={{ background: by.colour }}
				/>
				{by.code}
			</span>
			<span className="font-mono text-xs text-white/60">passes</span>
			<span className="flex items-center gap-1.5 font-mono text-sm text-white/70">
				<span
					className="h-4 w-1 rounded-full"
					style={{ background: on.colour }}
				/>
				{on.code}
			</span>
			<span className="font-mono text-xs text-white/60">for P{position}</span>
		</motion.div>
	);
}

/** Who the camera rides with: position, gaps, tyre, car, and quick switching. */
function RideAlongPanel({
	row,
	camera,
	onPrev,
	onNext,
	onStop,
}: {
	row: BoardRow;
	camera: CameraMode | null;
	onPrev: () => void;
	onNext: () => void;
	onStop: () => void;
}) {
	const model = carModelFor(row.team);
	return (
		<div className="glass absolute bottom-3 left-3 flex items-stretch overflow-hidden rounded-xl text-white shadow-2xl">
			<span className="w-1.5" style={{ background: row.colour }} />
			<div className="grid gap-0.5 px-3 py-2">
				<div className="flex items-baseline gap-2">
					<span className="font-mono text-xl font-black italic">
						P{row.position < 99 ? row.position : "–"}
					</span>
					<span className="font-mono text-lg font-bold">{row.code}</span>
					<span className="text-xs text-white/60">{row.team}</span>
				</div>
				<div className="flex items-center gap-3 font-mono text-[11px] text-white/70">
					<span>
						{row.position === 1 ? "Leader" : `Gap ${fmtGap(row.gap) || "—"}`}
					</span>
					{row.position > 1 && <span>Int {fmtGap(row.interval) || "—"}</span>}
					<span className="flex items-center gap-1">
						<CompoundBadge value={row.compound} size={14} />
						{row.tyreAge} {row.tyreAge === 1 ? "lap" : "laps"}
					</span>
					{row.inPit && (
						<Badge variant="secondary" className="h-4 px-1 text-[10px]">
							PIT
						</Badge>
					)}
				</div>
				<div className="font-mono text-[10px] text-white/45">
					{model.accurate ? model.name : "stand-in chassis"}
					{camera && camera !== "overview" ? ` · ${camera} cam` : ""}
				</div>
			</div>
			<div className="flex items-center gap-1 border-l border-white/10 px-2">
				<Button
					size="icon-sm"
					variant="ghost"
					aria-label="Car ahead"
					onClick={onPrev}
					className="text-white hover:bg-white/10 hover:text-white"
				>
					<HugeiconsIcon icon={ArrowUp01Icon} />
				</Button>
				<Button
					size="icon-sm"
					variant="ghost"
					aria-label="Car behind"
					onClick={onNext}
					className="text-white hover:bg-white/10 hover:text-white"
				>
					<HugeiconsIcon icon={ArrowDown01Icon} />
				</Button>
				<Button
					size="sm"
					variant="ghost"
					onClick={onStop}
					className="text-white hover:bg-white/10 hover:text-white"
				>
					Stop
				</Button>
			</div>
		</div>
	);
}

function fmtGap(v: number | string | null) {
	if (v === null || v === undefined) return "";
	if (typeof v === "string") return v;
	return `+${v.toFixed(1)}`;
}

/** 2D map: positions are drawn straight into the SVG every animation frame. */
function Map2D({
	meta,
	store,
	clock,
	follow,
	onPick,
}: {
	meta: ReplayMeta;
	store: FrameStore;
	clock: React.RefObject<Clock>;
	follow: number | null;
	onPick: (n: number) => void;
}) {
	const nodes = useRef(new Map<number, SVGGElement>());
	const projRef = useRef<((x: number, y: number) => [number, number]) | null>(
		null,
	);

	useEffect(() => {
		let raf = 0;
		const loop = () => {
			const t = clock.current?.t ?? 0;
			const project = projRef.current;
			if (project) {
				for (const d of meta.drivers) {
					const g = nodes.current.get(d.number);
					if (!g) continue;
					const p = store.position(d.number, t);
					// retired cars leave the map shortly after they stop
					const gone =
						d.retiredAt !== null && isOut(d, t) && t > d.retiredAt + 20;
					if (!p || gone) {
						g.style.opacity = "0";
						continue;
					}
					const [x, y] = project(p[0], p[1]);
					g.style.opacity = "1";
					g.setAttribute(
						"transform",
						`translate(${x.toFixed(1)},${y.toFixed(1)})`,
					);
				}
			}
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [meta, store, clock]);

	if (!meta.circuit)
		return <ErrorState message="No circuit map for this session" />;
	return (
		<div className="flex h-full items-center justify-center p-4 text-white">
			<TrackMap
				outline={meta.circuit.outline}
				rotation={meta.circuit.rotation}
				corners={meta.circuit.corners}
				height="100%"
				viewWidth={1000}
				viewHeight={620}
			>
				{(proj) => {
					projRef.current = proj.project;
					return (
						<g>
							{meta.drivers.map((d) => (
								// biome-ignore lint/a11y/noStaticElementInteractions: the leaderboard offers the same action as buttons
								<g
									key={d.number}
									ref={(g) => {
										if (g) nodes.current.set(d.number, g);
									}}
									style={{ opacity: 0, cursor: "pointer" }}
									onClick={() => onPick(d.number)}
								>
									<circle
										r={follow === d.number ? 11 : 8}
										fill={d.colour}
										stroke={follow === d.number ? "#fff" : "#000"}
										strokeWidth={2}
									/>
									<text
										y={-13}
										textAnchor="middle"
										fontSize={11}
										className="font-mono"
										fill="#fff"
										stroke="#000"
										strokeWidth={3}
										paintOrder="stroke"
									>
										{d.code}
									</text>
								</g>
							))}
						</g>
					);
				}}
			</TrackMap>
		</div>
	);
}
