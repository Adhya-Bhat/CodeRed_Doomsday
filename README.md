<p align="center">
  <img src="website/public/assets/codered-2026-logo.png" alt="CODE RED 2026" width="128" />
</p>

<h1 align="center">CodeRed_Doomsday — Indigenous Space Domain Awareness</h1>

<p align="center">
  <strong>Startup Track · Sahasranshu Technologies · Team Doomsday · Air-Gapped</strong><br />
  Offline Low Earth Orbit (LEO) tracking, closed-loop LiDAR tasking, EKF/NIS manoeuvre detection, and dual real-world AI validation.
</p>

<p align="center">
  <a href="https://codered-doomsday.vercel.app"><strong>🚀 Live Website (Vercel)</strong></a> ·
  <a href="https://codered-doomsday.vercel.app/mission-control">Mission Control</a> ·
  <a href="https://codered-doomsday.vercel.app/ai-validation">Dual AI Guide</a> ·
  <a href="https://adhya-bhat.github.io/CodeRed_Doomsday/">Legacy Dashboard (GitHub Pages)</a>
</p>

---

## Interface Showcase

### 1. 3-D Orbital Experience (`website/` · Three.js + Orbital IBL)
Interactive scroll-driven introduction featuring the **ISS** and NASA spacecraft fleet in Draco-compressed 3-D over Earth with procedural orbital image-based lighting.

![Indigenous SDA 3D Orbital Experience](images/01_hero_3d_experience.png)

### 2. Mission Control Globe (`website/src/app/mission-control` · CesiumJS)
Live CesiumJS 3-D globe with HD satellite imagery (offline `NaturalEarthII` fallback), glowing **Sun corona**, Draco-compressed **3-D NASA LRO Moon** (`0.30 MiB`), Indian ground stations, debris GLB meshes, layer toggles, and ranked 24-hour alerts (`IND-*` filter shown).

![CesiumJS Mission Control with Sun and 3D Moon](images/03_mission_control_sun_moon.png)

### 3. 2-Day Scientific Benchmarks (Simulation vs Real-World ESA — Strictly Separate)
Side-by-side plain-English cards comparing **2 held-out simulated days** (`seeds 42–43`, `n = 1,664` passes) against the **real ESA Collision Avoidance Challenge** (`n = 2,167` events, never pooled with simulation).

![2-Day Benchmarks vs Real ESA Check](images/02_benchmarks_2day.png)

### 4. Interactive Bench Confusion Matrix (`F1`, `F2`, `Precision`, `Accuracy`)
Switch cleanly between **`Sim`**, **`ESA 8%`**, **`ESA 178`**, **`ESA Rule`**, and **`MAD-LEO`** inside Mission Control without mixing domains.

![Mission Control Bench Confusion Matrix](images/04_bench_confusion_matrix.png)

### 5. Dual Real-World AI Validation Guide (`website/src/app/ai-validation`)
Three strictly separated domains — **Synthetic Simulator**, **Real MAD-LEO Maneuver Detection**, and **Real ESA Conjunction Risk** — with the 2-day false-alert reduction proof (`444 → 6`, `98.6%` removed) and beginner-to-judge Q&As.

![Indigenous SDA Real-World AI Guide](images/05_dual_ai_validation.png)

![Real ESA Side-by-Side Confusion Matrix](images/06_dual_ai_proof_matrix.png)

### 6. Aphelion Spacecraft Command View (`website/src/app/aphelion`)
Subsystem diagnostics, Ka-band downlink curve, constellation shell tracker, and interactive 3-D spacecraft inspection.

![Aphelion Spacecraft Command View](images/07_aphelion_command_view.png)

### 7. Real-World AI Training Diagnostics (`results/`)
Generated offline from the independent **ESA** (`n = 2,167`) and **MAD-LEO** (`n = 454`) test splits:

| Real ESA — ROC & SHAP | Real MAD-LEO — Confusion Matrix & SHAP |
| :---: | :---: |
| ![ESA ROC Curve](results/esa_results/roc_curve.png) | ![MAD-LEO Confusion Matrix](results/madleo_results/confusion_matrix.png) |
| ![ESA SHAP Summary](results/esa_results/shap_summary.png) | ![MAD-LEO SHAP Bar](results/madleo_results/shap_bar.png) |

---

## Verified Quantitative Results

> **Strict domain separation:** Simulated LEO metrics, real **ESA** conjunction metrics, and real **MAD-LEO** manoeuvre metrics come from different datasets, time horizons, and label definitions. They are **never pooled**.

### A. Synthetic LEO Simulation — 2 Held-Out Days (`outputs/report/benchmark.md`, epoch `2026-12-28`, `seeds 42–43`, `n = 1,664` screened passes)

~`1,273` LEO objects per day (trained on `6` separate scenarios, `seeds 1–6`), J2 + exponential drag (`±15%` unmodelled density swing), `2` radars + `2` optical telescopes + `2` tasked LiDARs, **ID-blind Mahalanobis + Hungarian association** active.

