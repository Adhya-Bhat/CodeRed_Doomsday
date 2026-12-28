# Real-World Validation Method

1. **Disjoint held-out test set:** `Person4_ESA/esa_results/predictions.csv` (`2,167` events, `150` high risk) is strictly evaluated as an independent ESA test set (`0` duplicate `event_id`s, `0` NaNs).
2. **No test-set tuning:** Decision thresholds (`0.08` model, `-6.05` rule) were chosen by 5×5 CV on `8,293` training events (`esa_model.py`).
3. **Bootstrap significance:** 2,000-resample paired bootstrap CI on `F2(model top-178) − F2(rule >= 1e-6)` = `[-0.059, +0.034]` (includes `0` → no proven F2 gain).
4. **Explicitly labelled diagnostics:** Bayes prior-shift adjustment (`pi_test` oracle upper bound) and 5-fold Platt/Isotonic recalibration (CV inside `predictions.csv`, not an independent holdout) are explicitly flagged in both JSON outputs and figures.
5. **Domain separation:** ESA (`log10(Pc) >= -6` from `>= 2 d` out) and synthetic (`true miss < 0.2 km` / `< 0.02 km`, `0–24 h`) metrics are never averaged or pooled.
