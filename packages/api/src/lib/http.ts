/**
 * Polite upstream fetching.
 *
 * OpenF1's free tier allows roughly 3 requests/second and 30/minute, so every
 * OpenF1 request goes through a single queue that keeps under both limits and
 * backs off on HTTP 429.
 */

type Limiter = {
	minGapMs: number;
	perMinute: number;
	recent: number[];
	chain: Promise<void>;
};

const limiters = new Map<string, Limiter>();

function limiterFor(host: string): Limiter {
	let limiter = limiters.get(host);
	if (!limiter) {
		const isOpenF1 = host.includes("openf1");
		limiter = {
			minGapMs: isOpenF1 ? 360 : 260,
			perMinute: isOpenF1 ? 29 : 200,
			recent: [],
			chain: Promise.resolve(),
		};
		limiters.set(host, limiter);
	}
	return limiter;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquire(limiter: Limiter) {
	const turn = limiter.chain.then(async () => {
		for (;;) {
			const now = Date.now();
			limiter.recent = limiter.recent.filter((t) => now - t < 60_000);
			const last = limiter.recent.at(-1) ?? 0;
			const gapWait = last + limiter.minGapMs - now;
			const minuteWait =
				limiter.recent.length >= limiter.perMinute
					? (limiter.recent[0] ?? now) + 60_000 - now
					: 0;
			const wait = Math.max(gapWait, minuteWait);
			if (wait <= 0) break;
			await sleep(wait);
		}
		limiter.recent.push(Date.now());
	});
	limiter.chain = turn.catch(() => undefined);
	await turn;
}

export class UpstreamError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

export async function getJson<T>(url: string, attempt = 0): Promise<T> {
	const { host } = new URL(url);
	await acquire(limiterFor(host));

	const res = await fetch(url, {
		headers: {
			accept: "application/json",
			"user-agent": "pitwall/0.1 (+f1 analytics)",
		},
		signal: AbortSignal.timeout(45_000),
	});

	if (res.status === 429 && attempt < 4) {
		const retryAfter =
			Number(res.headers.get("retry-after")) || 2 ** attempt * 3;
		await sleep(retryAfter * 1000);
		return getJson<T>(url, attempt + 1);
	}

	// OpenF1 answers 404 {"detail":"No results found."} for empty result sets
	if (res.status === 404 && host.includes("openf1")) return [] as T;

	if (!res.ok) {
		if (res.status >= 500 && attempt < 2) {
			await sleep(1500 * (attempt + 1));
			return getJson<T>(url, attempt + 1);
		}
		throw new UpstreamError(`${host} responded ${res.status}`, res.status);
	}

	const body = (await res.json()) as T | { detail: string };
	if (
		body &&
		typeof body === "object" &&
		!Array.isArray(body) &&
		"detail" in body
	) {
		return [] as T;
	}
	return body as T;
}
