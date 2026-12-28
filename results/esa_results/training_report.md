# ESA Real-World Conjunction Risk Model Report (Dual-Task Audit)

- **Dataset:** ESA Collision Avoidance Challenge (`doi:10.5281/zenodo.4463683`, CC BY 4.0).
- **Situation:** **A** — existing `Person4_ESA/esa_model.py` already targeted this exact archive and is preserved untouched.
- **Rows / Events:** Train raw `162,634` CDMs (`13,154` events, `8,293` eligible `>=2 d` & `<1 d`, `66` high = `0.80%`). Test `24,484` CDMs (`2,167` events, `150` high = `6.92%`).
- **Event overlap verification:** Both splits re-index `event_id` from `0`; exact row fingerprint overlap = **`0`**.
- **Prior shift:** **`8.70×`** shift in high-risk base rate from train (`0.80%`) to test (`6.92%`).
- **Semantic caveat:** Target `final risk` is the **final CDM `log10(Pc)`**, **NOT** a confirmed physical collision outcome.

## Task 1 — Binary Classification (`final log10(Pc) >= -6.0`)

| Model | Alerts | Precision | Recall | F1 | F2 | ROC-AUC | PR-AUC | FPR | Brier | ECE |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Rule: Latest risk >= 1e-6 | 178 | 0.646 | 0.767 | 0.701 | 0.739 | 0.944 | 0.665 | 0.031 | - | - |
| LogisticRegression | 142 | 0.634 | 0.600 | 0.616 | 0.606 | 0.951 | 0.623 | 0.026 | 0.0523 | 0.0523 |
| RandomForest | 152 | 0.671 | 0.680 | 0.675 | 0.678 | 0.961 | 0.684 | 0.025 | 0.0515 | 0.0514 |
| GradientBoosting | 109 | 0.651 | 0.473 | 0.548 | 0.501 | 0.943 | 0.603 | 0.019 | 0.0565 | 0.0554 |
| XGBoost | 94 | 0.745 | 0.467 | 0.574 | 0.504 | 0.957 | 0.663 | 0.012 | 0.0515 | 0.0524 |

XGBoost equal-alert-count (`top-178`) vs `Pc >= 1e-6` rule F2 diff 95% bootstrap CI: **`[-0.058, +0.038]`** (CI spanning 0 means no statistically proven F2 gain at fixed alert count).

## Task 2 — Continuous Regression (`final log10(Pc)`, official Kelvins target)

| Model | MAE (all) | RMSE (all) | R² | Spearman | MAE (non-floor > -30) | MSE (high ≥ -6) |
|---|---:|---:|---:|---:|---:|---:|
| Persistence_LatestRisk | 5.209 | 9.638 | -0.319 | 0.556 | 4.287 | 26.643 |
| Ridge | 4.246 | 6.672 | 0.368 | 0.587 | 11.101 | 263.952 |
| RandomForestRegressor | 3.460 | 6.059 | 0.479 | 0.637 | 9.691 | 208.773 |
| GradientBoostingRegressor | 3.526 | 6.046 | 0.481 | 0.623 | 9.722 | 201.086 |
| XGBRegressor | 3.488 | 6.042 | 0.482 | 0.624 | 9.663 | 201.293 |

Note: `82.5%` of eligible training events and `77.2%` of test events hit the `-30.0` numerical floor.
