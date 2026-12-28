# PROJECT_STATE.md — CodeRed_Doomsday (Person 1)

*Last verified directly from disk & Git after Phase 5 merge (`f02d995`).*

## Project Identity
- **Repository:** `https://github.com/Adhya-Bhat/CodeRed_Doomsday.git`
- **Local path:** `C:\Users\abhid\Downloads\CodeRed_Doomsday-main\CodeRed_Doomsday`
- **Active working branch:** `final-branch` (tracks `origin/final-branch`; `main` untouched at `265ee68`)
- **Latest merged commit:** `f02d995` (contains `77a4d1d` integration, `950c873` Phase 3–4 baseline & evidence, `8e45fff` on `feat/track-association` merged via `--no-ff`)
- **Remote push status:** **Not pushed yet** (awaiting explicit user approval per Git safety policy)

## Phase Completion Status
- **Phase 0 (Env, Git, Bundle Audit):** COMPLETED (`outputs/report/evidence/phase0_*`)
- **Phase 1 (Person1_simulation Integration & Static Checks):** COMPLETED (`77a4d1d`)
- **Phase 2 (API & Live Dashboard UI Verification):** COMPLETED (`api_tests_phase2.json`, `ui_verify_phase2.json`, screenshots)
- **Phase 3 (Full Benchmark Reproduction & Baseline Comparison):** COMPLETED (`950c873`; snapshot in `outputs/baseline_oracle_ids/`)
- **Phase 4 (Demo Script & Backup Protocol):** COMPLETED (`outputs/report/demo_script.md`)
- **Phase 5 (ID-Blind Track Association Experiment):** COMPLETED & MERGED (`feat/track-association` `8e45fff` → `final-branch` `f02d995`)
- **Phase 6 (Evaluation Report):** COMPLETED (`outputs/report/evaluation_report.md`)
- **Phase 7 (Final Audit & Handover):** COMPLETED

## Requirement Status Summary (`REQ-001` – `REQ-014`)
- `REQ-001`: COMPLETED
- `REQ-002`: COMPLETED
- `REQ-003`: COMPLETED
- `REQ-004`: COMPLETED
- `REQ-005`: COMPLETED
- `REQ-006`: COMPLETED
- `REQ-007`: COMPLETED
- `REQ-008`: COMPLETED
- `REQ-009`: COMPLETED
- `REQ-010`: COMPLETED
- `REQ-011`: COMPLETED
- `REQ-012`: COMPLETED (100.00% acc, 0 swaps, 5.00 FA/day vs 5.25 baseline, merged)
- `REQ-013`: COMPLETED
- `REQ-014`: PARTIALLY COMPLETED (per-seed tracking/LiDAR uncertainty breakdown and `dv=0` logic inspection completed; per-seed `sda.anomaly` breakdown not separately re-run due to user time constraint)

## Key Verified Metrics (Epoch `2026-12-28T00:00:00Z`, current `main`)
- `sda.anomaly`: `125/162` burns detected within 12 h (`0.1 m/s cross = 0/18`), `1` false flag in `1,200` object-days (fresh `2026-12-28` run).
- `run_pipeline.py` (ID-blind association, seeds `1–6` train, `42–45` test): `64/66` dangerous passes, `32/32` collisions, **`2.00` false alerts/day**, `89%` precision (`0.1128 km` demo median `t_now`, `0.4340 km` `24 h`, `99.61%` within `3σ`).
- `compare_rules.py`: `Pc >= 1e-4` = `46/66`, `1.25` FA/d; `Pc or miss < 1.0 km` = `66/66`, `18.75` FA/d; `Pc or AI` = `64/66`, **`2.00` FA/d**.
- Track association (verified prior run at `2026-12-14` epoch, 10 seeds, `583,780` shuffled measurements): `583,716/583,716` correct (`100.00%`), `0` swaps, `64` gated out (`0.0110%`), `0` singular/regularized events.
## Latest Workstream — Person4_ESA Real-World Data Integration (`feat/esa-hybrid-data-integration`)
- **Branch:** `feat/esa-hybrid-data-integration` (branched from `final-branch` / `main` at `85cc479`; `main` untouched, **not pushed yet**).
- **Forensic finding:** `Person4_ESA/` holds `13` files and **zero raw CDMs** (`esa_model.py`, `model.json` with 42 features / 250 trees / `XGB 3.5.0`, `predictions.csv` with `2,167` held-out scalar risk records, `results.json/.md`, `expected_results/`). Raw Kelvins CDMs are not on disk.
- **Architecture implemented:** Strategy A (source-separated canonical layer, `sda/esa_adapter.py`, `scripts/run_esa_hybrid.py`, `--data-mode {synthetic,esa,hybrid}` + `--esa-data PATH` in `run_pipeline.py`, `outputs/demo/esa_summary.json` card in `web/app.js` Benchmark tab). Zero invalid row-wise mixing or fabricated labels.
- **Key scientific findings:**
  - Real ESA `low→high` escalation across `Pc = 1e-6`: **`35/1,989` (`1.76%`)** vs synthetic **`0/3,326` (`0.00%`)**; `high→low` clearance comparable (`35.4%` vs `41.9%`).
  - `8.70×` prior shift (`0.80%` train → `6.92%` test): raw Brier `0.0492` → oracle Bayes shift `0.0318` (`−35.4%`); 10-bin ECE `0.0519` → `0.0092` (`−82.3%`).
  - No proven F2 gain at equal alerts (`178`): 95% bootstrap CI `[-0.059, +0.034]`; PR-AUC `0.688` (model) vs `0.665` (rule).
- **Tests passed:** `tests/test_esa_adapter.py` (`3/3`), `tests/test_track_association.py` (`11/11`), `--data-mode esa` & `--data-mode hybrid` exit `0`, Benchmark tab visual check (`PAGE_ERRORS: []`, `overflow: False`).
- **Reports & docs:** `outputs/report/esa_hybrid_evaluation.md`, `docs/ESA_DATA_INTEGRATION.md`, `docs/ESA_DATA_DICTIONARY.md`, `docs/HYBRID_DATA_ARCHITECTURE.md`, `docs/SYNTHETIC_CALIBRATION_METHODOLOGY.md`, `docs/REAL_WORLD_VALIDATION_METHOD.md`.

## Environment & Known Issues
- Windows 11, PowerShell 5.1, `.venv` Python `3.15.2`, `xgboost 3.5.0` (reference baseline at `265ee68` used `3.4.1`, explaining Phase 3 `4.75 → 5.25` FA/d shift), `numpy 2.5.5`, `scipy 1.18.1`.
- Offline Cesium bundle (`web/vendor/cesium/`) present and verified.
- Known issues/limits: `sda/anomaly.py`'s standalone `_track()` still uses oracle IDs; Gaussian-only noise; no post-flag EKF restart; `compare_rules.py` omits `os.makedirs`; missing `favicon.ico` logs one harmless 404; velocity RMSE is not output by `run_pipeline.py`; live `POST /api/anomaly` takes ~8.2–8.7 s on this PC.
