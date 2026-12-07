"""
Pitwall telemetry engine.

A small FastAPI service. The TypeScript API answers everything OpenF1 can
serve directly; this service does the statistical modelling: fuel-corrected
tyre degradation and race-pace distributions on green-flag laps.
Data comes from FastF1 when F1 credentials are configured, otherwise OpenF1.
"""

from __future__ import annotations

import logging
import os
import warnings
from pathlib import Path

import fastf1
import numpy as np
import pandas as pd
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from .data import clean_laps, fastf1_enabled, load_laps

warnings.filterwarnings("ignore", category=FutureWarning)
CACHE_DIR = Path(os.environ.get("FASTF1_CACHE", Path(__file__).resolve().parent.parent / ".fastf1-cache"))
CACHE_DIR.mkdir(parents=True, exist_ok=True)
fastf1.Cache.enable_cache(str(CACHE_DIR))
fastf1.set_log_level(logging.ERROR)

# A car burns ~1.7 kg of fuel a lap and each kg costs ~0.03 s, so laps get
# ~0.055 s quicker from weight loss alone. Add it back to isolate tyre wear.
FUEL_EFFECT_S_PER_LAP = float(os.environ.get("FUEL_EFFECT", "0.055"))

app = FastAPI(title="Pitwall telemetry engine", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"], allow_headers=["*"])


@app.get("/health")
def health():
    return {"ok": True, "fastf1": fastf1.__version__, "source": "fastf1" if fastf1_enabled() else "openf1"}


def _driver_meta(dl: pd.DataFrame) -> dict:
    first = dl.iloc[0]
    return {
        "code": str(first["Driver"]),
        "number": int(first["DriverNumber"]),
        "team": str(first["Team"]),
        "colour": str(first["Colour"]),
    }


@app.get("/v1/tyre-deg")
def tyre_deg(year: int, date: str = Query(..., description="session UTC date YYYY-MM-DD"), session: str = "Race"):
    raw = load_laps(year, date, session)
    laps = clean_laps(raw)
    laps = laps.assign(Corrected=laps["Seconds"] + FUEL_EFFECT_S_PER_LAP * (laps["LapNumber"] - 1))

    drivers = []
    slopes: dict[str, list[float]] = {}
    lap_counts: dict[str, int] = {}

    for _, dl in laps.groupby("Driver"):
        stints = []
        for stint_no, st in dl.groupby("Stint"):
            st = st.sort_values("LapNumber")
            compound = str(st["Compound"].iloc[0] or "UNKNOWN").upper()
            age = st["TyreLife"].fillna(0).astype(float).to_numpy()
            y = st["Corrected"].to_numpy()
            slope = r2 = None
            if len(st) >= 5 and np.ptp(age) > 0:
                k, b = np.polyfit(age, y, 1)
                pred = k * age + b
                ss_res = float(np.sum((y - pred) ** 2))
                ss_tot = float(np.sum((y - y.mean()) ** 2)) or 1e-9
                slope, r2 = round(float(k), 4), round(float(1 - ss_res / ss_tot), 3)
                if len(st) >= 6:
                    slopes.setdefault(compound, []).append(slope)
            lap_counts[compound] = lap_counts.get(compound, 0) + len(st)
            stints.append(
                {
                    "stint": int(stint_no),
                    "compound": compound,
                    "slope": slope,
                    "r2": r2,
                    "laps": [
                        {
                            "lap": int(r.LapNumber),
                            "age": int(r.TyreLife) if pd.notna(r.TyreLife) else 0,
                            "time": round(float(r.Seconds), 3),
                            "corrected": round(float(r.Corrected), 3),
                        }
                        for r in st.itertuples()
                    ],
                }
            )
        drivers.append({**_driver_meta(dl), "stints": stints})

    return {
        "event": raw.attrs.get("event", ""),
        "session": session,
        "source": raw.attrs.get("source", ""),
        "fuelCorrection": FUEL_EFFECT_S_PER_LAP,
        "compounds": [
            {
                "compound": c,
                "slope": round(float(np.median(slopes[c])), 4) if c in slopes else None,
                "laps": n,
                "stints": len(slopes.get(c, [])),
            }
            for c, n in sorted(lap_counts.items())
        ],
        "drivers": drivers,
    }


@app.get("/v1/race-pace")
def race_pace(year: int, date: str, session: str = "Race"):
    raw = load_laps(year, date, session)
    laps = clean_laps(raw)
    out = []
    for _, dl in laps.groupby("Driver"):
        secs = dl.sort_values("LapNumber")["Seconds"].to_numpy(dtype=float)
        if len(secs) < 5:
            continue
        q1, med, q3 = np.percentile(secs, [25, 50, 75])
        out.append(
            {
                **_driver_meta(dl),
                "laps": [round(float(x), 3) for x in secs],
                "median": round(float(med), 3),
                "q1": round(float(q1), 3),
                "q3": round(float(q3), 3),
                "min": round(float(secs.min()), 3),
                "max": round(float(secs.max()), 3),
                "consistency": round(float(np.std(secs)), 3),
            }
        )
    out.sort(key=lambda r: r["median"])
    return {"event": raw.attrs.get("event", ""), "source": raw.attrs.get("source", ""), "drivers": out}
