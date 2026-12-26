import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Lap } from "./openf1";
import { driverLabel, fastestLap, hex, lapWindow, teamKey } from "./util";

const lap = (over: Partial<Lap>): Lap =>
	({
		driver_number: 1,
		lap_number: 1,
		lap_duration: 90,
		date_start: "2026-05-01T14:00:00.000Z",
		is_pit_out_lap: false,
		...over,
	}) as Lap;

describe("teamKey", () => {
	it("matches OpenF1 and Jolpica names for the same team", () => {
		const pairs: [string, string][] = [
			["Red Bull Racing", "Red Bull"],
			["Mercedes", "Mercedes-AMG Petronas F1 Team"],
			["Ferrari", "Scuderia Ferrari"],
			["McLaren", "McLaren F1 Team"],
			["Williams", "Williams Racing"],
			["Aston Martin", "Aston Martin Aramco"],
			["Racing Bulls", "RB F1 Team"],
			["Kick Sauber", "Sauber"],
			["Audi", "Sauber"],
		];
		for (const [a, b] of pairs)
			assert.equal(teamKey(a), teamKey(b), `${a} vs ${b}`);
	});

	it("keeps different teams apart", () => {
		assert.notEqual(teamKey("Red Bull Racing"), teamKey("Racing Bulls"));
		assert.notEqual(teamKey("Haas F1 Team"), teamKey("Alpine F1 Team"));
	});
});

describe("fastestLap", () => {
	it("picks the quickest timed lap for that driver", () => {
		const laps = [
			lap({ lap_number: 1, lap_duration: 92 }),
			lap({ lap_number: 2, lap_duration: 89.5 }),
			lap({ lap_number: 3, lap_duration: 90 }),
			lap({ driver_number: 44, lap_number: 2, lap_duration: 85 }),
		];
		assert.equal(fastestLap(laps, 1)?.lap_number, 2);
	});

	it("skips pit-out laps and laps without a time or start", () => {
		const laps = [
			lap({ lap_number: 1, lap_duration: 70, is_pit_out_lap: true }),
			lap({ lap_number: 2, lap_duration: null as unknown as number }),
			lap({
				lap_number: 3,
				lap_duration: 71,
				date_start: null as unknown as string,
			}),
			lap({ lap_number: 4, lap_duration: 91 }),
		];
		assert.equal(fastestLap(laps, 1)?.lap_number, 4);
	});

	it("returns undefined when the driver has no usable lap", () => {
		assert.equal(fastestLap([lap({ driver_number: 44 })], 1), undefined);
	});
});

describe("small helpers", () => {
	it("pads the telemetry window by 1.5 s on each side", () => {
		const w = lapWindow(lap({ lap_duration: 90 }));
		assert.equal(w.from, "2026-05-01T13:59:58.500Z");
		assert.equal(w.to, "2026-05-01T14:01:31.500Z");
	});

	it("normalises team colours", () => {
		assert.equal(hex("3671C6"), "#3671C6");
		assert.equal(hex("#3671C6"), "#3671C6");
		assert.equal(hex(null), "#888888");
	});

	it("falls back to the car number when the driver is unknown", () => {
		assert.equal(driverLabel(undefined, 16), "#16");
		assert.equal(driverLabel({ name_acronym: "LEC" } as never, 16), "LEC");
	});
});
