"""Conjunction screening with a KD-tree pre-filter.

Checking every pair is O(N^2) per time step. Instead, at each step we build a KD-tree and only ask
for pairs inside a coarse radius (screen distance + the farthest two objects can close in half a
step). Each surviving pair gets an exact linear-motion time of closest approach (TCA).
"""
import numpy as np
from scipy.spatial import cKDTree

V_REL_MAX = 15.6   # km/s, head-on LEO


def screen(pos, vel, dt, screen_km, k_offset=0):
    """pos/vel (K,N,3). Returns structured events: i, j, step, tau (s from step), miss_km, rel_speed."""
    coarse = screen_km + V_REL_MAX * dt / 2
    rows = []
    n_pairs_checked = 0
    for k in range(pos.shape[0]):
        pairs = cKDTree(pos[k]).query_pairs(coarse, output_type="ndarray")
        if len(pairs) == 0:
            continue
        n_pairs_checked += len(pairs)
        i, j = pairs[:, 0], pairs[:, 1]
        dr = pos[k, j] - pos[k, i]
        dv = vel[k, j] - vel[k, i]
        vv = np.sum(dv * dv, 1)
        tau = -np.sum(dr * dv, 1) / np.maximum(vv, 1e-12)
        own = np.abs(tau) <= dt / 2 + 1e-9
        if k == 0:
            own |= tau < 0
        if k == pos.shape[0] - 1:
            own |= tau > 0
        tau = np.clip(tau, -dt / 2, dt / 2)
        miss = np.linalg.norm(dr + dv * tau[:, None], axis=1)
        keep = own & (miss < screen_km)
        if keep.any():
            rows.append(np.c_[i[keep], j[keep], np.full(keep.sum(), k + k_offset), tau[keep],
                              miss[keep], np.sqrt(vv[keep])])
    n = pos.shape[1]
    stats = dict(n_objects=n, brute_force_pairs=int(pos.shape[0] * n * (n - 1) / 2),
                 kdtree_pairs=int(n_pairs_checked))
    if not rows:
        return np.zeros(0, dtype=EVENT_DTYPE), stats
    a = np.vstack(rows)
    ev = np.zeros(len(a), dtype=EVENT_DTYPE)
    ev["i"], ev["j"] = a[:, 0].astype(int), a[:, 1].astype(int)
    ev["step"], ev["tau"], ev["miss_km"], ev["rel_speed"] = a[:, 2].astype(int), a[:, 3], a[:, 4], a[:, 5]
    return dedupe(ev, dt), stats


EVENT_DTYPE = [("i", int), ("j", int), ("step", int), ("tau", float), ("miss_km", float), ("rel_speed", float)]


def dedupe(ev, dt, gap_s=300):
    """Keep one event per pair per close-approach (closest sample wins)."""
    if len(ev) == 0:
        return ev
    t = ev["step"] * dt + ev["tau"]
    order = np.lexsort((t, ev["j"], ev["i"]))
    ev, t = ev[order], t[order]
    keep = np.ones(len(ev), bool)
    start = 0
    for m in range(1, len(ev) + 1):
        if m == len(ev) or ev["i"][m] != ev["i"][start] or ev["j"][m] != ev["j"][start] or t[m] - t[m - 1] > gap_s:
            grp = np.arange(start, m)
            best = grp[np.argmin(ev["miss_km"][grp])]
            keep[grp] = False
            keep[best] = True
            start = m
    return ev[keep]


def match(events, truth_events, dt, tol_s=600):
    """For each event, the true miss distance of the same pair's nearest-in-time truth event
    (99 km if the truth screen found nothing within the screening volume)."""
    lookup = {}
    for e in truth_events:
        lookup.setdefault((e["i"], e["j"]), []).append((e["step"] * dt + e["tau"], e["miss_km"]))
    out = np.full(len(events), 99.0)
    for m, e in enumerate(events):
        cands = lookup.get((e["i"], e["j"]))
        if not cands:
            continue
        t = e["step"] * dt + e["tau"]
        best = min(cands, key=lambda c: abs(c[0] - t))
        if abs(best[0] - t) <= tol_s:
            out[m] = best[1]
    return out
