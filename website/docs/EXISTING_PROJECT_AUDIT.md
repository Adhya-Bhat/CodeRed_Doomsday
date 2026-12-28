# Existing Project Audit — CodeRed_Doomsday

**Source repository:** `C:\Users\abhid\Downloads\CodeRed_Doomsday-main\CodeRed_Doomsday`  
**Remote:** `https://github.com/Adhya-Bhat/CodeRed_Doomsday.git`  
**Active branch at audit:** `main` (`3552530`, synced with `origin/main`)  
**Sibling branch:** `final-branch` (`6e8cd7f`, identical tree)  
**Feature branches (merged):** `feat/track-association` (`8e45fff`), `feat/esa-hybrid-data-integration` (`b235f57`)  
**Status:** Original repository left **100% intact and untouched** (`?? CODERED26_Round2_Team_Doomsday_Updated.pptx` untracked prior to this build).

## 1. Existing Modules (`sda/`)
| Module | Responsibility |
|---|---|
| `sda/config.py` | Scenario constants (`epoch=2026-12-28T00:00:00`, `dt=30 s`, `track_hours=12`, `window_hours=24`, `hbr_km=0.02`, `pc_alert=1e-4`, `baseline_alert_km=5.0`) |
| `sda/dynamics.py` | Two-body + J2 + exponential atmospheric drag (`±15%` sinusoidal swing), RIC basis |
| `sda/catalog.py` | Synthetic LEO catalogue (~1,273 objects: payloads, debris, rocket bodies, 10 `IND-*` assets) + optional `--tle` loader (`sgp4`) |
| `sda/sensors.py` | 2 radars (`RADAR-EAST`, `RADAR-NORTH`), 2 optical (`OPTICAL-HANLE`, `OPTICAL-ABU`), 2 tasked LiDARs (`LIDAR-SOUTH`, `LIDAR-NORTH`) |
| `sda/fusion.py` | Batched EKF + drag correction + **ID-blind Mahalanobis gating & Hungarian assignment** (`scipy.optimize.linear_sum_assignment`) |
| `sda/screening.py` | KD-tree close-approach screening (`0.019%` of brute-force pairs checked) |
| `sda/pc.py` | 2-D Foster probability of collision |
| `sda/simulate.py` | End-to-end 12 h track + 24 h forecast + closed-loop LiDAR tasking |
| `sda/triage.py` | XGBoost ranking + SHAP feature attribution |
| `sda/anomaly.py` | Standalone EKF NIS manoeuvre detector (`WINDOW=8`, `THRESHOLD=4.0`, `SETTLE_H=3.0`) |
| `sda/esa_adapter.py` | Forensic schema/provenance adapter for `Person4_ESA/` (no raw CDMs on disk) |
| `sda/export.py` | Exports `meta.json`, `events.json`, `baseline.json`, `benchmark.json`, `scene.czml` |

## 2. FastAPI Endpoints (`server.py`)
- `GET /api/health` — `{ ok, data_ready, pipeline_running }`
- `POST /api/rerun?quick=true&seed_offset=0` — background pipeline runner
- `GET /api/rerun/log` — `{ running, log }`
- `POST /api/anomaly?dv=0.5&direction=along` — live 60-obj NIS burn demo (~3 s)
- `GET /api/anomaly/table` — returns `outputs/report/anomaly.json`
- Static mounts: `/data` → `outputs/demo/`, `/` → `web/`

## 3. Existing Frontend Capabilities to Retain
- Real CesiumJS 3-D globe driven by `scene.czml` (`1,273` objects, clock/timeline, Indian ground stations, orbit trail highlight, `flyTo` close approach).
- Ranked alerts (`ALERT`, `WATCH`, `CLEARED`), filter chips (`Alerts + watch`, `Alerts`, `LiDAR-tasked`, `Indian assets`, `All screened`).
- Baseline (`TLE + 5 km`) comparison list + `Reveal simulation ground truth` toggle.
- Conjunction detail drawer: 2-D encounter plane SVG (`1σ`/`3σ` covariance ellipses, `20 m` HBR), closed-loop LiDAR `Replay tasking` animation, SHAP bar chart.
- Anomalies tab: live burn injection & 162-burn table.
- Benchmark tab: simulated 4-day results + separate `Real-data check · ESA 2015–2019` card.
- Scenario tab: seed, epoch, catalogue counts, sensor observation counts, decision cutoffs.

## 4. Local 3-D Satellite Asset Audit
- Source: `C:\Users\abhid\Downloads\3d models` — **32 files** (`30` `.glb`, `2` `.usdz`), `112.94 MB` total.
- Browser delivery: curated subset of **18 NASA `.glb` models** (`~14.3 MB` total) copied into `public/models/satellites/` so Vercel stays fast; originals (`ISS_stationary.glb` 42.4 MB, `moon_small.glb` 13.2 MB, `.usdz`) remain untouched in source folder.
