/** 83.456 -> "1:23.456" */
export function lapTime(s: number | null | undefined, digits = 3) {
	if (s === null || s === undefined || !Number.isFinite(s)) return "—";
	const m = Math.floor(s / 60);
	const rest = (s - m * 60).toFixed(digits).padStart(digits + 3, "0");
	return m > 0 ? `${m}:${rest}` : (s - m * 60).toFixed(digits);
}

export function gap(s: number | string | null | undefined) {
	if (s === null || s === undefined) return "—";
	if (typeof s === "string") return s;
	if (s === 0) return "Leader";
	return `+${s.toFixed(3)}`;
}

export function signed(n: number | null | undefined, digits = 3, unit = "") {
	if (n === null || n === undefined || !Number.isFinite(n)) return "—";
	return `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(digits)}${unit}`;
}

export function num(n: number | null | undefined, digits = 0, unit = "") {
	if (n === null || n === undefined || !Number.isFinite(n)) return "—";
	return `${n.toFixed(digits)}${unit}`;
}

export function dateRange(start: string, end: string) {
	const s = new Date(start);
	const e = new Date(end);
	const fmt = (d: Date, withMonth: boolean) =>
		d.toLocaleDateString(
			undefined,
			withMonth ? { day: "numeric", month: "short" } : { day: "numeric" },
		);
	return s.getMonth() === e.getMonth()
		? `${fmt(s, false)}–${fmt(e, true)}`
		: `${fmt(s, true)} – ${fmt(e, true)}`;
}

export function clock(seconds: number) {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const ss = String(s % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function relativeDays(iso: string) {
	const days = Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
	if (days === 0) return "today";
	if (days === 1) return "tomorrow";
	if (days === -1) return "yesterday";
	return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
