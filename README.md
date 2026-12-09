# Pitwall

An F1 car performance lab. Most fan sites show who won. Pitwall shows **why**: what each car is good at, where the lap time comes from, how teams develop over a season, and how tyres fall away in a race.

## What's in it

| Page                 | What it does                                                                                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**        | Next and last race, championship leaders, points charts.                                                                                                                                                                    |
| **Calendar**         | Every meeting and session for 2023 onward. Cancelled 2026 rounds are flagged.                                                                                                                                               |
| **Standings**        | Driver and constructor tables.                                                                                                                                                                                              |
| **Session**          | Results, lap times, strategy (stints and pit stops), race control and weather for any session.                                                                                                                              |
| **Telemetry duel**   | Two or three laps overlaid by distance: speed, throttle, brake, gear, RPM and the running delta. Also a track dominance map, mini-sectors and a corner-by-corner table (entry/min/exit speed, brake point, time in corner). |
| **Car DNA**          | Each team's fastest lap broken into traits: top speed, fast/medium/slow corners, traction and braking. Shown as a radar, a drag vs downforce map, ranked bars and the raw numbers.                                          |
| **Development race** | Gap to pole (%) per constructor, round by round, with a season trend.                                                                                                                                                       |
| **Tyre lab**         | Fuel-corrected degradation per compound and stint, and race-pace distributions per driver. Computed by the Python engine.                                                                                                   |
| **Race replay**      | Every car on track from real position data, in 3D (or 2D) with four cameras: overview, chase, onboard T-cam and trackside TV. Includes a live order, gaps, tyres, race control, SC/VSC shading and 1–32× speed.             |
| **3D garage**        | Each team's own 2026 car model in its real livery, next to that car's performance profile.                                                                                                                                  |

## 3D car models

Every 2026 car comes from Dave Love's series on Sketchfab ([@Tyler_Dave](https://sketchfab.com/Tyler_Dave)), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The credit is shown in the garage and must stay visible wherever a model appears. The list, with each model's Sketchfab ID, is in `apps/web/src/lib/car-models.json`.

| Team         | Model | Team                 | Model              |
| ------------ | ----- | -------------------- | ------------------ |
| Red Bull     | RB22  | Audi                 | R26                |
| Ferrari      | SF-26 | Cadillac             | MAC-26             |
| Mercedes     | W17   | Williams             | FW48               |
| McLaren      | MCL40 | Haas                 | none (see below)   |
| Aston Martin | AMR26 | Alpine, Racing Bulls | none published yet |

The series' "Haas VF-26" upload turned out to be the Williams FW48 file again (same mesh, Williams livery), so it isn't used.

Teams without a model of their own, or whose model isn't built yet, get the RB22 chassis in their colours, labelled "stand-in" in the UI.

Sketchfab only lets signed-in users download, so building the cars needs your API token (sketchfab.com → Settings → Password & API):

```bash
SKETCHFAB_API_TOKEN=... pnpm -F web model:fetch        # every car not built yet
pnpm -F web model:optimize ~/Downloads/<model>.zip <id> # or one you downloaded by hand
```

Each car is turned into `public/models/<id>.glb` (garage, full detail) and `<id>-lod.glb` (replay, ~50k triangles), rotated nose-first and checked for real-world size.

## Architecture

```
apps/web            Next.js 16 · shadcn/ui (Base UI) · Recharts · motion · react-three-fiber · Hugeicons
apps/server         Hono on Bun, serves tRPC
apps/native         Expo + Uniwind (scaffold, not built out yet)
packages/api        tRPC routers and all data work: fetching, caching, telemetry maths
packages/db         Drizzle + Neon Postgres (API response cache)
packages/ui         shared shadcn components and the theme
services/telemetry  Python FastAPI engine (pandas/numpy, FastF1) for statistical models
```

### Data sources

- **[OpenF1](https://openf1.org):** car data (~3.7 Hz speed, throttle, brake, gear, RPM, DRS), positions, laps, stints, pits, weather and race control. Covers 2023 onward.
- **[Jolpica](https://github.com/jolpica/jolpica-f1):** the Ergast successor, used for standings, qualifying and results.
- **MultiViewer circuit API:** track outlines, corner numbers and pit loss.
- **[FastF1](https://docs.fastf1.dev):** an optional source for the Python engine. Recent FastF1 releases need an F1 account to load timing data. Without one, the engine uses OpenF1 laps instead.

### Caching

Responses are cached in two layers: an in-memory LRU, plus the `api_cache` table in Postgres. Finished sessions are cached for a year and live data for 20 seconds. If the database is unreachable, the API carries on with the memory cache only. OpenF1 calls go through a per-host rate limiter.

## Running it

Requirements: Node 22+, pnpm, Bun and Python 3.11+.

```bash
pnpm install
```

### Database (optional but recommended)

Put a Neon (or any Postgres) connection string in `apps/server/.env`:

```
DATABASE_URL=postgresql://...
```

Then create the tables:

```bash
pnpm db:push
```

Without a database the app still works, but every server restart refetches the data.

### Develop

Start everything at once (API on :3000, web on :3001, engine on :8000):

```bash
pnpm dev:all
```

Or start each part separately:

```bash
pnpm dev:server
pnpm dev:web
pnpm dev:engine   # creates services/telemetry/.venv on first run
```

The engine is optional. Without it, the Tyre lab shows an "engine offline" state and every other page works. To use FastF1 instead of OpenF1 in the engine, export `F1_USERNAME` and `F1_PASSWORD` before starting it.

### Docker

```bash
docker compose up --build
```

This runs `web`, `server` and `engine`. Pass `F1_USERNAME`/`F1_PASSWORD` through the environment if you have an F1 account.

## 3D car models

The garage and the 3D replay use a real car model: a 2026 Red Bull RB22. Red Bull shows in its own livery. Every other team shows on the same chassis in its team colour, with the Red Bull decals hidden. If the model can't load, the procedural car is shown instead.

Models are prepared from any downloaded `.glb` with:

```bash
pnpm -F web model:optimize <source.glb> rb22
```

This writes two files to `apps/web/public/models/`:

| File           | Used by | Contents                                                      |
| -------------- | ------- | ------------------------------------------------------------- |
| `rb22.glb`     | garage  | full detail, 2048 px WebP textures                            |
| `rb22-lod.glb` | replay  | ~15% of the triangles, cockpit parts dropped, 512 px textures |

Both files use Meshopt compression, and the model is turned so its nose points along +X and its wheels sit on the ground. To add another model, give it orientation and transparency settings in `MODELS` in `apps/web/scripts/optimize-model.mjs`.

> The RB22 model carries Red Bull and sponsor trademarks, and it came without a licence file. Check its source's licence before publishing Pitwall publicly.

## Checks

```bash
pnpm check        # Biome lint + format
pnpm check-types
pnpm build
```

## Notes

- 2026 cars have no DRS, so the "DRS gain" metric is empty for that season.
- Telemetry traces are aligned by distance and stretched to the official lap time, so the delta always ends on the real gap.
- Car DNA scores are relative to each session (100 = best car on that trait, 35 = worst). They are not absolute ratings.
