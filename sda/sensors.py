"""Ground sensor network (all on Indian soil) and measurement simulation.

Every sensor produces a 3-D position measurement whose noise is shaped like the real sensor:
  radar   : good range (30 m), poor angles (0.02 deg)  -> long thin error cigar across the line of sight
  optical : excellent angles (2 arcsec), no range       -> modelled as huge range variance
  LiDAR   : laser ranging, 1 m range + 1 arcsec angles  -> metre-level, only when tasked
"""
import numpy as np
from . import dynamics as dyn

SITES = [
    dict(name="RADAR-EAST",   kind="radar",   lat=13.72, lon=80.23, alt=0.01, min_el=10, max_range=2500,
         sig_r=0.030, sig_ang=3.5e-4, pd_payload=0.97, pd_debris=0.80),
    dict(name="RADAR-NORTH",  kind="radar",   lat=28.60, lon=77.20, alt=0.22, min_el=10, max_range=2500,
         sig_r=0.030, sig_ang=3.5e-4, pd_payload=0.97, pd_debris=0.80),
    dict(name="OPTICAL-HANLE", kind="optical", lat=32.78, lon=78.96, alt=4.50, min_el=20, max_range=3000,
         sig_r=100.0, sig_ang=1.0e-5, pd_payload=0.80, pd_debris=0.60),
    dict(name="OPTICAL-ABU",  kind="optical", lat=24.65, lon=72.78, alt=1.70, min_el=20, max_range=3000,
         sig_r=100.0, sig_ang=1.0e-5, pd_payload=0.80, pd_debris=0.60),
    dict(name="LIDAR-SOUTH",  kind="lidar",   lat=13.03, lon=77.57, alt=0.92, min_el=20, max_range=2000,
         sig_r=0.001, sig_ang=5.0e-6, pd_payload=0.95, pd_debris=0.90),
    dict(name="LIDAR-NORTH",  kind="lidar",   lat=32.78, lon=78.96, alt=4.50, min_el=20, max_range=2000,
         sig_r=0.001, sig_ang=5.0e-6, pd_payload=0.95, pd_debris=0.90),
]
for _s in SITES:
    _s["ecef"] = dyn.geodetic_to_ecef(_s["lat"], _s["lon"], _s["alt"])


def site_index(kind):
    return [i for i, s in enumerate(SITES) if s["kind"] == kind]


def los_frame(los_unit):
    """Orthonormal frame [u, e1, e2] with u along line of sight. los_unit (M,3) -> (M,3,3) columns."""
    ref = np.where(np.abs(los_unit[:, 2:3]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
    e1 = np.cross(los_unit, ref)
    e1 /= np.linalg.norm(e1, axis=1, keepdims=True)
    e2 = np.cross(los_unit, e1)
    return np.stack([los_unit, e1, e2], axis=-1)


def visibility(r_eci, site, theta, sun_u=None):
    """Return (visible mask, range, los_unit) for positions r_eci (N,3) at GMST theta."""
    site_eci = dyn.ecef_to_eci(site["ecef"], theta)
    up = site_eci / np.linalg.norm(site_eci)
    los = r_eci - site_eci
    rng_ = np.linalg.norm(los, axis=1)
    u = los / rng_[:, None]
    el = np.degrees(np.arcsin(np.clip(u @ up, -1, 1)))
    vis = (el >= site["min_el"]) & (rng_ <= site["max_range"])
    if site["kind"] == "optical" and sun_u is not None:
        site_dark = np.degrees(np.arcsin(np.clip(up @ sun_u, -1, 1))) < -12
        proj = r_eci @ sun_u
        sunlit = (proj > 0) | (np.linalg.norm(r_eci - proj[:, None] * sun_u, axis=1) > dyn.RE)
        vis &= site_dark & sunlit
    return vis, rng_, u


def make_measurements(r_true, site, rng_, u, rng):
    """Noisy position measurement + its covariance in ECI for each visible object."""
    E = los_frame(u)                                          # (M,3,3)
    sig = np.stack([np.full(len(rng_), site["sig_r"]),
                    site["sig_ang"] * rng_, site["sig_ang"] * rng_], axis=1)  # (M,3)
    noise_los = rng.normal(size=sig.shape) * sig
    if site["kind"] == "optical":
        # angles-only sensor: the filter is told range is unknown (huge variance) but we do not
        # inject a random range, so no range error leaks into the well-measured angular directions
        noise_los[:, 0] = 0.0
    z = r_true + np.einsum("mij,mj->mi", E, noise_los)
    R = np.einsum("mij,mj,mkj->mik", E, sig**2, E)
    return z, R


def tracking_measurements(truth_pos, k_track, dt_s, jd0, types, rng):
    """Simulate radar + optical observations during the tracking period.
    Returns dict step -> list of (obj_idx array, z (M,3), R (M,3,3), site_name)."""
    is_deb = np.array([t != "PAYLOAD" for t in types])
    meas, counts = {}, {s["name"]: 0 for s in SITES}
    for k in range(k_track + 1):
        jd = jd0 + k * dt_s / 86400
        theta = dyn.gmst(jd)
        sun_u = dyn.sun_unit_eci(jd)
        r = truth_pos[k]
        for site in SITES:
            if site["kind"] == "lidar":
                continue
            vis, rg, u = visibility(r, site, theta, sun_u)
            pd = np.where(is_deb, site["pd_debris"], site["pd_payload"])
            vis &= rng.random(len(vis)) < pd
            if site["kind"] == "optical":
                vis &= (k % 2 == 0)        # optical: one frame per minute
            idx = np.where(vis)[0]
            if len(idx) == 0:
                continue
            z, R = make_measurements(r[idx], site, rg[idx], u[idx], rng)
            meas.setdefault(k, []).append((idx, z, R, site["name"]))
            counts[site["name"]] += len(idx)
    return meas, counts
