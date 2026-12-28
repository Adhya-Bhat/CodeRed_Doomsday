# CodeRed_Doomsday — Person4_ESA Real-World Data Integration & Calibration Evaluation Report

**Branch:** `feat/esa-hybrid-data-integration` (branched from `final-branch` / `main` at `85cc479`)  
**Dataset:** ESA Collision Avoidance Challenge (`doi.org/10.5281/zenodo.4463683`, CC BY 4.0, 2015–2019)  
**Evidence standard:** All values come directly from verified local files and script executions. No raw CDM data, orbital elements, sensor residuals, or physical collision labels were fabricated.

---

## 1. Executive Summary

Forensic inspection of `Person4_ESA/` revealed **13 files** and **zero raw Conjunction Data Messages (CDMs)**: the directory contains the standalone evaluation script (`esa_model.py`), a trained XGBoost model (`esa_results/model.json`, 42 CDM features, 250 trees, `XGBoost 3.5.0`), **2,167 held-out real-event prediction/outcome rows** (`esa_results/predictions.csv`, 6 scalar columns), and reference outputs (`expected_results/`). No raw Kelvins archive (`train_data.csv/.zip`, `test_data.csv`, `test_data_private.csv`) exists in the repository or on this machine.

Because `predictions.csv` lacks raw state vectors, covariances, orbital elements, sensor residuals, and physical collision truth (`ended_high` means *final CDM `log10(Pc) >= -6`*), **row-wise concatenation into `sda/triage.py` and orbital/sensor-noise calibration are scientifically invalid and were intentionally blocked**. Instead, we built a provenance-preserving **canonical risk-evolution adapter** (`sda/esa_adapter.py`), a reproducible **domain-gap & prior-shift calibration suite** (`scripts/run_esa_hybrid.py`), backward-compatible CLI modes (`run_pipeline.py --data-mode {synthetic,esa,hybrid} --esa-data PATH`), and a source-labelled **Real-data check · ESA 2015–2019** card in the dashboard Benchmark tab (`web/app.js` + `outputs/demo/esa_summary.json`).

**Three concrete scientific findings:**
1. **Unmodelled late risk escalation gap:** Real ESA events starting below `Pc = 1e-6` (`≥ 2 d` before TCA) escalate to `Pc >= 1e-6` in **`35 / 1,989` cases (`1.76%`)**; the synthetic pipeline (`pre-LiDAR → post-LiDAR`, `0–24 h`) produces **`0 / 3,326` (`0.00%`)** escalations, while high→low false-alarm clearance rates are comparable (**`35.4%` ESA vs `41.9%` synthetic**).
2. **Severe `8.70×` prior-shift miscalibration:** Training prevalence was **`66 / 8,293 = 0.80%`** vs held-out test prevalence **`150 / 2,167 = 6.92%`**. Raw model `mean_predicted = 1.92%` (`Brier = 0.0492`, `ECE = 0.0519`); exact Bayes prior-odds adjustment (oracle target-prior diagnostic) lowers **Brier to `0.0318` (`−35.4%`)** and **10-bin ECE to `0.0092` (`−82.3%`)**.
3. **No proven F2 gain over standard `Pc >= 1e-6` rule on real ESA data:** At equal alert count (`178` alerts), the ESA XGBoost model catches `113/150` (`F2 = 0.726`) vs the rule's `115/150` (`F2 = 0.739`; bootstrap 95% CI **`[-0.059, +0.034]`**), though ranking **PR-AUC** improves slightly (`0.688` vs `0.665`).

---

## 2. ESA Dataset Overview & Provenance