| System | Alerts / day | False alerts / day | False alerts (2d) | Collisions (`<20 m`) | Dangerous (`<200 m`) | Precision | F2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline: catalogue TLE + 5 km rule | `237.0` | `222.0` | `444` | `15/16` | `30/33` | `6.3%` | `0.248` |
| Sensor fusion + `Pc >= 1e-4` | `15.5` | `3.5` | `7` | `16/16` | `24/33` | `77.4%` | `0.736` |
| Fusion + `Pc` + LiDAR tasking | `12.5` | `2.0` | `4` | `16/16` | `21/33` | `84.0%` | `0.669` |
| **Full system (+ AI triage, `thr = 0.19`)** | **`18.5`** | **`3.0`** | **`6`** | **`16/16`** | **`31/33`** | **`83.8%`** | **`0.917`** |

- **False alarms removed:** `(444 − 6) / 444 = 98.6%` (rounded `~99%`) while catching **`16/16`** collisions (baseline missed `1`).
- **Orbit accuracy (demo seed `42`):** fused **`113 m`** vs catalogue `1,308 m` median at `t_now`; **`434 m`** vs `2,451 m` 24 h ahead; **`99.6%`** within `3σ`.
- **Screening efficiency:** KD-tree tested **`435,955` / `2,332,538,268`** pairs (**`0.019%`**).
- **Rule vs AI (`outputs/report/rules.md`, 2 days):** `Pc >= 1e-4` only (`21/33`, `2.00` FA/d) · `miss < 1.0 km` (`30/33`, `15.50` FA/d) · **`Pc >= 1e-4` or AI (`31/33`, `3.00` FA/d)**.

### B. ID-Blind Track Association (`sda/fusion.py` · `tests/test_track_association.py`)
- **Algorithm:** 2-D angular tangent-plane Mahalanobis gating for optical (`χ² = 18.4207`) and 3-D gating for radar/LiDAR (`χ² = 21.1075`) with `scipy.optimize.linear_sum_assignment` on **shuffled** measurements (zero oracle IDs).
- **10-seed evaluation (`583,780` measurements):** **`583,716 / 583,716` (`100.00%`)** correct matches, **`0` identity swaps**, **`64` gated out (`0.0110%`)**, **`0` singular/regularized events**.
- **Unit tests:** `11 / 11` passed.

### C. Unannounced Manoeuvre Detection — NIS (`sda/anomaly.py`, `1,200` object-days)
- `WINDOW = 8`, `THRESHOLD = 4.0`, `162` simulated burns across `seeds 201–203`.
- **`125 / 162`** caught within `12 h` (**`103 / 108` operational burns `≥ 0.5 m/s`**); **`1 / 1,200`** false flags.
- Known physical limit: tiny `0.1 m/s` cross-track burns produce pure sinusoidal oscillation (`~91–98 m`) below radar angular noise (`0/18` caught in `2026-12-28` run).

### D. Real-World ESA Conjunction Risk (`doi:10.5281/zenodo.4463683`, CC BY 4.0, `n = 2,167` events, `150` final `log10(Pc) ≥ −6`)
- **Legacy 42-feature XGBoost (`Person4_ESA/`):** `PR-AUC = 0.688` vs `0.665` rule; equal-alert F2 tie (`0.726` vs `0.739`, 95% CI `[-0.059, +0.034]`).
- **Forensic finding (`outputs/report/esa_hybrid_evaluation.md`):** **`8.70×` prior shift** (`0.80%` train → `6.92%` test) and **`1.76%` late low→high risk escalations** (`35 / 1,989` real vs `0 / 3,326` synthetic).
- **Upgraded 80-feature pipeline (`models/esa_model.py`, `results/esa_results/`):**

| Model | Alerts | TP | FP | TN | FN | Prec | Recall | F2 | ROC-AUC | PR-AUC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Rule: latest risk `>= 1e-6` | `178` | `115` | `63` | `1,954` | `35` | `0.646` | `0.767` | **`0.739`** | `0.944` | `0.665` |
| `RandomForest` (CV leader) | `152` | `102` | `50` | `1,967` | `48` | `0.671` | `0.680` | `0.678` | **`0.961`** | **`0.684`** |
| `XGBoost` (80-feat) | `94` | `70` | `24` | `1,993` | `80` | **`0.745`** | `0.467` | `0.504` | `0.957` | `0.663` |

*(Target is final CDM `log10(Pc) ≥ −6`, **not** a confirmed physical collision.)*

### E. Real-World MAD-LEO Manoeuvre Detection (`doi:10.6084/m9.figshare.33446503.v1`, CC BY 4.0)
- `2,273` windows (`1,134` real manoeuvres, `1,139` controls), chronological 80/20 split (`454` untouched test windows), connected-component overlap purge (`overlap = 0`), **metadata/tier columns strictly excluded** (pure orbital-physics features only).

