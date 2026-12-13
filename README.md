# Indigenous Space Domain Awareness: working prototype

**Team Doomsday · CODERED'26 · Startup Track (Sahasranshu Technologies)**

An offline, made-in-India system that watches Low Earth Orbit, fuses radar, optical and LiDAR
sensors, predicts collisions with a calibrated probability, re-observes uncertain objects with LiDAR
automatically, and explains every alert. It does all this with far fewer false alarms than
catalogue (TLE) screening.

> **Every number below comes from simulation with known ground truth.** Say this when you present.

## Results (4 held-out simulated days, ~1,270 LEO objects each)

| System | Alerts / day | False alerts / day | Collisions caught | Dangerous passes (<200 m) caught |
|---|---:|---:|---:|---:|
| Baseline: catalogue TLE + 5 km rule | 242.2 | 226.5 | 31 / 32 | 63 / 66 |
| Sensor fusion + Pc | 16.8 | 2.5 | 32 / 32 | 57 / 66 |
| Fusion + Pc + LiDAR tasking | 12.8 | **0.5** | 32 / 32 | 49 / 66 |
| **Full system (+ AI triage)** | 21.2 | **4.8** | **32 / 32** | **66 / 66** |

* **98% fewer false alerts** (226.5 → 4.8 per day). The full system caught every collision; the baseline missed one.
* The fused orbit is **~12x more accurate** than the catalogue: median 109 m vs 1,308 m now, 440 m vs 2,451 m 24 h ahead.
* The filter is **honest**: 99.6% of objects lie inside their own 3σ uncertainty bound.
* KD-tree screening checked **0.019%** of the pairs brute force would (436 thousand instead of 2.3 billion).
* There is a trade-off, and it is worth saying out loud: LiDAR + Pc alone gives the fewest false alerts
  (0.5/day) but stays quiet on some dangerous near-misses. AI triage brings back every dangerous pass for about four extra alerts a day.

The full table and charts are in `outputs/report/` (`benchmark.md`, `benchmark.png`, `shap_importance.png`).

### What counts as what
* **Collision**: true miss distance under 20 m (the combined hard-body radius). These must be alerted.
* **Dangerous pass**: true miss under 200 m. An alert here is fair, so it never counts as false.
* **False alert**: an alert on a pass that truly missed by 200 m or more.

---

## Quick start

Needs Python 3.10+ (Windows, macOS or Linux). No GPU and no internet at runtime.

```bash
cd sda_prototype
python -m venv .venv
# Windows:  .venv\Scripts\activate        macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt

python server.py                 # dashboard with the bundled results -> http://localhost:8000
```

The results above ship inside `outputs/`, so the dashboard works straight away. To regenerate them:

```bash
python run_pipeline.py --quick   # ~3 min: 500 objects, 3 training + 1 test scenario
python run_pipeline.py           # ~12 min: the full benchmark above
```

Re-runs use `outputs/cache/`, so they are fast. Add `--no-cache` to force a fresh simulation.

### Docker (air-gapped deployment)
```bash
docker compose up --build        # -> http://localhost:8000
# fully offline batch run, no network at all:
docker run --rm --network none -v ./outputs:/app/outputs indigenous-sda python run_pipeline.py
```

CesiumJS is bundled in `web/vendor/cesium`, so the 3-D globe needs no internet. If that folder is ever
missing, the page falls back to the public CDN, or you can run `python scripts/setup_offline_cesium.py`.

---

## 2-minute demo script (matches the slides)

1. **Open the dashboard.** The top bar shows ~1,270 tracked objects, **240 baseline alerts vs 23 ours** for the next 24 h.
2. **Baseline (TLE) tab** → tick *Reveal simulation ground truth*. Most baseline alerts turn grey **SAFE**:
   that is alert fatigue.
3. **Our system tab** → click the top alert (an `IND-EO` satellite). The globe flies to the encounter. Point out:
   * the encounter-plane plot: the red circle is the 20 m collision zone and the blue ellipse is our uncertainty;
   * the Pc, the miss distance and the decision.
4. **Closed-loop tasking.** Click **Replay tasking: before → after**. The uncertainty ellipse shrinks from hundreds
   of metres to tens of metres after the LiDAR passes and Pc updates. This is the system ordering its own re-check.
5. **SHAP panel.** "This is *why* the AI raised it: tiny miss distance, high Pc, fresh data." This builds operator trust.
6. **Benchmark tab.** End on **98% fewer false alerts, every collision caught**, all from simulation.

---

## How it works (pipeline ↔ slide)

```
 catalogue (synthetic or real TLE)         Indian ground sensors
          │                         radar ×2 · optical ×2 · LiDAR ×2
          ▼                                     │
   truth orbits (J2 + drag + density swings)    │  noisy measurements
          │                                     ▼
          ├──────────────► batched EKF fusion (7 states: pos, vel, drag-correction)
          │                                     │  t_now: fused state + covariance
          ▼                                     ▼
  baseline: TLE propagated          24 h prediction → KD-tree screening (10 km)
  + 5 km rule                                   │
                                                ▼
                              per-event covariance → Foster Pc (20 m HBR)
                                                │
                           uncertain? ──yes──► schedule LiDAR pass before TCA,
                                                │   fuse laser returns, recompute Pc
                                                ▼
                              XGBoost triage + SHAP explanation → ALERT / WATCH / CLEAR
                                                ▼
                              FastAPI + CesiumJS command dashboard (offline)
```

