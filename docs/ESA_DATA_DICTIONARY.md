# ESA Canonical Data Dictionary

| Canonical Field | Type | Unit / Scale | Frame / Time | Origin | Notes |
|---|---|---|---|---|---|
| `source_domain` | str | categorical | — | Adapter | `real_esa_test` or `synthetic_sim_test` |
| `source_dataset_id` | str | identifier | — | Adapter | `esa_kelvins_cdm_2015_2019` or `codered_sim_seed{s}` |
| `event_id` | int | identifier | — | Original | Unique (`2,167` ESA events, `0` duplicates) |
| `horizon_class` | str | categorical | — | Adapter | `>=2d_to_<1d` (ESA) vs `0-24h_pre_vs_post_lidar` (sim) |
| `initial_log10_pc` | float | `log10(prob)` | — | `latest_log10_risk` / `before.pc` | Floor `-30` in both sources |
| `final_log10_pc` | float | `log10(prob)` | — | `final_log10_risk` / `after.pc` | Floor `-30` |
| `delta_log10_pc` | float | `log10` ratio | — | Derived | `final_log10_pc - initial_log10_pc` |
| `final_high_ge_1e6` | bool | binary | — | `ended_high` / `pc >= 1e-6` | Verified 100% match to `final_log10_pc >= -6` |
| `model_probability` | float | `[0, 1]` | — | XGBoost output | ESA uncalibrated under `8.70×` prior shift |
| `physical_collision_truth` | bool / `NA` | binary | — | Sim only | **Always `NA` for ESA** (no collision truth in CDMs) |
| `label_origin` | str | categorical | — | Adapter | `final_cdm_log10_pc_ge_-6` vs `simulated_ground_truth_miss_km` |
| `coordinate_frame` | str | categorical | — | Adapter | `not_applicable_scalar_pc` (ESA) vs `ECI_synthetic_J2_drag` |
| `time_standard` | str | categorical | — | Adapter | `not_present_in_predictions_csv` (ESA) vs `UTC_synthetic` |
