# Demo Script, Judge Q&A & Backup Protocol — CodeRed_Doomsday (Person 1)

*(Prepared from verified Phase 2–3 runs on branch `final-branch`, commit base `77a4d1d`.)*

## 1. Core One-Line Explanation (Verbatim)

> "The filter predicts where each satellite should be. If new measurements keep disagreeing by more than expected, we flag it."

## 2. 60–90 Second Demo Walkthrough

1. **Open the Anomalies tab** on the offline dashboard (`http://localhost:8000` — or `http://127.0.0.1:8001` if `8000` is occupied). Mention that the 3-D globe runs from the bundled offline Cesium copy (`window.__cesiumSource = "offline bundle"`), with zero cloud dependency.
2. **State the core sentence verbatim:** *"The filter predicts where each satellite should be. If new measurements keep disagreeing by more than expected, we flag it."*
3. **Run `0.5 m/s` · `Along track` → Click `Inject manoeuvre`** (~8–9 s on this machine under Python 3.15.2):
   - Point to the **blue dots**: rolling mean of the last `WINDOW = 8` Normalized Innovation Squared (`NIS = d^T S^-1 d / dof`) values. Normal coasting sits around `~1`; dots clipped at the top edge are off the scale (`>= max(10, threshold * 2) = 10`). Gaps along the axis mean no Indian sensor could see the satellite at that time.
   - Point to the **yellow dashed line (`Flag level = 4`)**: when the rolling mean crosses `4.0` after the 3-hour filter settling period (`SETTLE_H = 3.0 h`), the object is flagged.
   - Point to the **vertical dashed line (`Burn`)** at `12 h` and the **red dot** where the flag triggers.
   - Read out the **position-error growth** below the chart (e.g., in our live run seed `488548`, `PAYLOAD-0052` flagged `1.74 h` after burn; in seed `657609`, `PAYLOAD-0035` flagged `9.3 h` after burn and old-orbit error grew from `90 m` to `22.9 km`).
4. **Switch to `No burn (control)` (`0 m/s`) → Click `Inject manoeuvre`**:
   - Show `"No burn, no flag. Correct."` and `False flags on the other 59 objects: 0` (e.g., seed `47024`). Notice the blue dots stay down near `~1`, with no vertical `Burn` line and no red dot.
5. **Point to the pre-loaded benchmark table at the bottom of the Anomalies tab**:
   - Measured over `162` simulated burns across `1,200` object-days (seeds `[201, 202, 203]`, `400` objects/seed, `24 h` each): `0` false flags.
   - `0.5 m/s` and `1.0 m/s` burns are caught in `16–18/18` cases across every direction.
   - Be upfront about the known weakness: tiny `0.1 m/s` **cross-track (sideways)** burns are mostly missed (`1/18`), and `0.1 m/s` **radial** is caught `6/18`.

## 3. Concise Judge-Facing Q&A

1. **What problem does the detector solve?**
   It detects unannounced satellite manoeuvres directly from tracking observations without waiting for an operator bulletin or external catalogue update. Once a satellite burns, its old orbit prediction is invalid and conjunction screening against it can no longer be trusted.
2. **How is it different from a simple miss-distance or position-jump threshold?**
   Raw residual thresholds break across heterogeneous sensors because a radar range error (`30 m`) is tiny compared to its angular error (`0.02°` ≈ `350 m` at `1,000 km` range), and optical telescopes give angles only (`2 arcsec` ≈ `10 m` cross-LOS, unknown range). Dividing by the combined innovation covariance `S = P + R` puts every sensor on a common statistical scale.
3. **What is NIS?**
   Normalized Innovation Squared: `NIS = d^T S^-1 d / dof`, where `d = z - x_pred` is measurement minus prediction, `S = P_pos + R` is the expected residual covariance, and `dof = 2` for angles-only optical (`"OPT"` in site name) or `3` for radar/LiDAR. When the filter model is consistent and the object is coasting, `E[NIS] ≈ 1` (statistical expectation under Gaussian assumptions).
4. **Why use an EKF (and a window of 8)?**
   An Extended Kalman Filter propagates nonlinear two-body + J2 + drag dynamics and tracks both position/velocity uncertainty and a drag correction factor (`beta`). Averaging over the last `8` measurements (`WINDOW = 8`) rejects single noisy spikes so random noise doesn't trigger false alarms (`0` false flags across `1,200` object-days).
5. **What determines detection delay?**
   Three factors: (a) **sensor visibility gaps** (only 2 radars + 2 optical telescopes on Indian soil; optical requires night at the site and a sunlit satellite, `1 frame/min`), (b) **burn size and direction** (larger burns diverge faster), and (c) the `WINDOW = 8` averaging window plus `SETTLE_H = 3.0 h` ignore period. That is why a single random live click can flag in `~0.2–2 h` or lag up to `~9 h` (like seed `657609`).
6. **Why are tiny sideways (`0.1 m/s` cross-track) burns mostly missed?**
   From the repo's LEO shells (`~550–860 km`, mean motion `n ≈ 0.00103–0.00110 rad/s` in `sda/catalog.py` & `sda/dynamics.py`) and sensor noise (`sda/sensors.py`):
   - `0.1 m/s` **along-track** changes orbital energy and causes secular in-track drift (`~3 * dv * t ≈ 1.08 km` in `1 h`, `4.32 km` in `4 h`), easily exceeding radar angular noise (`350–700 m` at `1,000–2,000 km`). Result: **`17/18`**.
   - `0.1 m/s` **cross-track** only tilts the plane with no secular drift — sinusoidal amplitude `dv / n ≈ 91–98 m`, buried under radar angular noise unless caught by nighttime optical (`10–20 m` cross-LOS). Result: **`1/18`**.
   - `0.1 m/s` **radial** oscillates with zero secular drift in linear CW, `~91–98 m` radial and `~183–195 m` in-track (`2 ×` cross-track). Result: **`6/18`**. Its `1.3 h` median delay reflects **only those 6 detected cases** (small-sample survivorship bias — not evidence that weaker radial burns are universally faster to catch).
