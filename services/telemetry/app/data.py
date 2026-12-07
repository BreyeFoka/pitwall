"""
Lap data loaders.

Both loaders return the same normalised DataFrame:

    Driver, DriverNumber, Team, Colour, LapNumber, Seconds, Stint, Compound,
    TyreLife, PitIn, PitOut, Green

FastF1 is preferred (cleaner timing, exact track status) but since 2026 the F1
live-timing archive needs an F1 account (F1_USERNAME / F1_PASSWORD). Without
one, the OpenF1 loader rebuilds the same table from OpenF1 laps, stints, pit
stops and race-control messages.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from datetime import date as date_type
from datetime import timedelta
from functools import lru_cache

import pandas as pd
import requests
from fastapi import HTTPException

log = logging.getLogger("pitwall.engine")

OPENF1 = "https://api.openf1.org/v1"
COLUMNS = [
    "Driver", "DriverNumber", "Team", "Colour", "LapNumber", "Seconds",
    "Stint", "Compound", "TyreLife", "PitIn", "PitOut", "Green",
]

_http = requests.Session()
_http.headers["user-agent"] = "pitwall-engine/0.1"
_rate_lock = threading.Lock()
_last_call = 0.0


def openf1(path: str, **params) -> list[dict]:
    global _last_call
    for attempt in range(4):
        with _rate_lock:
            wait = _last_call + 0.4 - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            _last_call = time.monotonic()
        res = _http.get(f"{OPENF1}/{path}", params=params, timeout=60)
        if res.status_code == 429:
            time.sleep(2 ** attempt * 2)
            continue
        if res.status_code == 404:
            return []
        res.raise_for_status()
        body = res.json()
        return body if isinstance(body, list) else []
    raise HTTPException(503, "OpenF1 rate limit, try again shortly")


# ---------------------------------------------------------------- FastF1 path

def fastf1_enabled() -> bool:
    return bool(os.environ.get("F1_USERNAME") and os.environ.get("F1_PASSWORD")) or os.environ.get(
        "PITWALL_FORCE_FASTF1"
    ) == "1"


@lru_cache(maxsize=6)
def _fastf1_laps(year: int, day: str, session_name: str) -> pd.DataFrame:
    import fastf1

    schedule = fastf1.get_event_schedule(year, include_testing=False)
    target = date_type.fromisoformat(day)
    rnd = None
    for _, ev in schedule.iterrows():
        for i in range(1, 6):
            when = ev.get(f"Session{i}DateUtc")
            if ev.get(f"Session{i}") == session_name and pd.notna(when) and pd.Timestamp(when).date() == target:
                rnd = int(ev["RoundNumber"])
    if rnd is None:
        raise LookupError("event not found in FastF1 schedule")

    s = fastf1.get_session(year, rnd, session_name)
    s.load(laps=True, telemetry=False, weather=False, messages=False)
    laps = s.laps
    if laps is None or laps.empty:
        raise LookupError("FastF1 returned no laps")

    colours = {
        str(r["Abbreviation"]): f"#{str(r.get('TeamColor') or '888888').lstrip('#')}"
        for _, r in s.results.iterrows()
    }
    out = pd.DataFrame(
        {
            "Driver": laps["Driver"].astype(str),
            "DriverNumber": laps["DriverNumber"].astype(int),
            "Team": laps["Team"].astype(str),
            "LapNumber": laps["LapNumber"].astype(int),
            "Seconds": laps["LapTime"].dt.total_seconds(),
            "Stint": laps["Stint"].fillna(0).astype(int),
            "Compound": laps["Compound"].fillna("UNKNOWN").astype(str).str.upper(),
            "TyreLife": laps["TyreLife"].astype(float),
            "PitIn": laps["PitInTime"].notna(),
            "PitOut": laps["PitOutTime"].notna(),
            "Green": laps["TrackStatus"].astype(str).str.fullmatch(r"1+"),
        }
    )
    out["Colour"] = out["Driver"].map(colours).fillna("#888888")
    out.attrs["event"] = s.event["EventName"]
    out.attrs["source"] = "fastf1"
    return out[COLUMNS]


# ---------------------------------------------------------------- OpenF1 path

def _neutralised_laps(messages: list[dict]) -> set[int]:
    """Laps run under SC, VSC or red flag, from race-control messages."""
    bad: set[int] = set()
    start: int | None = None
    for m in sorted(messages, key=lambda r: r["date"]):
        text = (m.get("message") or "").upper()
        lap = m.get("lap_number")
        if lap is None:
            continue
        deployed = ("SAFETY CAR DEPLOYED" in text) or (m.get("flag") == "RED")
        ended = (
            "SAFETY CAR IN THIS LAP" in text
            or "VSC ENDING" in text
            or "SAFETY CAR ENDING" in text
            or (m.get("flag") == "GREEN" and start is not None)
        )
        if deployed and start is None:
            start = lap
        elif ended and start is not None:
            bad.update(range(start, lap + 2))  # include the restart lap
            start = None
    if start is not None:
        bad.update(range(start, start + 4))
    return bad


@lru_cache(maxsize=12)
def _openf1_laps(year: int, day: str, session_name: str) -> pd.DataFrame:
    d0 = date_type.fromisoformat(day)
    sessions = openf1(
        "sessions",
        year=year,
        session_name=session_name,
        **{"date_start>": str(d0 - timedelta(days=1)), "date_start<": str(d0 + timedelta(days=2))},
    )
    if not sessions:
        raise HTTPException(404, f"No {session_name} on {day}")
    sk = sessions[0]["session_key"]
    meeting = openf1("meetings", meeting_key=sessions[0]["meeting_key"])

    laps = openf1("laps", session_key=sk)
    stints = openf1("stints", session_key=sk)
    drivers = openf1("drivers", session_key=sk)
    pits = openf1("pit", session_key=sk)
    rc = openf1("race_control", session_key=sk)
    if not laps:
        raise HTTPException(404, "No lap data for this session yet")

    neutral = _neutralised_laps(rc)
    pit_in = {(p["driver_number"], p["lap_number"]) for p in pits}
    by_num = {d["driver_number"]: d for d in drivers}

    rows = []
    for lap in laps:
        num = lap["driver_number"]
        n = lap["lap_number"]
        drv = by_num.get(num, {})
        stint = next(
            (s for s in stints if s["driver_number"] == num and s["lap_start"] <= n <= (s["lap_end"] or 999)),
            None,
        )
        age = None
        if stint:
            age = n - stint["lap_start"] + (stint.get("tyre_age_at_start") or 0)
        rows.append(
            {
                "Driver": drv.get("name_acronym", str(num)),
                "DriverNumber": num,
                "Team": drv.get("team_name") or "",
                "Colour": f"#{(drv.get('team_colour') or '888888').lstrip('#')}",
                "LapNumber": n,
                "Seconds": lap.get("lap_duration"),
                "Stint": stint["stint_number"] if stint else 0,
                "Compound": (stint.get("compound") if stint else None) or "UNKNOWN",
                "TyreLife": age,
                "PitIn": (num, n) in pit_in,
                "PitOut": bool(lap.get("is_pit_out_lap")),
                "Green": n not in neutral and n > 1,
            }
        )
    out = pd.DataFrame(rows, columns=COLUMNS)
    out["Seconds"] = pd.to_numeric(out["Seconds"], errors="coerce")
    out["TyreLife"] = pd.to_numeric(out["TyreLife"], errors="coerce")
    out.attrs["event"] = (meeting[0]["meeting_name"] if meeting else sessions[0]["location"])
    out.attrs["source"] = "openf1"
    return out


_locks: dict[tuple, threading.Lock] = {}
_guard = threading.Lock()


def load_laps(year: int, day: str, session_name: str) -> pd.DataFrame:
    key = (year, day, session_name)
    with _guard:
        lock = _locks.setdefault(key, threading.Lock())
    with lock:
        if fastf1_enabled():
            try:
                return _fastf1_laps(*key)
            except Exception as exc:  # fall through to OpenF1
                log.warning("FastF1 unavailable for %s (%s), using OpenF1", key, exc)
        return _openf1_laps(*key)


def clean_laps(laps: pd.DataFrame) -> pd.DataFrame:
    """Green-flag, non-pit, representative laps only."""
    laps = laps[laps["Seconds"].notna() & laps["Green"] & ~laps["PitIn"] & ~laps["PitOut"]].copy()
    # drop slow outliers (traffic, mistakes): within 107% of each driver's median
    med = laps.groupby("Driver")["Seconds"].transform("median")
    return laps[laps["Seconds"] <= med * 1.07]
