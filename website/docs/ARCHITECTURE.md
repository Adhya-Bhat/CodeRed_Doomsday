# Architecture — CodeRed_Doomsday_WebExperience

## Separation from Simulation Source
- Original repo `CodeRed_Doomsday` stays **read-only** (Python physics, EKF, XGBoost, FastAPI).
- `CodeRed_Doomsday_WebExperience/` is an **independent Next.js (App Router, TypeScript) + Tailwind v4** application ready for zero-config Vercel Hobby deployment.

## Routes
| Route | Engine | Purpose |
|---|---|---|
| `/` | Three.js / React Three Fiber + GSAP ScrollTrigger + Lenis | Cinematic 3-D scroll storytelling, real NASA GLB satellites, procedural debris vs natural micrometeoroids, collision encounter, Indian sensor & LiDAR retask sequence, live benchmark charts, methodology, achievements, CTA |
| `/mission-control` | Genuine **CesiumJS** globe + CZML (`scene.czml`) | Operational command centre: layer toggles, live object selection, orbit highlights, Indian ground stations, encounter drawer (2-D SVG covariance ellipse, LiDAR before/after replay, SHAP bars), Baseline/Anomalies/Benchmarks/Scenario views |

## Data-Source Modes (Always Explicitly Badged)
1. **Verified Simulation Snapshot** (default on Vercel — static JSON + `scene.czml` copied from `CodeRed_Doomsday/outputs/demo/` @ `main` `3552530`, epoch `2026-12-28T00:00:00Z`).
2. **Live Simulation API** (optional when `NEXT_PUBLIC_SIMULATION_API_URL` points to a reachable `server.py` — enables live `POST /api/anomaly` burn injection!).
3. **Historical / External Real-Data Check** (`esa_summary.json` — `Person4_ESA`, `doi:10.5281/zenodo.4463683`, strictly separate domain, never pooled with synthetic metrics).
4. **Illustrative 3-D Visualization** (clearly badged on `/` where satellite/debris scale is exaggerated for readability).

## CesiumJS Loading & Fallback Strategy
1. Uses `NEXT_PUBLIC_CESIUM_ION_ACCESS_TOKEN` when present → unlocks Cesium World Terrain + ion high-res imagery.
2. When no ion token is set → automatically uses **CesiumJS `1.148.1` + built-in `NaturalEarthII` imagery** (no empty black screen, zero token failure crash!).
3. WebGL unavailable → renders clear recovery instructions while keeping all alert tables, SHAP drawers, and benchmark charts 100% functional.

## Optional Supabase Layer
- Read-only demonstration works **with zero auth and zero Supabase keys**.
- Optional schema migration (`supabase/migrations/001_operator_workspace.sql`) provides `saved_alerts`, `operator_preferences`, and `activity_logs` with strict Row Level Security (RLS) when `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured. Never uses service-role key in client bundle.
