/**
 * Colour helpers. Team colours are the identity fans expect, but they were
 * not designed for colour-blind separation and teammates share one. When two
 * series would be hard to tell apart we fall back to the validated slots.
 */

export const SAFE_SERIES = [
	"var(--chart-1)",
	"var(--chart-2)",
	"var(--chart-3)",
] as const;

function hexToOklab(hex: string) {
	const h = hex.replace("#", "");
	const c = [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255);
	const [r, g, b] = c.map((v) =>
		v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
	) as [number, number, number];
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	] as const;
}

export function colourDistance(a: string, b: string) {
	try {
		const x = hexToOklab(a);
		const y = hexToOklab(b);
		return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100;
	} catch {
		return 100;
	}
}

/** Team colours if every pair is clearly distinct, otherwise safe slots. */
export function seriesColours(teamColours: string[]) {
	for (let i = 0; i < teamColours.length; i++)
		for (let j = i + 1; j < teamColours.length; j++)
			if (colourDistance(teamColours[i]!, teamColours[j]!) < 18) {
				return {
					colours: teamColours.map((_, k) => SAFE_SERIES[k % 3]!),
					safe: true,
				};
			}
	return { colours: teamColours, safe: false };
}

export const COMPOUND: Record<
	string,
	{ colour: string; letter: string; label: string }
> = {
	SOFT: { colour: "var(--tyre-soft)", letter: "S", label: "Soft" },
	MEDIUM: { colour: "var(--tyre-medium)", letter: "M", label: "Medium" },
	HARD: { colour: "var(--tyre-hard)", letter: "H", label: "Hard" },
	INTERMEDIATE: { colour: "var(--tyre-inter)", letter: "I", label: "Inter" },
	WET: { colour: "var(--tyre-wet)", letter: "W", label: "Wet" },
	UNKNOWN: { colour: "var(--muted-foreground)", letter: "?", label: "Unknown" },
};

export const compound = (c: string | null | undefined) =>
	COMPOUND[(c ?? "UNKNOWN").toUpperCase()] ?? COMPOUND.UNKNOWN!;
