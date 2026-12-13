"""Scenario configuration. Every tunable number in the prototype lives here."""
from dataclasses import dataclass, asdict
from typing import Optional


@dataclass
class Config:
    seed: int = 42

    # --- catalogue -------------------------------------------------------
    n_objects: int = 1200          # background objects (synthetic catalogue)
    tle_file: Optional[str] = None # optional real TLE file (3-line or 2-line format)
    n_protected: int = 10          # Indian assets we care most about

    # planted encounters (ground truth we can score against)
    n_collisions: int = 8          # true miss 0 - 15 m      (actual collision courses)
    n_threats: int = 8             # true miss 25 m - 150 m  (dangerous near-misses)
    n_near_decoys: int = 12        # true miss 0.3 - 1.0 km  (close but safe)
    n_far_decoys: int = 45         # true miss 1 - 8 km      (classic TLE false alarms)

    # --- time ------------------------------------------------------------
    epoch: str = "2026-12-14T00:00:00"   # scenario start (UTC)
    dt: float = 30.0                      # integration / screening step [s]
    track_hours: float = 12.0             # sensors observe, filter fuses
    window_hours: float = 24.0            # then we predict this far ahead

    # --- decision rules --------------------------------------------------
    collision_km: float = 0.020     # ground truth: closer than the hard-body radius = collision
    threat_km: float = 0.2          # ground truth: closer than this = dangerous (alert is fair);
                                    # an alert on anything farther is a FALSE ALERT
    baseline_alert_km: float = 5.0  # baseline rule: TLE miss distance < 5 km => alert
    screen_km: float = 10.0         # screening volume for candidate pairs
    hbr_km: float = 0.020           # combined hard-body radius (20 m)
    pc_alert: float = 1e-4          # standard maneuver-planning Pc threshold
    pc_task_low: float = 1e-8       # Pc in [pc_task_low, pc_alert) => "uncertain"
    task_sigma_km: float = 0.3      # or: close (<2 km) but sigma > this => uncertain
    lidar_budget: int = 60          # max objects LiDAR can re-observe in the window
    min_task_lead_min: float = 30.0 # LiDAR pass must end this long before TCA

    def to_dict(self):
        return asdict(self)
