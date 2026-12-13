# Simulated benchmark

4 held-out 24-hour scenarios, ~1273 LEO objects each (trained on 6 other scenarios). All numbers come from simulation with known ground truth.

| System | Alerts / day | False alerts / day | Collisions caught | Dangerous passes caught | Precision |
|---|---:|---:|---:|---:|---:|
| Baseline: catalogue TLE + 5 km rule | 242.2 | 226.5 | 31/32 | 63/66 | 7% |
| Sensor fusion + Pc | 16.8 | 2.5 | 32/32 | 57/66 | 85% |
| Fusion + Pc + LiDAR tasking | 12.8 | 0.5 | 32/32 | 49/66 | 96% |
| Full system (+ AI triage) | 21.2 | 4.8 | 32/32 | 66/66 | 78% |

**Headline:** false alerts cut by 98% (226 -> 4.8 per day) while catching 32/32 collisions (baseline: 31/32).

## Definitions
- **Collision**: true miss distance under 20 m (the combined hard-body radius). Must be alerted.
- **Dangerous pass**: true miss under 200 m. An alert here is fair, so it never counts as false.
- **False alert**: an alert on a pass whose true miss distance was 200 m or more.
- **Baseline**: catalogue (TLE-quality) orbits propagated with no new observations; alert if predicted miss < 5 km.
- **Fusion + Pc**: radar + optical fused by EKF, alert if probability of collision >= 1e-4.
- **+ LiDAR tasking**: uncertain events trigger laser ranging passes before TCA, then Pc is recomputed.
- **Full system**: Pc >= 1e-4 OR AI triage probability >= threshold.

## Orbit accuracy (demo scenario)
- Position error at t_now: fused 109 m vs catalogue 1308 m (median)
- Position error 24 h ahead: fused 440 m vs catalogue 2451 m (median)
- Filter honesty: 99.6% of objects are within their 3-sigma bound

## Screening speed (demo scenario)
- Brute force would test 2,332,538,268 object pairs over the window; the KD-tree pre-filter tested 435,980 (0.019%).