7. **What does the AI triage model buy over simple conjunction rules?**
   On the 4 held-out test scenarios (seeds `42–45`, `~1,273` objects each, `66` dangerous passes `< 200 m`, `32` collisions `< 20 m`):
   - `Pc >= 1e-4 only` (with LiDAR tasking): `49/66` dangerous passes, `32/32` collisions, **`0.50` false alerts/day**.
   - `Pc >= 1e-4 or miss < 0.8 km` (cut-off tuned on training seeds `1–6`): `66/66` dangerous passes, `32/32` collisions, **`13.00` false alerts/day**.
   - `Pc >= 1e-4 or AI`: `66/66` dangerous passes, `32/32` collisions, **`5.25` false alerts/day** in our fresh reproduction (`XGBoost 3.5.0`, threshold `0.04`) — vs **`4.75` false alerts/day** in the committed reference baseline (`XGBoost 3.4.1`, threshold `0.05`). Either way, AI cuts false alerts by ~60–63% versus the tuned miss-distance rule while keeping `66/66` dangerous passes and `32/32` collisions caught (and ~98% fewer false alerts than the `TLE + 5 km` baseline's `226.5/day`).
8. **What are the detector's limitations?**
   (a) The standalone anomaly detector (`sda/anomaly.py`'s `_track()` loop) still uses oracle object IDs, while the main tracking pipeline (`sda/fusion.py`) now runs ID-blind Mahalanobis + Hungarian association (Phase 5 merged at `f02d995`: `100.00%` accuracy, `0` swaps across `583,780` shuffled measurements, `5.00` FA/day on `full`), (b) Gaussian-only sensor noise (no heavy tails, clutter, or bias), and (c) no automatic EKF restart after a flag (the old orbit stays invalid until re-tracked).
9. **What assumptions are built into the simulation?**
   Two-body + J2 + exponential drag with unmodelled `±15%` sinusoidal density swing; ballistic-coefficient catalogue error `N(0, 0.3)` clipped to `[0.4, 2.5]`; simulated Indian sensor network (2 radars, 2 optical, 2 tasked LiDARs); `dt = 30 s`; `12 h` tracking + `24 h` prediction window for conjunction screening; `24 h` tracking with burn at `12 h` for anomaly detection.
10. **What is the next engineering improvement?**
    First, reliable ID-blind multi-object track association (replacing oracle IDs — tested in Phase 5); second, automatic EKF re-initialization / manoeuvre-mode switching (e.g., IMM filter) once a burn is flagged; third, non-Gaussian/clutter sensor models and real CelesTrak/NETRA validation.

## 4. Verified Live-Demo Backup Seeds & Recording Protocol

Because live clicks sample a random seed, an individual run can flag hours after the burn (like seed `657609`, `9.3 h`) or occasionally miss a burn within `12 h`. Keep a short backup screen recording saved locally (recommended path: `outputs/report/evidence/backup_demo.mp4` — **manual user recording step**).

### Verified Deterministic Seeds (From Phase 2 Actual Runs)
*(Always label seeded replays honestly as deterministic demonstrations, never as unseeded random clicks.)*

| Scenario | Command / Parameters | Object | Seed | Observed Result |
|---|---|---|---|---|
| **A — Clear burn flag (fast)** | `anomaly.demo(dv=0.5, direction="along", seed=488548)` | `PAYLOAD-0052` | `488548` | Flagged **`1.74 h`** after burn, `0` false flags, error `107 m → 409 m` (`8.7 s` runtime) |
| **A-alt — Dramatic error growth** | `anomaly.demo(dv=0.5, direction="along", seed=657609)` | `PAYLOAD-0035` | `657609` | Flagged **`9.3 h`** after burn, `0` false flags, error `90 m → 22.9 km` (UI screenshot captured) |
| **A-cross — Cross-track demo** | `anomaly.demo(dv=0.5, direction="cross", seed=584914)` | `IND-EO-06` | `584914` | Flagged **`0.15 h`** after burn, `0` false flags, error `199 m → 337 m` (`8.2 s` runtime) |
| **B — No-burn control** | `anomaly.demo(dv=0.0, direction="along", seed=47024)` | (control) | `47024` | `"No burn, no flag. Correct."`, `0` false flags (UI screenshot captured) |

### Manual Backup Recording Checklist
- [ ] Start `python server.py` and confirm `http://localhost:8000` loads cleanly (check offline globe + all 5 tabs).
- [ ] Open the **Anomalies** tab and confirm the 9-row benchmark table appears at the bottom (`162` burns, `0` false flags in `1,200` object-days).
- [ ] Record a run with `0.5 m/s` · `Along track` showing a clear flag, red dot, yellow dashed threshold, burn line, seed number, and growing position error. (Note: under Python 3.15.2, wait ~8–9 s after clicking **Inject manoeuvre**.)
- [ ] Record a run with `No burn (control)` showing `"No burn, no flag. Correct."` and `0` false flags.
- [ ] Save video locally (e.g., `outputs/report/evidence/backup_demo.mp4` via Windows `Win+G` Xbox Game Bar or OBS) and test playback offline before the demo.
