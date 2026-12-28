# Synthetic Calibration Methodology

- **Principle:** Only calibrate simulation parameters supported by verified real data.
- **Supported with packaged `Person4_ESA/`:**
  1. **Risk prior-shift awareness:** Exact Bayes prior-odds transform `logit(p') = logit(p) + logit(π_target) - logit(π_train)` quantified the `8.70×` prevalence shift (`0.80% → 6.92%`), cutting Brier `0.0492 → 0.0318` and ECE `0.0519 → 0.0092` (labelled *oracle diagnostic*).
  2. **Risk-transition gap:** Real ESA `low → high` escalations at `Pc = 1e-6` occur in `1.76%` (`35/1,989`) vs `0.00%` (`0/3,326`) in simulation; `high → low` clearances match closely (`35.4%` vs `41.9%`).
- **Unsupported without raw Kelvins CDMs (left unchanged):** orbital population (`a, e, i`), drag/ballistic coefficient, space weather (`F10`, `AP`), `t_sigma`/`c_sigma`, radar/optical/LiDAR noise, and physical collision truth.
- **Raw-CDM hook:** `sda/esa_adapter.py:ingest_raw_kelvins_summary()` activates automatically when `--esa-data <kelvins_folder>` is supplied.
