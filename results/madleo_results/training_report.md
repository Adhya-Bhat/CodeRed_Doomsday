# MAD-LEO Real-World Maneuver Detection Report

- **Dataset:** MAD-LEO (`doi:10.6084/m9.figshare.33446503.v1`, CC BY 4.0) — `2,273` windows (`1,134` maneuvers, `1,139` stable controls, `11` satellites, `85,680` TLE records).
- **Primary split:** Chronological 80/20 with overlap-group purging (`train=1819`, `test=454`, `purged=0`, `overlap_intersection=0`).
- **Features:** `32` orbital-physics-only TLE features (zero metadata, zero tier, zero satellite ID; missing observations kept as `NaN` and imputed via train-only median).
- **RAAN note:** `raan_rad` is absent from all 11 mission-reported TLE parquets and was **not** fabricated. Wrapped angular helpers (`wrapped_angle_diff_rad/deg`) are implemented and unit-tested for external/Starlink TLEs.

## Model Comparison

| Model | Split | Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | FPR | FNR |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Physics reference (|Δa raw| > 20 m) | chronological_test | 0.844 | 1.000 | 0.687 | 0.815 | 0.967 | 0.976 | 0.000 | 0.313 |
| Physics baseline tuned (|Δa resid| ≥ 2.4 m) | chronological_test | 0.696 | 0.624 | 0.987 | 0.765 | 0.907 | 0.885 | 0.595 | 0.013 |
| XGBoost (orbital physics only) | train_cv_oof | 0.904 | 0.920 | 0.885 | 0.902 | 0.966 | 0.968 | 0.077 | 0.115 |
| XGBoost (orbital physics only) | chronological_test | 0.960 | 0.952 | 0.969 | 0.961 | 0.991 | 0.993 | 0.048 | 0.031 |
| XGBoost (LOSO, 11 unseen sats, thr=0.50) | loso_11_folds | 0.905 | 0.931 | 0.875 | 0.902 | 0.959 | 0.966 | 0.065 | 0.125 |
| XGBoost ablation (orbital + cadence) | chronological_test | 0.947 | 0.928 | 0.969 | 0.948 | 0.991 | 0.993 | 0.075 | 0.031 |
| XGBoost ablation (strictly causal <= t1) | chronological_test | 0.837 | 0.831 | 0.846 | 0.838 | 0.937 | 0.950 | 0.172 | 0.154 |

## Key Findings & Honest Limitations
- Untouched chronological test: XGBoost achieved **Recall 96.9%**, **Precision 95.2%**, **F1 0.961**, **ROC-AUC 0.991**, **PR-AUC 0.993**, **FPR 4.8%** vs tuned physics baseline F1 **0.765** / FPR **59.5%**.
- Leave-One-Satellite-Out (11 completely unseen satellites, untuned thr=0.50): **Recall 87.5%**, **Precision 93.1%**, **ROC-AUC 0.959**, **FPR 6.5%**.
- Strictly causal (`<= window_end`, no post-window TLE) vs bracketed comparison is reported directly in `model_comparison.csv` because real TLEs arrive every 6.7–22.5 h.
- Only **11 altimetry/Earth-observation satellites** exist in MAD-LEO; generalization to smallsats or continuous-thrust electric constellations (e.g., Starlink) is **not** established.
- Event windows are 66.5% Tier A while stable windows are 74.8% Tier C; all tier/coverage metadata is excluded from the primary model.
