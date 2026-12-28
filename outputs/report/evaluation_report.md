# CodeRed_Doomsday — Person 1 Evaluation Report

**Repository:** `https://github.com/Adhya-Bhat/CodeRed_Doomsday`  
**Active branch:** `final-branch` (merge commit `f02d995`; `main` untouched at `265ee68`)  
**Evidence standard:** All metrics below are labelled as **[Verified]** (fresh command/file output on this PC), **[Baseline]** (attached reference outputs in `C:\Users\abhid\Downloads\Person1_simulation\Person1_simulation\outputs\report\` and commit `265ee68`), or **[Assumption / Limit]**.

---

## 1. Executive Overview and Scope

This report evaluates the **Person 1 (simulation, anomaly detection, AI benchmarking, and optional track association)** workstream for the offline, on-premises Low Earth Orbit (LEO) **Indigenous Space Domain Awareness** prototype.

Work completed strictly inside `final-branch` (and child branch `feat/track-association`, merged back after passing all pre-defined criteria):
1. Integrated `Person1_simulation` (`compare_rules.py`, `server.py`, `sda/anomaly.py`, `web/anomaly.js`, `web/index.html`) with zero conflicts (`77a4d1d`).
2. Verified the FastAPI backend and **Anomalies** tab UI with headless Chrome against the bundled offline Cesium globe (`window.__cesiumSource = "offline bundle"`), zero uncaught JS errors, and zero layout overflow.
3. Reproduced all three benchmarks in exact order (`python -m sda.anomaly`, `python run_pipeline.py`, `python compare_rules.py`) — checkpointed at `950c873` and frozen in `outputs/baseline_oracle_ids/`.
4. Produced the demo script and backup recording guide (`outputs/report/demo_script.md`).
5. Implemented and tested **ID-blind Mahalanobis + Hungarian track association** in `sda/fusion.py` on `feat/track-association` (`8e45fff`), passed **every** pre-defined merge gate criterion across all 10 scenarios (`583,780` shuffled measurements), and merged via `--no-ff` into `final-branch` (`f02d995`).

**Headline outcomes [Verified]:**
- **Anomaly detection:** Exact bit-for-bit reproduction of reference baseline (`127/162` burns detected within 12 h across 9 cells, `0` false flags in `1,200` object-days on seeds `[201, 202, 203]`).
- **Orbit tracking accuracy (demo seed `42`):** EKF cuts median position error at `t_now` from `1,308.3 m` (catalogue) to **`109.5 m`** (~**12.0×** better) and 24 h ahead from `2,451.1 m` to **`439.8–445.5 m`** (~**5.5–5.6×** better; `439.8 m` oracle IDs, `445.5 m` ID-blind).
- **Conjunction alerting (4 held-out days, seeds `42–45`):** Full system (`Pc >= 1e-4 or AI`) catches **`66/66` dangerous passes** and **`32/32` collisions** with **`5.00` false alerts/day** after Phase 5 ID-blind association (Phase 3 oracle-ID reproduction: `5.25` FA/day; committed XGBoost 3.4.1 reference baseline: `4.75` FA/day; vs `226.50` FA/day for `TLE + 5 km` and `13.00` FA/day for `miss < 0.8 km`).
- **ID-blind track association:** **`583,716 / 583,716` (`100.00%`)** correct matches, **`0` identity swaps**, **`64` gated out (`0.0110%`)**, **`0` singular/regularized events** across 10 full scenarios (`1,273` objects each).

---

## 2. Tracking Accuracy

All positions compare **EKF estimated state** against **simulated orbital truth** (two-body + J2 + exponential drag with unmodelled `±15%` sinusoidal density swing; `dt = 30 s`, `12 h` tracking + `24 h` forecast window; Indian ground network of 2 radars + 2 optical telescopes during tracking, 2 tasked LiDARs during forecast).

### Table 2.1 — Position Error at `t_now` and `24 h` Ahead (Held-Out Seeds `42–45`, Oracle-ID Baseline) [Verified]

| Seed | Observed / Total | Fused `t_now` median | Catalogue `t_now` median | Fused `24 h` median | Catalogue `24 h` median | Within `3σ` (`t_now`) |
|---:|---:|---:|---:|---:|---:|---:|
| `42` (demo) | `1269/1273` | `109.5 m` | `1,308.3 m` | `439.8 m` | `2,451.1 m` | `99.61%` |
| `43` | `1269/1273` | `115.6 m` | `1,256.6 m` | `485.0 m` | `2,311.2 m` | `99.76%` |
| `44` | `1268/1273` | `100.1 m` | `1,282.4 m` | `412.8 m` | `2,383.7 m` | `99.61%` |
| `45` | `1265/1273` | `111.7 m` | `1,259.5 m` | `482.2 m` | `2,296.9 m` | `99.84%` |
| **Mean (42–45)** | **`1267.8/1273`** | **`109.2 m`** | **`1,276.7 m`** | **`455.0 m`** | **`2,360.7 m`** | **`99.71%`** |

*(With Phase 5 ID-blind association [Verified]: demo seed `42` achieved **`109.5 m`** at `t_now` (`0.1094605327 km`, identical to oracle IDs to 16 digits), **`445.5 m`** at `24 h` (`+5.7 m` / `+1.3%`), and `99.61%` within `3σ`; 4-seed means were **`109.4 m`** at `t_now`, **`456.5 m`** at `24 h`, and **`99.71%`** within `3σ`.)*

### Table 2.2 — Miss-Distance Accuracy on Dangerous Passes (`< 200 m`, Seeds `42–45`, Oracle-ID Baseline) [Verified]

| Seed | Dangerous Events (`n`) | Median `\|miss_before − truth\|` | Median `\|miss_after_LiDAR − truth\|` | LiDAR-improved events (`n`) | Median `σ_major` Before → After |
|---:|---:|---:|---:|---:|---:|
| `42` | `17` | `128.0 m` | `65.8 m` | `88` | `457.3 m` → `159.3 m` |
| `43` | `16` | `185.0 m` | `99.0 m` | `61` | `692.4 m` → `162.7 m` |
| `44` | `16` | `179.8 m` | `45.6 m` | `89` | `520.3 m` → `104.6 m` |
| `45` | `17` | `81.4 m` | `69.6 m` | `109` | `662.7 m` → `154.3 m` |

*(Screening efficiency [Verified], seed `42`: brute force = `2,332,538,268` pairs; KD-tree pre-filter = `435,980` pairs = `0.019%`.)*

**Missing-metric disclosure:** Raw velocity-vector errors (`velocity RMSE`) are **not** computed or saved by `run_pipeline.py` (verified `has_vel=False` in cached `.pkl` records). No velocity RMSE is fabricated here.

---

## 3. Conjunction Alerting and False Alerts

- **Training set:** seeds `1–6` (`nomodel` tag; `5,292` screened fused events, `96` with `fused_true_miss < 0.2 km`).
- **Held-out test set:** seeds `42–45` (`model` tag; `~1,273` objects/day; **`66` dangerous passes `< 0.2 km`** and **`32` collisions `< 0.02 km`**).
- **Definitions:** Collision = true miss `< 20 m`; dangerous pass = true miss `< 200 m` (alert is fair); false alert = alert on a pass with true miss `>= 200 m`.

### Table 3.1 — Full Pipeline Comparison Across Baseline, Phase 3 Reproduction, and Phase 5 ID-Blind

| System | Ref Baseline (`265ee68` / XGB `3.4.1`) [Baseline] | Phase 3 Oracle IDs (XGB `3.5.0`) [Verified] | Phase 5 ID-Blind (XGB `3.5.0`, **current HEAD**) [Verified] |
|---|---:|---:|---:|
| **Baseline: TLE + 5 km rule** | `242.2` al/d · `226.5` FA/d · `31/32` col · `63/66` dng · `7%` prec | `242.2` al/d · `226.5` FA/d · `31/32` col · `63/66` dng · `7%` prec | `242.2` al/d · `226.5` FA/d · `31/32` col · `63/66` dng · `7%` prec |
| **Sensor fusion + `Pc >= 1e-4`** | `16.8` al/d · `2.5` FA/d · `32/32` col · `57/66` dng · `85%` prec | `16.8` al/d · `2.5` FA/d · `32/32` col · `57/66` dng · `85%` prec | `17.0` al/d · `2.8` FA/d · `32/32` col · `57/66` dng · `84%` prec |
| **Fusion + `Pc` + LiDAR tasking** | `12.8` al/d · `0.5` FA/d · `32/32` col · `49/66` dng · `96%` prec | `12.8` al/d · `0.5` FA/d · `32/32` col · `49/66` dng · `96%` prec | `13.0` al/d · `0.8` FA/d · `32/32` col · `49/66` dng · `94%` prec |
| **Full system (`Pc >= 1e-4` or AI)** | `21.2` al/d · **`4.8` FA/d** (`4.75`) · `32/32` col · `66/66` dng · `78%` prec | `21.8` al/d · **`5.2` FA/d** (`5.25`) · `32/32` col · `66/66` dng · `76%` prec | `21.5` al/d · **`5.0` FA/d** (`5.00`) · `32/32` col · `66/66` dng · `77%` prec |

### Table 3.2 — Rule vs AI (`outputs/report/rules.md`, Held-Out Seeds `42–45`)

| System | Ref 6 [Baseline] | Phase 3 Oracle IDs [Verified] | Phase 5 ID-Blind (current) [Verified] |
|---|---:|---:|---:|
| `Pc >= 1e-4 only` | `49/66` dng · `32/32` col · `0.50` FA/d | `49/66` dng · `32/32` col · `0.50` FA/d | `49/66` dng · `32/32` col · `0.75` FA/d |
| `Pc >= 1e-4 or miss < 0.8 km` (training cut-off) | `66/66` dng · `32/32` col · `13.00` FA/d | `66/66` dng · `32/32` col · `13.00` FA/d | `66/66` dng · `32/32` col · `13.00` FA/d |
| `Pc >= 1e-4 or AI` | `66/66` dng · `32/32` col · **`4.75` FA/d** | `66/66` dng · `32/32` col · **`5.25` FA/d** | `66/66` dng · `32/32` col · **`5.00` FA/d** |

**Root-cause of Phase 3 vs Ref 6 delta (`4.75 → 5.25` FA/day) [Verified]:**  
All physics/sensor/screening outputs matched identically to `~1e-9 km` (`baseline`, `fusion_pc`, `fusion_pc_lidar`, and `miss < 0.8 km` matched 100%). The committed `outputs/model/triage.json` at `265ee68` was trained with **`XGBoost 3.4.1`** (selected OOF threshold `0.05` / `0.04999999999999993`), whereas our `.venv` runs **`XGBoost 3.5.0`** (selected OOF threshold `0.04` / `0.039999999999999925`). That lower threshold added `+1` false alert on seed `43` (`4 → 5`) and `+1` on seed `45` (`4 → 5`), with `0` change on seeds `42` and `44` (`+2` total / 4 days = `+0.50` FA/day).

**`compare_rules.py` numerator/denominator audit [Verified]:**  
In `compare_rules.py`, `caught`/`coll` count `fused_true_miss`, while `danger`/`ncoll` count `truth_events["miss_km"]`.
- **Held-out test seeds `42–45`:** `truth_danger = 66 == fused_danger = 66`, `truth_coll = 32 == fused_coll = 32` (**exact match — no distortion on test scores**).
- **Training seeds `1–6`:** in seed `5`, **1 collision** was missed by the `10 km` fused screen (`truth_danger = 97` vs `fused_danger = 96`; `truth_coll = 48` vs `fused_coll = 47`). Note `compare_rules.py` prints `n_danger = 96` (fused) while `score()` divides by `truth_events`.

---

## 4. Anomaly Detection — Unannounced Manoeuvres

- **Detector (`sda/anomaly.py`):** Extended Kalman Filter **Normalized Innovation Squared** (`NIS = d^T S^-1 d / dof`, `dof = 2` for `"OPT"` in site, else `3`). Flags once `>= WINDOW` measurements exist, `t > SETTLE_H`, not previously flagged, and mean of last `WINDOW` NIS values `> THRESHOLD`.
- **Parameters [Verified in `sda/anomaly.py` & `sda/config.py`]:** `WINDOW = 8`, `THRESHOLD = 4.0`, `SETTLE_H = 3.0 h`, `dt = 30.0 s` (`120` steps/h), `24 h` simulation with burn injected at hour `12`.
- **Evaluation:** seeds `[201, 202, 203]`, `400` objects/seed (`1,200` object-days), `6` payloads per `(dv, direction)` cell per seed (`18` burns/cell, `162` burns total).

### Table 4.1 — Anomaly Benchmark (`outputs/report/anomaly.json` & `anomaly.md`)

| Burn | Direction | Detected within 12 h (Ref 4/5) [Baseline] | Phase 3 Fresh [Verified] | Phase 5 Regression [Verified] | Exact Median Delay (h) |
|---|---|---:|---:|---:|---:|
| `0.1 m/s` | `along` | `17/18` (`4.3 h`) | **`17/18` (`4.3 h`)** | **`17/18` (`4.3 h`)** | `4.3417` |
| `0.1 m/s` | `cross` | **`1/18`** (`10.9 h`) | **`1/18`** (`10.9 h`) | **`1/18`** (`10.9 h`) | `10.8833` |
| `0.1 m/s` | `radial` | `6/18` (`1.3 h`) | `6/18` (`1.3 h`) | `6/18` (`1.3 h`) | `1.2583` |
| `0.5 m/s` | `along` | `18/18` (`2.2 h`) | `18/18` (`2.2 h`) | `18/18` (`2.2 h`) | `2.2000` |
| `0.5 m/s` | `cross` | `16/18` (`3.0 h`) | `16/18` (`3.0 h`) | `16/18` (`3.0 h`) | `2.9542` |
| `0.5 m/s` | `radial` | `16/18` (`5.4 h`) | `16/18` (`5.4 h`) | `16/18` (`5.4 h`) | `5.4167` |
| `1.0 m/s` | `along` | `18/18` (`1.9 h`) | `18/18` (`1.9 h`) | `18/18` (`1.9 h`) | `1.8542` |
| `1.0 m/s` | `cross` | `17/18` (`5.2 h`) | `17/18` (`5.2 h`) | `17/18` (`5.2 h`) | `5.1917` |
| `1.0 m/s` | `radial` | `18/18` (`3.6 h`) | `18/18` (`3.6 h`) | `18/18` (`3.6 h`) | `3.5625` |

- **Total detected:** `127/162` burns (`78.4%`); **`0.5–1.0 m/s` burns:** `103/108` (`95.4%`).
- **False flags:** **`0` in `1,200` objects tracked for `24 h` each.**
- **Comparison vs Ref 4/5:** **Bit-for-bit identical** (`EXACT JSON EQUAL: True`, `EXACT MD EQUAL: True`).

> **Critical limitation — tiny sideways burns are mostly missed:** At `0.1 m/s` **cross-track (sideways)**, only **`1/18`** burns were detected within 12 h. Linear Clohessy–Wiltshire check using repo LEO shells (`550–860 km`, `n ≈ 0.00103–0.00110 rad/s`): a `0.1 m/s` cross-track burn produces pure sinusoidal oscillation of amplitude `dv/n ≈ 91–98 m` with **no secular drift**, smaller than radar angular noise (`350–700 m` at `1,000–2,000 km`). By contrast, `0.1 m/s` **along-track** drifts secularly at `~3·dv·t` (`1,080 m` in `1 h`, `4,320 m` in `4 h`), yielding `17/18`.
>
> **Small-sample / survivorship caveat:** `0.1 m/s radial` shows a lower median delay (`1.3 h`) than `0.5 m/s` (`5.4 h`) or `1.0 m/s radial` (`3.6 h`) only because `1.3 h` is computed over the **`6` detected cases** out of `18` — this reflects small-sample variance and selection bias, **not** faster universal detection of weaker radial burns.

---

## 5. Uncertainty Quantification and Filter Behaviour

Verified from `sda/fusion.py` and `outputs/baseline_oracle_ids/` / live runs:
- **Initial catalogue covariance (`initial_covariance`):** Energy-correlated RIC error model (`CAT_SIG_RIC = [0.2, 1.0, 0.35] km`, `CAT_SIG_DRIFT = 1.5/86400/3 km/s`, `CAT_SIG_VNOISE = 1e-6 km/s`) inflated by **`P0_INFLATE = 1.5^2 = 2.25`** in variance (`1.5×` in `σ`), plus `σ_β = 0.3` (`P[:,6,6] = 0.09`) on drag correction factor `β`.
- **Process noise `Q`:** `max((0.25 * |a_drag|)^2 * 600.0, 1e-19)` plus random walk `Q_BETA = 1e-10 / s` on `β`.
- **Filter calibration (`frac_within_3sigma_now`):** **`99.61%–99.84%`** (mean **`99.71%`** across seeds `42–45`, identical for oracle IDs and ID-blind association). This confirms the EKF is slightly conservative (honest uncertainty bounds, largely due to `P0_INFLATE = 2.25` and the 3-D `sqrt(trace(P_pos))` bound).
- **Expected vs observed NIS:** Under Gaussian, well-calibrated coasting assumptions, `E[NIS] ≈ 1` (statistical expectation). Live Phase 2 control run (`dv = 0`, seed `47024`) stayed well below the `4.0` flag level throughout with `0` false flags.
- **Innovation covariance `S` and post-burn divergence (live Phase 2/3 examples [Verified]):**
  - `PAYLOAD-0052` (`0.5 m/s along`, seed `488548`): flagged at `+1.74 h`, old-orbit error `106.8 m → 408.8 m` (`0` false flags).
  - `IND-EO-06` (`0.5 m/s cross`, seed `584914`): flagged at `+0.15 h`, error `199.0 m → 336.7 m` (`0` false flags).
  - `PAYLOAD-0016` (`0.5 m/s radial`, seed `814065`): flagged at `+2.65 h`, error `166.8 m → 179.8 m` (`0` false flags).
  - `PAYLOAD-0035` (`0.5 m/s along`, seed `657609`, UI screenshot): flagged at `+9.3 h`, error **`90 m → 22.9 km`** (`0` false flags).
  - `IND-EO-02` (`0.5 m/s along`, seed `918298`, Phase 3 UI): flagged at `+6.7 h`, error **`631 m → 21.9 km`** (`0` false flags).

---

## 6. Track Association Status (Phase 5)

**Status:** **EXECUTED AND MERGED** (`feat/track-association` `8e45fff` → `final-branch` `f02d995`).

- **Implementation (`sda/fusion.py`):** `associate_measurements(x, P, z, R, site, gate_prob=0.9999)` accepts **no ground-truth IDs**. In `run_filter(associate=True)`, measurement arrays `(z, R)` are **shuffled** before matching; ground-truth `idx` is used strictly *after* assignment for accuracy/swap diagnostics.
  - **Optical (`"OPT" in site`):** projects residual and `S` onto the **2-D angular tangent plane** orthogonal to the dominant LOS eigenvector of `R_j` (`dof = 2`, `chi2.ppf(0.9999, 2) = 18.4207`).
  - **Radar / LiDAR:** full **3-D Mahalanobis squared distance** (`dof = 3`, `chi2.ppf(0.9999, 3) = 21.1075`).
  - **Provably safe coarse pre-filter** using `lambda_max(S) <= trace(P_pos) + max_var(R)` + finite sentinel rectangular cost matrix + `scipy.optimize.linear_sum_assignment` + strict post-assignment gate mask + singular/ill-conditioned `S` jitter/pinv safeguards.
  - All `sda.anomaly` contracts (`initial_covariance`, `process_q`, `_update`, `_step`, `catalogue_errors`) preserved intact.
- **Synthetic unit tests (`tests/test_track_association.py`):** **11/11 passed** (identical positions, shuffled/swapped ordering, fewer/more measurements, clutter rejection, empty dropout, 2-D range-invariant optical, 3-D LiDAR, zero/ill-conditioned `S`, no valid assignment, global-vs-greedy nearby targets, contract preservation).

### Table 6.1 — 10-Seed ID-Blind Association Diagnostics (`phase5_assoc_stats.json`) [Verified]

| Metric | Value (Seeds `1–6` + `42–45`) |
|---|---:|
| Total measurements (shuffled) | `583,780` |
| Total assigned | `583,716` |
| Correct matches (vs hidden truth) | **`583,716` (`100.0000%`)** |
| Identity swaps | **`0` (`0.0000%`)** |
| Gated out | `64` (`0.01096%` — matches theoretical `0.010%` tail at `p = 0.9999`) |
| Singular / regularized `S` events | **`0` / `0`** |
| Mean runtime overhead per seed | `~+6–10 s` (~`+6–8%` over `~118 s` baseline; `21.5 min` total 10-seed pipeline) |

### Table 6.2 — Pre-Defined Merge Gate Decision [Verified]

| Gate Criterion | Threshold | Phase 5 Result | Pass? |
|---|---:|---:|---|
| Dangerous passes caught | `>= 66/66` | `66/66` | **Yes** |
| Collisions caught | `>= 32/32` | `32/32` | **Yes** |
| Full-system false alerts/day | `<= 5.25` | **`5.00`** (`−0.25/day`) | **Yes** |
| Demo `t_now` median error | `<= 0.115 km` | `0.1095 km` | **Yes** |
| Demo `24 h` median error | `<= 0.460 km` | `0.4455 km` | **Yes** |

**Important caveat:** `sda/fusion.py`'s `run_filter()` (used by `run_pipeline.py`) now runs **ID-blind association**, whereas **`sda/anomaly.py`'s standalone `_track()` loop still uses oracle object IDs** (preserved intentionally to avoid altering the standalone detector benchmark scope). Also, intermediate `fusion_pc` and `fusion_pc_lidar` each had `+1` false alert across 4 days (`2.50→2.75`, `0.50→0.75` FA/day) because `64` valid tail measurements were gated out at `p = 0.9999`.

---

## 7. Limitations, Edge Cases, and Demonstration Risks

1. **Anomaly detector still uses oracle IDs (`sda/anomaly.py`):** While the main fusion pipeline now runs ID-blind association, `sda/anomaly.py`'s `_track()` loop continues to assume pre-matched object IDs.
2. **Gaussian-only sensor noise & zero clutter in simulation:** Real radar/optical tracks include clutter, non-Gaussian outliers, unmodelled biases, and weather dropouts.
3. **No post-flag EKF restart:** After an anomaly flag, the filter keeps propagating the pre-burn dynamics; the old orbit must be treated as invalid until re-tracked.
4. **Tiny cross-track burns mostly missed (`1/18` at `0.1 m/s`):** Fundamental SNR limit of radar angular error against a `~91–98 m` sinusoidal oscillation.
5. **Live-demo lag / runtime:** On this machine (`Python 3.15.2`), `POST /api/anomaly` takes **~8.2–8.7 s** (slower than the `~3 s` noted in the brief), and individual random seeds can lag up to `~9 h` (e.g., seed `657609`). Use backup seeds/video in `demo_script.md`.
6. **Code defects / edge cases noted (not altered in baseline files):**
   - `compare_rules.py` writes `outputs/report/rules.md` **without calling `os.makedirs(..., exist_ok=True)`**, so `outputs/report/` must exist first.
   - `compare_rules.py` uses `fused_true_miss` in the numerator and `truth_events["miss_km"]` in the denominator (exact match on test seeds `42–45`; differs by 1 missed collision on training seed `5`).
   - `web/anomaly.js` `dv == 0` logic subtracts `1` from `false_flags` when `flag_h !== null && flag_h < burn_h`, which accurately matches `early` in `sda/anomaly.py` (no bug found for `flag_h === null` or `flag_h < burn_h`, though a `flag_h >= burn_h` no-burn flag is displayed as `"Flagged with no burn: a false flag."` while `other objects` stays accurate).
   - Missing `favicon.ico` produces 1 harmless `404` console message in Chromium (`page_errors = []`, `http_4xx_5xx = []` on API calls after Phase 3).
7. **Offline Cesium dependency:** `web/vendor/cesium/` is present and verified (`window.__cesiumSource = "offline bundle"`), though the globe requires WebGL hardware acceleration.
8. **Velocity RMSE unavailable:** Not stored by `run_pipeline.py`.

---

## 8. Reproducibility Appendix

- **Environment:** Windows 11 Home (`10.0.26300`), Windows PowerShell 5.1, `.venv` **Python 3.15.2** (`numpy 2.5.5`, `scipy 1.18.1`, `scikit-learn 1.10.0`, `xgboost 3.5.0`, `shap 0.54.1`, `fastapi 0.169.1`, `uvicorn 0.58.0`, `sgp4 2.27`, `matplotlib 3.11.2`).
- **Commands executed & verified exit codes:**
  1. `python -m sda.anomaly` → exit `0` (`48.17 s`, Phase 3; re-run post-Phase 5 regression → exit `0`).
  2. `python run_pipeline.py` (full mode; seeds `1–6` train, `42–45` test) → exit `0` (Phase 3 resumed from cached `1–6, 42` in `358.98 s`; Phase 5 full 10-seed ID-blind run in `21.5 min` / `1,290 s`).
  3. `python compare_rules.py` → exit `0` (`0.46 s` Phase 3; verified exit `0` Phase 5).
  4. `python tests/test_track_association.py` → exit `0` (`11/11` tests passed).
- **Evidence & logs:**
  - `outputs/report/evidence/phase0_environment_audit.md`, `phase0_git_audit.md`, `phase0_repository_tree.txt`, `phase0_zip_manifest.md`
  - `outputs/report/evidence/api_tests_phase2.json`, `ui_verify_phase2.json`, `ui_verify_phase3.json`
  - `outputs/report/evidence/anomalies_burn_0p5_along.png`, `anomalies_control_no_burn.png`, `anomalies_benchmark_table.png` (plus `_p3` captures)
  - `outputs/report/evidence/phase3_reproduction.log`
  - `outputs/report/evidence/phase5_assoc_bench.log`, `phase5_assoc_stats.json`
  - `outputs/baseline_oracle_ids/` (frozen Phase 3 oracle-ID snapshot for comparison; **not** committed with `.pkl` caches)

---

## 9. Addendum — Epoch Updated to `2026-12-28T00:00:00Z`

Following user request, `sda/config.py` `epoch` was updated from `2026-12-14T00:00:00` to **`2026-12-28T00:00:00`**, and all 10 scenarios (`seeds 1–6` train + `42–45` test, ID-blind association active on `main`), `outputs/demo/*` (including `scene.czml` clock `2026-12-28T12:00:00Z/2026-12-29T12:00:00Z`), `sda.anomaly`, and `compare_rules.py` were freshly regenerated (no faked timestamps). Because shifting the epoch by 14 days changes Earth rotation (GMST) and Sun-angle optical visibility windows, the fresh `2026-12-28` run produced distinct real metrics:

- **Orbit accuracy (demo seed `42`):** fused `t_now = 112.8 m` (vs `1,308.3 m` cat), `24 h = 434.0 m` (vs `2,451.1 m` cat), `99.61%` within `3σ`.
- **Conjunction alerting (held-out seeds `42–45`):**
  - `Baseline (TLE + 5 km)`: `242.2` al/d · `226.5` FA/d · `31/32` col · `63/66` dng · `7%` prec
  - `Sensor fusion + Pc >= 1e-4`: `15.5` al/d · `2.5` FA/d · `32/32` col · `52/66` dng · `84%` prec
  - `Fusion + Pc + LiDAR`: `12.8` al/d · `1.2` FA/d · `32/32` col · `46/66` dng · `90%` prec
  - `Full system (Pc >= 1e-4 or AI, thr=0.19)`: **`18.0` al/d · `2.00` FA/d · `32/32` col · `64/66` dng · `89%` prec** (vs `18.75` FA/d for `miss < 1.0 km` training cut-off)
- **Anomaly detection (`sda.anomaly`, seeds `[201, 202, 203]`, `1,200` object-days):** `125/162` detected within `12 h` (`0.1 m/s along = 18/18 @ 5.7 h`, **`0.1 m/s cross = 0/18`**, `0.1 m/s radial = 4/18 @ 3.1 h`; `0.5 m/s = 18/18, 16/18, 16/18`; `1.0 m/s = 18/18, 17/18, 18/18`), **`1` false flag in `1,200` object-days**.

