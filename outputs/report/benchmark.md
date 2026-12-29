# Simulated benchmark

2 held-out 24-hour scenarios, ~1273 LEO objects each (trained on 6 other scenarios). All numbers come from simulation with known ground truth.

| System | Alerts / day | False alerts / day | Collisions caught | Dangerous passes caught | Precision |
|---|---:|---:|---:|---:|---:|
| Baseline: catalogue TLE + 5 km rule | 237.0 | 222.0 | 15/16 | 30/33 | 6% |
| Sensor fusion + Pc | 15.5 | 3.5 | 16/16 | 24/33 | 77% |
| Fusion + Pc + LiDAR tasking | 12.5 | 2.0 | 16/16 | 21/33 | 84% |
| Full system (+ AI triage) | 18.5 | 3.0 | 16/16 | 31/33 | 84% |

**Headline:** false alerts cut by 99% (222 -> 3.0 per day, 444 -> 6 total) while catching 16/16 collisions (baseline: 15/16).

## Definitions
- **Collision**: true miss distance under 20 m (the combined hard-body radius). Must be alerted.
- **Dangerous pass**: true miss under 200 m. An alert here is fair, so it never counts as false.
- **False alert**: an alert on a pass whose true miss distance was 200 m or more.
- **Baseline**: catalogue (TLE-quality) orbits propagated with no new observations; alert if predicted miss < 5 km.
- **Fusion + Pc**: radar + optical fused by EKF, alert if probability of collision >= 1e-4.
- **+ LiDAR tasking**: uncertain events trigger laser ranging passes before TCA, then Pc is recomputed.
- **Full system**: Pc >= 1e-4 OR AI triage probability >= threshold.

## Orbit accuracy (demo scenario)
- Position error at t_now: fused 113 m vs catalogue 1308 m (median)
- Position error 24 h ahead: fused 434 m vs catalogue 2451 m (median)
- Filter honesty: 99.6% of objects are within their 3-sigma bound

## Screening speed (demo scenario)
- Brute force would test 2,332,538,268 object pairs over the window; the KD-tree pre-filter tested 435,955 (0.019%).
