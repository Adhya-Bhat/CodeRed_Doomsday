# Scientific Data Provenance — Never Pool Across Domains

Every quantitative metric shown in `CodeRed_Doomsday_WebExperience` carries its exact origin, branch, epoch, and denominator:

## 1. Public README Snapshot (Published Baseline — `XGBoost 3.4.1`, `2026-12-14` epoch)
- Source: `CodeRed_Doomsday/README.md`
- `TLE + 5 km`: `242` alerts/day · `226.5` false alerts/day · `31/32` collisions caught
- `Full system`: `21` alerts/day · `4.8` false alerts/day · `32/32` collisions caught (`~98%` cut)
- Orbit error median: `~109 m` fused vs `~1.3 km` catalogue · `99.6%` within `3σ`

## 2. Active Verified Simulation Snapshot (`main` @ `3552530`, `2026-12-28` epoch, `XGBoost 3.5.0`)
- Source: `public/data/{meta,events,baseline,benchmark}.json` + `scene.czml` (copied unmodified from `CodeRed_Doomsday/outputs/demo/`)
- **Demo scenario (seed `42`):** `1,273` LEO objects (`478` payloads, `677` debris, `118` rocket bodies, `10` `IND-*` assets), `864` screened events, `42` uncertain → `52` objects re-observed by LiDAR.
  - Baseline `TLE + 5 km`: `240` alerts (`225` FA, `7/8` collisions)
  - Full system (`Pc >= 1e-4` or AI `>= 0.19`): `19` alerts (`3` FA, `8/8` collisions, `16/17` `<200 m`) = **`99%` fewer false alerts** (`1 − 3/225`)
  - Median pos error at `t_now`: `113 m` fused vs `1,308 m` cat; `24 h`: `434 m` vs `2,451 m`; `99.6%` inside `3σ`
  - KD-tree screening: `435,955 / 2,332,538,268` pairs (`0.019%`, `99.981%` pruned)
- **4 held-out days (seeds `42–45`, `32` collisions, `66` dangerous `<200 m`):**
  - `TLE + 5 km`: `242.2` al/d · `226.5` FA/d · `31/32` col · `63/66` dng · `7%` prec
  - `Fusion + Pc`: `15.5` al/d · `2.5` FA/d · `32/32` col · `52/66` dng · `84%` prec
  - `+ LiDAR tasking`: `12.8` al/d · `1.2` FA/d · `32/32` col · `46/66` dng · `90%` prec
  - `Full (+ AI)`: `18.0` al/d · `2.0` FA/d (`99%` cut) · `32/32` col · `64/66` dng · `89%` prec

## 3. Manoeuvre Anomaly Benchmark (`sda/anomaly.py`, seeds `[201, 202, 203]`)
- Source: `public/data/anomaly.json` (`1,200` object-days, `162` burns, `WINDOW=8`, `THRESHOLD=4.0`, `SETTLE_H=3.0`)
- Detected within 12 h: `0.5–1.0 m/s` = `103/108`; `0.1 m/s along` = `18/18`; `0.1 m/s cross` = `0/18` (radar SNR limit); false flags = `1 / 1,200` object-days.

## 4. ID-Blind Track Association (`feat/track-association` @ `8e45fff`, merged to `main`)
- `583,716 / 583,716` (`100.00%`) correct matches, `0` identity swaps, `64` gated out (`0.0110%`) across `10` scenarios (`583,780` shuffled measurements).
- Note: `sda/anomaly.py`'s standalone `_track()` still uses oracle object IDs.

## 5. Real-World External Check (`Person4_ESA/`, `doi:10.5281/zenodo.4463683`, CC BY 4.0)
- **Strictly separate domain — NEVER pooled with synthetic `<200 m` metrics.**
- Raw CDMs are **not** bundled; only `model.json` and `2,167` held-out prediction rows (`150` ended `log10(Pc) >= -6`, `>= 2 d` before TCA).
- `Pc >= 1e-6` rule: `178` alerts, `115/150` caught, `63` FA, `65%` prec, `F2 = 0.739`
- `XGB (thr=0.08)`: `135` alerts, `98/150` caught, `37` FA, `73%` prec, `F2 = 0.667`
- `XGB (top-178)`: `178` alerts, `113/150` caught, `65` FA, `63%` prec, `F2 = 0.726` (bootstrap 95% CI `[-0.059, +0.034]`)
- `PR-AUC`: `0.688` model vs `0.665` rule · `8.70×` prior shift (`0.80%` train → `6.92%` test) · Brier `0.0492 → 0.0318` (oracle Bayes shift diagnostic) · Low→high escalation `1.76%` ESA vs `0.00%` synthetic.
