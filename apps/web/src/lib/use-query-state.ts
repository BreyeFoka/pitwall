"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/** Tiny URL-backed state so every analysis view is shareable by link. */
export function useQueryState() {
	const params = useSearchParams();
	const router = useRouter();
	const pathname = usePathname();

	const set = useCallback(
		(patch: Record<string, string | number | null | undefined>) => {
			const next = new URLSearchParams(params.toString());
			for (const [k, v] of Object.entries(patch)) {
				if (v === null || v === undefined || v === "") next.delete(k);
				else next.set(k, String(v));
			}
			router.replace(`${pathname}?${next.toString()}`, { scroll: false });
		},
		[params, pathname, router],
	);

	const getNumber = (k: string) => {
		const v = params.get(k);
		return v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v);
	};

	return { params, set, getNumber };
}
