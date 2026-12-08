"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

export function EngineStatus() {
	const trpc = useTRPC();
	const api = useQuery({
		...trpc.healthCheck.queryOptions(),
		refetchInterval: 30_000,
	});
	const engine = useQuery({
		...trpc.engine.status.queryOptions(),
		refetchInterval: 30_000,
		retry: false,
	});
	const rows = [
		{ label: "API", ok: api.data === "OK", pending: api.isLoading },
		{
			label: "Python engine",
			ok: engine.data?.online === true,
			pending: engine.isLoading,
		},
	];
	return (
		<div className="text-muted-foreground grid gap-1 px-2 py-1 font-mono text-[11px] group-data-[collapsible=icon]:hidden">
			{rows.map((r) => (
				<div key={r.label} className="flex items-center gap-2">
					<span
						className={`size-1.5 rounded-full ${r.pending ? "bg-muted-foreground animate-pulse" : r.ok ? "bg-emerald-500" : "bg-red-500"}`}
					/>
					<span>{r.label}</span>
					<span className="ml-auto">
						{r.pending ? "…" : r.ok ? "online" : "offline"}
					</span>
				</div>
			))}
		</div>
	);
}