- **Source:** ESA Collision Avoidance Challenge (2015–2019), `https://zenodo.org/records/4463683`, `doi.org/10.5281/zenodo.4463683`, **CC BY 4.0**.
- **Packaged files (`outputs/esa_hybrid/audit/person4_file_inventory.csv`):** 13 files total (`Person4_ESA/` left completely untouched, SHA-256 checksums recorded in `outputs/esa_hybrid/source_manifest/checksums.json`).
  - `esa_model.py`: feature extraction (`LAST`, 31 raw CDM fields + 11 engineered trend/count/type features = **42 features**), 5×5 stratified CV threshold selection on `8,293` training events (`66` high risk), held-out evaluation on `2,167` test events (`150` high risk).
  - `esa_results/predictions.csv`: `2,167` rows, `6` columns (`event_id`, `latest_log10_risk`, `model_probability`, `model_alert`, `final_log10_risk`, `ended_high`), **`0` duplicate rows, `0` duplicate `event_id`s, `0` NaNs, `0` Infs**.
  - `esa_results/model.json`: `XGBoost 3.5.0`, `binary:logistic`, `250` trees, `42` features, `base_score = 0.007958519` (`= 66 / 8,293`).
  - `esa_results/{results.json, results.md, comparison.png, shap.png}` and `expected_results/{predictions.csv, results.json, results.md, comparison.png, shap.png}`.
- **Missing upstream inputs:** Raw `kelvins_competition_data` (`train_data.csv/.zip`, `test_data.csv`, `test_data_private.csv`) is **absent**. No orbital elements, timestamps, object IDs, reference frames, covariances, or sensor measurements exist inside `Person4_ESA/`.

---

## 3. Existing Synthetic System (`2026-12-28` Baseline)

- **Population & dynamics:** ~`1,273` LEO objects (synthetic shells near `550`, `780`, `860 km` + uniform `450–1,100 km`, 10 protected Indian assets, 73 planted encounters), propagated with two-body + J2 + exponential drag (`±15%` unmodelled sinusoidal density swing, `dt = 30 s`, epoch `2026-12-28T00:00:00Z`).
- **Sensors & fusion:** 2 radars + 2 optical telescopes (Indian sites) fused by batched EKF with **ID-blind Mahalanobis + Hungarian association** (`sda/fusion.py`), followed by KD-tree screening (`0.019%` of brute-force pairs), closed-loop LiDAR tasking, Foster 2-D `Pc`, and 9-feature XGBoost + SHAP triage (`sda/triage.py`).
- **Existing `--tle` mode:** `run_pipeline.py --tle FILE` preserved untouched.
- **Canonical synthetic export:** `3,419` fused test events across seeds `42–45` (`outputs/esa_hybrid/processed_synthetic/synthetic_events_canonical.csv`).

---

## 4. Data Compatibility Analysis

| Dimension | ESA Packaged (`predictions.csv`) | Synthetic Pipeline (`run_pipeline.py`) | Compatible? |
|---|---|---|---|
| **Scalar risk `log10(Pc)`** | `latest_log10_risk`, `final_log10_risk` | `log10(before.pc)`, `log10(after.pc)` | **Yes** (with horizon & floor caveats: `-30` floor) |
| **Prediction horizon** | `≥ 2 d` before TCA → `< 1 d` final CDM | `0–24 h` pre-LiDAR → post-LiDAR | **Partially** (domain shift must stay explicit) |
| **Positive label semantics** | `ended_high`: final CDM `log10(Pc) >= -6` | `dangerous`: true miss `< 0.2 km`; `collision`: `< 0.02 km` | **No** (never pool or equate labels) |
| **ML feature vectors** | `42` CDM features (not bundled as rows) | `9` EKF/Foster features | **No** (cannot concatenate rows) |
| **Orbital elements / state vectors** | Absent (only in missing raw CDMs) | ECI `r, v` (`km, km/s`) | **No** (raw CDMs required) |
| **Time standard & frame** | Absent in `predictions.csv` | UTC synthetic, ECI J2+drag | **No** (scalar `Pc` only) |
| **Sensor noise / covariances** | Absent (`c_weighted_rms`, `sigma` in missing CDMs) | Radar/optical/LiDAR Gaussian ECI `R` | **No** (CDMs lack raw sensor residuals) |

---

## 5. Hybrid Architecture

