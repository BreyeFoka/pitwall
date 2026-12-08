"use client";

import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@pitwall/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { useQueryState } from "@/lib/use-query-state";
import { useTRPC } from "@/utils/trpc";

type Kind = "any" | "race" | "quali";

const matches = (kind: Kind, name: string) => {
	if (kind === "race") return name === "Race" || name === "Sprint";
	if (kind === "quali") return /qualifying|shootout/i.test(name);
	return true;
};

/**
 * Session selection backed by the URL (?y=2026&s=11432) so every view can be
 * shared as a link. If no session is set it defaults to the most recent
 * completed session of the wanted kind.
 */
export function useSessionSelection(kind: Kind = "any") {
	const trpc = useTRPC();
	const { params, set, getNumber } = useQueryState();
	const thisYear = new Date().getFullYear();
	const year = getNumber("y") ?? thisYear;
	const sessionKey = getNumber("s");

	const seasons = useQuery(trpc.calendar.seasons.queryOptions());
	const meetings = useQuery(trpc.calendar.meetings.queryOptions({ year }));

	const options = useMemo(
		() =>
			(meetings.data ?? [])
				.map((m) => ({
					...m,
					sessions: m.sessions.filter(
						(s) => s.done && !s.cancelled && matches(kind, s.name),
					),
				}))
				.filter((m) => m.sessions.length > 0),
		[meetings.data, kind],
	);

	const current = useMemo(() => {
		for (const m of options) {
			const s = m.sessions.find((x) => x.sessionKey === sessionKey);
			if (s) return { meeting: m, session: s };
		}
		return null;
	}, [options, sessionKey]);

	// default to the latest finished session of this kind
	useEffect(() => {
		if (sessionKey !== null || !meetings.data) return;
		const last = options.at(-1);
		const prefer = kind === "race" ? ["Race"] : ["Qualifying", "Race"];
		const s =
			prefer
				.map((p) => last?.sessions.find((x) => x.name === p))
				.find(Boolean) ?? last?.sessions.at(-1);
		if (s) set({ y: year, s: s.sessionKey });
		else if (year === thisYear && meetings.data.length === 0)
			set({ y: thisYear - 1 });
	}, [sessionKey, meetings.data, options, kind, set, year, thisYear]);

	return {
		year,
		sessionKey: current ? sessionKey : null,
		pendingKey: sessionKey,
		meeting: current?.meeting ?? null,
		session: current?.session ?? null,
		options,
		seasons: seasons.data ?? [thisYear],
		loading: meetings.isLoading,
		params,
		set,
		setYear: (y: number) => set({ y, s: null }),
		setSession: (s: number) => set({ s }),
	};
}

export function SessionPicker({
	sel,
}: {
	sel: ReturnType<typeof useSessionSelection>;
}) {
	const meetingKey = sel.meeting?.meetingKey ?? null;
	const meeting = sel.options.find((m) => m.meetingKey === meetingKey);

	const yearItems = sel.seasons.map((y) => ({
		value: String(y),
		label: String(y),
	}));
	const meetingItems = sel.options.map((m) => ({
		value: String(m.meetingKey),
		label: m.name.replace(" Grand Prix", " GP"),
	}));
	const sessionItems = (meeting?.sessions ?? []).map((s) => ({
		value: String(s.sessionKey),
		label: s.name,
	}));

	return (
		<div className="flex flex-wrap items-center gap-2">
			<Select
				items={yearItems}
				value={String(sel.year)}
				onValueChange={(v) => v && sel.setYear(Number(v))}
			>
				<SelectTrigger className="w-24" aria-label="Season">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{yearItems.map((i) => (
						<SelectItem key={i.value} value={i.value}>
							{i.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Select
				items={meetingItems}
				value={meetingKey ? String(meetingKey) : null}
				onValueChange={(v) => {
					const m = sel.options.find((x) => String(x.meetingKey) === v);
					const s =
						m?.sessions.find(
							(x) =>
								x.name ===
								sessionItems.find((i) => i.value === String(sel.sessionKey))
									?.label,
						) ?? m?.sessions.at(-1);
					if (s) sel.setSession(s.sessionKey);
				}}
			>
				<SelectTrigger className="w-52" aria-label="Grand Prix">
					<SelectValue placeholder={sel.loading ? "Loading…" : "Grand Prix"} />
				</SelectTrigger>
				<SelectContent>
					{meetingItems.map((i) => (
						<SelectItem key={i.value} value={i.value}>
							{i.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Select
				items={sessionItems}
				value={sel.sessionKey ? String(sel.sessionKey) : null}
				onValueChange={(v) => v && sel.setSession(Number(v))}
			>
				<SelectTrigger className="w-36" aria-label="Session">
					<SelectValue placeholder="Session" />
				</SelectTrigger>
				<SelectContent>
					{sessionItems.map((i) => (
						<SelectItem key={i.value} value={i.value}>
							{i.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