| Slide claim | Where it lives |
|---|---|
| Sensor ingestion: LiDAR, radar, optical, TLE baseline | `sda/sensors.py`, `sda/catalog.py` |
| Kalman filtering, unified picture | `sda/fusion.py` (batched EKF with RK4 variational equations, estimates drag) |
| Track association | simplified: simulated measurements carry object IDs (see limitations) |
| KD-tree pre-filtering | `sda/screening.py` |
| Collision risk with uncertainty bounds | `sda/pc.py` (Foster 2-D Pc, Mahalanobis distance, σ ellipse) |
| Closed-loop LiDAR tasking | `sda/simulate.py` → `plan_tasking` |
| Explainable triage (SHAP) | `sda/triage.py` |
| False-alert benchmark | `sda/metrics.py`, `outputs/report/` |
| 3-D command platform | `web/` (CesiumJS), `server.py` (FastAPI) |
| Air-gapped Docker | `Dockerfile`, `docker-compose.yml`, bundled CesiumJS |

### The scenario
* **Catalogue:** 1,200 synthetic objects shaped like real LEO: a crowded ~550 km mega-constellation shell, the
  750–850 km debris belt, sun-synchronous and 53°/74°/86° families, and 40% payloads / 50% debris / 10% rocket bodies.
  It also includes 10 protected Indian assets (`IND-EO-xx`, `IND-COM-xx`).
* **Planted encounters** (the ground truth we score against), 73 per scenario: 8 true collisions (0–15 m),
  8 dangerous near-misses (25–150 m), 12 close-but-safe passes (0.3–1 km) and 45 classic TLE false alarms (1–8 km).
  Each one is built by integrating the debris *backwards* from the encounter, with a shooting correction so it hits within millimetres.
* **Truth physics:** two-body + J2 + exponential-atmosphere drag, with an unmodelled ±15% daily density swing that
  neither the filter nor the baseline knows about.
* **Catalogue errors** behave like real TLE errors: ~1 km in-track, energy-consistent velocity errors,
  ~1.5 km/day drift, and a 30% wrong drag coefficient.
* **Timeline:** 12 h of tracking (sensors observe, the filter fuses), then predict and screen the next 24 h.

### Using real TLE data
Download a TLE file on a machine with internet (for example the CelesTrak "active" or "last 30 days' launches" groups), save it as
`data/catalog.tle`, and run:
```bash
python run_pipeline.py --tle data/catalog.tle
```
Real orbits become the background population (Indian satellites such as CARTOSAT, RISAT and EOS are auto-flagged as
protected). The encounters are still planted so the benchmark has ground truth.

---

## Honest limitations (good answers for judges)
* **Simulation only.** Real sensor data is restricted. The value of simulation is that we *know* the truth, so
  false alerts and missed collisions can be counted exactly.
* **Track association is assumed solved**: simulated measurements are already tagged with object IDs.
  A real system needs a gating + assignment step (e.g. Mahalanobis gating + Hungarian assignment) before the filter.
* **Physics-informed ML:** here physics does the heavy lifting (EKF + Pc) and the ML triages on physics features.
  A PINN that learns residual SGP4/drag errors is the natural next step and is not in this prototype.
* **Simplified sensors:** fixed noise levels, no weather, and optical/LiDAR modelled as position measurements
  (optical has unknown range). Ground sites are generic locations in India, not real facilities.
* **Pc model:** Foster 2-D Pc with a 20 m hard-body radius, covariances assumed uncorrelated between objects.
* **Storage:** results are JSON/pickle files. TimescaleDB from the tech-stack slide is not used yet.

## Project layout
```
sda_prototype/
├── run_pipeline.py          simulate → train → benchmark → export
├── server.py                offline FastAPI server for the dashboard
├── sda/
│   ├── config.py            every tunable number
│   ├── dynamics.py          orbit propagation, J2, drag, frames, variational STM
│   ├── catalog.py           synthetic catalogue, TLE loader, planted encounters
│   ├── sensors.py           radar / optical / LiDAR sites and noise models
│   ├── fusion.py            batched EKF + catalogue error model
│   ├── screening.py         KD-tree screening + TCA refinement
│   ├── pc.py                probability of collision
│   ├── simulate.py          one full scenario + closed-loop LiDAR tasking
│   ├── triage.py            XGBoost + SHAP
│   ├── metrics.py           benchmark scoring
│   └── export.py            CZML + JSON for the dashboard
├── web/                     dashboard (HTML/JS/CSS + bundled CesiumJS)
├── outputs/                 report/, model/, demo/ (shipped), cache/ (created on run)
├── scripts/setup_offline_cesium.py
├── Dockerfile, docker-compose.yml, requirements.txt
```

## Actual tech stack (update slide 4 to match)
Python · NumPy/SciPy (orbits, batched EKF, KD-tree) · sgp4 (TLE loading) · XGBoost + SHAP (triage) ·
scikit-learn · FastAPI + Uvicorn · CesiumJS (bundled offline) · Docker.
(The prototype does not use FilterPy, Poliastro, Skyfield, PyTorch or TimescaleDB.)