| Model / Split | n | TP | FP | TN | FN | Acc | Prec | Recall | F1 | ROC-AUC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Physics baseline tuned (`\|Δa resid\| ≥ 2.4 m`) | `454` | `224` | `135` | `92` | `3` | `0.696` | `0.624` | `0.987` | `0.765` | `0.907` |
| **`XGBoost` (orbital physics, chron. test)** | **`454`** | **`220`** | **`11`** | **`216`** | **`7`** | **`0.960`** | **`0.952`** | **`0.969`** | **`0.961`** | **`0.991`** |
| `XGBoost` (11-fold LOSO, unseen sats) | `2,273` | `992` | `74` | `1,065` | `142` | `0.905` | `0.931` | `0.875` | `0.902` | `0.959` |
| `XGBoost` (coverage-matched controls) | `340` | `220` | `8` | `105` | `7` | `0.956` | `0.965` | `0.969` | `0.967` | `0.990` |

---

## Running Locally

### 1. Python Backend, Simulation & Legacy Offline Dashboard (`:8000`)

```bash
git clone https://github.com/Adhya-Bhat/CodeRed_Doomsday.git
cd CodeRed_Doomsday
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python server.py                # opens FastAPI dashboard at http://localhost:8000
```

Reproduce benchmarks in order:

```bash
python -m sda.anomaly           # NIS manoeuvre detection (1,200 object-days)
python run_pipeline.py          # 6 train + 2 held-out test days (seeds 42–43)
python compare_rules.py         # rule-vs-AI comparison table
```

Optional modes:

```bash
python run_pipeline.py --quick                  # fast preview (1 test day)
python run_pipeline.py --data-mode hybrid       # synthetic + Person4_ESA diagnostics
python run_pipeline.py --tle yourfile.tle       # seed background from CelesTrak TLEs
docker compose up --build                       # air-gapped containerized deployment
```

### 2. Next.js / Three.js / CesiumJS Web Experience (`website/`, `:3000`)

```bash
cd website
npm install
npm run dev                     # http://localhost:3000
```

Routes: `/` (3-D story & benchmarks) · `/mission-control` (CesiumJS globe, Sun/Moon, `Alerts / TLE / Burns / Bench / Info`) · `/ai-validation` (Dual real-world AI guide) · `/aphelion` (spacecraft command view).

**Vercel deployment:** Import `Adhya-Bhat/CodeRed_Doomsday`, set **Root Directory = `website`**, Framework Preset = Next.js. No environment variables are required (`SIMULATION_API_URL` and `NEXT_PUBLIC_CESIUM_ION_ACCESS_TOKEN` are optional — `/api/anomaly` gracefully falls back to bundled static JSON on Vercel).

---

## Folder Structure

```text
website/        Next.js 15 + React 19 + Three.js + CesiumJS web experience
  public/models/  19 satellites (incl. Draco ISS 2.89 MB), 5 debris, NASA LRO Moon (0.30 MB)
  public/data/    Bundled 2-day synthetic, ESA summary, and dual AI JSON snapshots
sda/            Core orbital simulation, EKF, ID-blind association, screening, NIS, ESA adapter
models/         Dual real-world AI pipelines (esa_model.py, madleo_model.py, orbital_intelligence.py)
results/        Saved ESA & MAD-LEO metrics, ROC/PR/SHAP plots, and model artifacts
reports/        Exported validation PDFs (ESA, MAD-LEO, combined)
Person4_ESA/    Preserved original ESA evaluation bundle (untouched, SHA-256 verified)
outputs/        2-day synthetic demo data, cached runs, and evaluation reports
web/            Legacy standalone HTML/JS + offline CesiumJS dashboard (GitHub Pages)
images/         Current verified README screenshots
scripts/        ESA hybrid diagnostics & report generation scripts
tests/          Unit tests (11/11 ID-blind association, ESA adapter, dual AI tests)
run_pipeline.py End-to-end simulation -> train -> test -> export
server.py       Local FastAPI server with CORS & live /api/anomaly burn simulation
```

---

## Known Limitations & Honest Gaps

- Standalone `sda/anomaly.py` `_track()` loop still uses oracle object IDs (whereas `sda/fusion.py` runs ID-blind Mahalanobis + Hungarian association).
- Simulated sensor noise is Gaussian with zero clutter; real radars/optical networks experience weather dropouts and non-Gaussian outliers.
- No automatic post-flag EKF restart / IMM filter after manoeuvre detection yet.
- Celestial Sun & Moon in CesiumJS are placed at scaled visual distances (explicitly labeled on both entities).
- Raw Kelvins ESA CDMs are not bundled inside `Person4_ESA/` (trained separately in `models/esa_model.py`).

## Team

**Team Doomsday** (`Sahasranshu Technologies` · CODERED'26 Startup Track): Adhya Bhat M, Thejas S, Amruth S, Hemanth B Kumar
