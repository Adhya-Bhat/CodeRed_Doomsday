# CodeRed Doomsday — Web Experience

Independent, Vercel-ready Next.js (App Router, TypeScript, Tailwind v4) frontend pairing a **cinematic 3-D scroll storytelling site (`/`)** with a **real CesiumJS mission-control dashboard (`/mission-control`)**.

The original simulation repository (`../CodeRed_Doomsday`, `main` @ `3552530`) remains **completely untouched** as the scientific source of truth.

## Run Locally
```bash
npm install
npm run dev      # http://localhost:3000
npm run typecheck
npm run build
```

## Key Features
- **`/` (Experience):** Three.js Earth with GLSL Fresnel atmosphere, Lenis + GSAP ScrollTrigger camera choreography, 5 real NASA GLB satellites (18-model registry), 540 procedural debris + separately classified natural micrometeoroids, collision covariance visualization, Indian ground-station beams + closed-loop LiDAR retasking story, live Recharts scientific benchmarks, and explicit data provenance.
- **`/mission-control` (Command Dashboard):** Real CesiumJS `1.148.1` globe driven by `public/data/scene.czml` (`1,273` LEO objects), layer toggles, live search & filter chips, `Baseline (TLE)` list, `Anomalies` tab (162-burn matrix + optional live API hook), `Benchmarks` (simulated + separate `Real-data check · ESA 2015–2019`), `Scenario` sheet, ground-truth toggle, and interactive **Conjunction Detail Drawer** (2-D SVG covariance ellipse, animated LiDAR `before → after` replay, SHAP attribution bars).

## Documentation
- [docs/EXISTING_PROJECT_AUDIT.md](docs/EXISTING_PROJECT_AUDIT.md)
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/SCIENTIFIC_DATA_PROVENANCE.md](docs/SCIENTIFIC_DATA_PROVENANCE.md)
- [docs/ASSET_INVENTORY.md](docs/ASSET_INVENTORY.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