Implemented strictly as a **source-separated, provenance-preserving** architecture (Strategy A):
- **`sda/esa_adapter.py`:** Validates `Person4_ESA/` schemas, computes SHA-256 checksums, enforces `physical_collision_truth = pd.NA` for ESA rows, extracts `model.json` feature groups, provides `bayes_prior_shift()`, `compute_ece()`, `measure_binary()`, and includes `ingest_raw_kelvins_summary()` hook for future `--esa-data PATH` runs.
- **`scripts/run_esa_hybrid.py`:** Generates canonical CSVs, distribution comparisons, transition matrices, prior-shift calibration diagnostics, leak-audit JSON, 3 editorial PNG figures, and `outputs/demo/esa_summary.json`.
- **`run_pipeline.py` CLI:** Added `--data-mode {synthetic,esa,hybrid}` (default `synthetic` — **100% backward compatible**) and `--esa-data PATH`.
- **Dashboard (`web/app.js`):** Gracefully loads `data/esa_summary.json` into a clearly badged **Real-data check · ESA 2015–2019 (separate domain)** card inside the Benchmark tab, never pooling real and synthetic metrics.

---

## 6. Synthetic Calibration & Domain-Gap Findings

| Parameter | Calibratable from Packaged `Person4_ESA`? | Verified Finding / Action |
|---|---|---|
| Risk base-rate / prior shift | **Yes** | `8.70×` shift (`0.80%` train → `6.92%` test); implemented Bayes odds diagnostic |
| `log10(Pc)` escalation & clearance rates | **Yes** | Real ESA clears `35.4%` (`63/178`, sim `41.9%` `39/93`), but escalates **`1.76%` (`35/1,989`, sim `0.00%` `0/3,326`)** — flags missing late-epoch covariance/manoeuvre shocks in simulator |
| Orbital population (`a, e, i`) | No (raw CDMs missing) | Left unchanged; hook ready in `ingest_raw_kelvins_summary` |
| Drag / ballistic coeff / `F10` / `AP` | No (raw CDMs missing) | Left unchanged |
| Covariance sigmas (`t_sigma_*`, `c_sigma_*`) | No (raw CDMs missing) | Left unchanged |
| Radar / optical / LiDAR noise | No (CDMs lack raw residuals) | Left unchanged |
| Physical collision truth (`< 20 m`) | No | Left `NA` on ESA rows |

**Distribution statistics (`outputs/esa_hybrid/benchmark/source_distribution_comparison.csv`, clipped at `-20` for Wasserstein stability):**
- `initial_log10_pc`: KS `0.346` (`p = 1.4e-141`), Wasserstein `3.41`, `p90 = -6.35` (ESA) vs `-30.0` (sim).
- `final_log10_pc`: KS `0.162` (`p = 7.1e-31`), Wasserstein `1.73`, `p90 = -8.26` (ESA) vs `-30.0` (sim).
- `delta_log10_pc`: KS `0.356` (`p = 6.7e-150`), Wasserstein `4.55`, ESA mean clipped `-3.91` vs sim `-0.37`.

*(Figures: `outputs/esa_hybrid/figures/esa_vs_synthetic_risk_evolution.png`, `esa_calibration_reliability.png`, `esa_vs_synthetic_decision_metrics.png`, visually inspected for zero overlap.)*

---

## 7. Model Training & Calibration Diagnostics

Because raw CDM training rows (`train_data.csv`) are absent, **we cannot validly re-train a new real-only or naïve concatenated XGBoost model**; doing so on `predictions.csv` would leak the test set. Instead, we ran **non-leaky post-hoc diagnostics** on the existing `Person4_ESA` test outputs (`n = 2,167`, `150` positive):

| Calibration Variant | Brier | 10-bin ECE | ROC-AUC | PR-AUC | Mean Pred | Actual Rate | Notes |
|---|---:|---:|---:|---:|---:|---:|---|
| Raw `Person4_ESA` model | `0.0492` | `0.0519` | `0.9575` | `0.6876` | `1.92%` | `6.92%` | Trained on `0.80%` prior |
| Bayes prior-shift\* | **`0.0318`** | **`0.0092`** | `0.9575` | `0.6876` | `6.54%` | `6.92%` | Oracle target-prior diagnostic (rank-preserving) |
| 5-fold Platt† | `0.0319` | `0.0074` | `0.9558` | `0.6799` | `6.93%` | `6.92%` | Secondary post-hoc CV diagnostic |
| 5-fold Isotonic† | `0.0323` | `0.0068` | `0.9503` | `0.6584` | `6.97%` | `6.92%` | Secondary post-hoc CV diagnostic |

*\*Uses test prevalence `6.92%` solely as an oracle upper-bound prior-shift diagnostic — NOT used for model selection. †Splits `predictions.csv` via 5-fold CV; secondary diagnostic, NOT an independent holdout.*

---

## 8. Independent Validation (Real ESA vs Synthetic — Kept Separate)

| Domain / System | Alerts | Caught | Missed | False Alerts | Precision | Recall | F2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **ESA real:** `Pc >= 1e-6` rule | `178` | `115/150` | `35` | `63` | `64.6%` | `76.7%` | **`0.739`** |
| **ESA real:** `Pc >= 1e-4` rule | `23` | `20/150` | `130` | `3` | `87.0%` | `13.3%` | `0.161` |
| **ESA real:** XGB (`thr=0.08`) | `135` | `98/150` | `52` | `37` | `72.6%` | `65.3%` | `0.667` |
| **ESA real:** XGB (`top-178`) | `178` | `113/150` | `37` | `65` | `63.5%` | `75.3%` | `0.726` |
| **Synthetic (`2026-12-28`):** `TLE + 5 km` | `969` (4d) | `63/66` | `3` | `906` | `6.5%` | `95.5%` | — |
| **Synthetic (`2026-12-28`):** `Fusion+Pc+LiDAR` | `51` (4d) | `46/66` | `20` | `5` | `90.2%` | `69.7%` | — |
| **Synthetic (`2026-12-28`):** `Full (+ AI, thr=0.19)` | `72` (4d) | `64/66` | `2` | `8` | `88.9%` | `97.0%` | — |

- Bootstrap 95% CI on ESA `F2(top-178) − F2(rule >= 1e-6)` (`2,000` resamples): **`[-0.059, +0.034]`** (includes `0` — no proven F2 gain).
- Real ESA `Pc >= 1e-4` misses `130/150` (`86.7%`) of events ending `>= 1e-6` two days later, highlighting why `1e-6` (and earlier tasking) is standard in operational multi-day screening vs `1e-4` in maneuver-planning windows.

---

## 9. Limitations & Blocked Items

1. Raw `kelvins_competition_data` (`221 MB` Zenodo zip) is not present — orbital, drag, covariance, and re-trained hybrid ML experiments are **explicitly blocked** until supplied via `--esa-data`.
2. `ended_high` is final CDM `log10(Pc) >= -6`, **not** a physical collision `< 20 m`.
3. `predictions.csv` omits timestamps, object IDs, coordinates, and uncertainties.
4. No synthetic-vs-real row pooling or fake ESA labels were created.
5. `sklearn 1.10` `LogisticRegression(C=1.0)` deprecation warning was eliminated by switching to default `LogisticRegression()`.

---

## 10. Conclusion

With the packaged `Person4_ESA` artefacts, **we cannot validly retrain the synthetic XGBoost model on real CDM rows or calibrate orbital/sensor-noise parameters** — and we refused to fabricate compatibility. What the integration **did** deliver rigorously and reproducibly is: (a) complete forensic provenance and canonical separation, (b) concrete domain-gap evidence showing the simulator misses **`1.76%` late low→high risk escalations** seen in real ESA operations (`0.00%` in sim) while matching high→low clearance (`35.4%` vs `41.9%`), (c) quantification of the **`8.70×` base-rate prior shift** (explaining raw model under-confidence and demonstrating `−35%` Brier / `−82%` ECE under Bayes odds shift), (d) backward-compatible `--data-mode {synthetic,esa,hybrid}` pipeline hooks ready for raw CDMs, and (e) transparent real-vs-synthetic visualization in the dashboard.

---

## 11. Reproducibility Appendix

- **Commands:** `python tests/test_esa_adapter.py`, `python run_pipeline.py --data-mode esa`, `python run_pipeline.py --data-mode hybrid`, `python tests/test_track_association.py`.
- **Artefacts:** `outputs/esa_hybrid/{audit, source_manifest, processed_real, processed_synthetic, hybrid_dataset, calibration, validation, models, benchmark, figures}/`, `outputs/demo/esa_summary.json`.
- **Environment:** Windows 11, PowerShell 5.1, `.venv` Python `3.15.2`, `numpy 2.5.5`, `scipy 1.18.1`, `pandas 3.1.2`, `scikit-learn 1.10.0`, `xgboost 3.5.0`, `shap 0.54.1`, `matplotlib 3.11.2`.
