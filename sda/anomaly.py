"""Early anomaly detection: notice that an object has manoeuvred, from its tracking data alone.

Each EKF update compares a measurement with the prediction. NIS = d' S^-1 d / dof is about 1 while an object
coasts. After an unannounced burn the predictions go wrong and NIS climbs. We flag an object when the mean
of its last WINDOW values passes THRESHOLD.

    python -m sda.anomaly             # evaluation table, written to outputs/report/anomaly.json and .md
Limits: measurements are already matched to the right object, and all sensor noise is Gaussian.
The filter is not re-started after a flag: the object's old orbit should be treated as invalid until it is re-tracked.
"""
import json
import os
import numpy as np

from .config import Config
from . import dynamics as dyn, catalog, sensors, fusion

WINDOW, THRESHOLD = 8, 4.0
SETTLE_H = 3.0                      # ignore flags while the filter is still settling


def _track(P_true, meas, x0, B_cat, dt):
    """Run the EKF over all steps. Returns NIS history, flag step per object and position error [km]."""
    n, K = len(x0), P_true.shape[0] - 1
    x, P = x0.copy(), fusion.initial_covariance(x0)
    q = fusion.process_q(B_cat, x)
    hist = [[] for _ in range(n)]
    flag = {}
    err = np.zeros((K + 1, n))
    for k in range(K + 1):
        for idx, z, R, site in meas.get(k, []):
            d = z - x[idx, :3]
            S = P[idx][:, :3, :3] + R
            nis = np.einsum("mi,mij,mj->m", d, np.linalg.inv(S), d) / (2 if "OPT" in site else 3)
            fusion._update(x, P, idx, z, R)
            for i, v in zip(idx, nis):
                i = int(i)
                hist[i].append((k, float(v)))
                if len(hist[i]) >= WINDOW and k * dt / 3600 > SETTLE_H and i not in flag \
                        and np.mean([h[1] for h in hist[i][-WINDOW:]]) > THRESHOLD:
                    flag[i] = k
        err[k] = np.linalg.norm(x[:, :3] - P_true[k], axis=1)
        if k < K:
            x, P = fusion._step(x, P, B_cat, q, dt)
    return hist, flag, err


def simulate(burns, n=60, seed=7, hours=24, burn_hour=12):
    """burns: list of (dv in m/s, 'along' | 'cross' | 'radial'), one per manoeuvring payload."""
    cfg = Config(seed=seed, n_objects=n)
    rng = np.random.default_rng(seed)
    cat = catalog.generate_synthetic(cfg, rng)
    dt, K, kb = cfg.dt, int(hours * 120), int(burn_hour * 120)
    n, B = len(cat["names"]), cat["B"]
    jd0 = dyn.julian_date(catalog.parse_epoch(cfg.epoch))
    ph = rng.uniform(0, 2 * np.pi)
    dens = lambda t: 1 + 0.15 * np.sin(2 * np.pi * t / 86400 + ph)
    p1, v1 = dyn.propagate(cat["state0"], B, kb, dt, dens)
    s = np.c_[p1[-1], v1[-1]]
    pay = np.where(np.array(cat["types"]) == "PAYLOAD")[0]
    who = rng.choice(pay, len(burns), replace=False)
    basis = dict(zip(("radial", "along", "cross"), dyn.ric_basis(s[:, :3], s[:, 3:6])))
    for i, (dv, way) in zip(who, burns):
        s[i, 3:6] += basis[way][i] * dv / 1000
    p2, _ = dyn.propagate(s, B, K - kb, dt, dens, t_start=kb * dt)
    truth = np.vstack([p1, p2[1:]])
    meas, _ = sensors.tracking_measurements(truth, K, dt, jd0, cat["types"], rng)
    xc = cat["state0"] + fusion.catalogue_errors(cat["state0"], rng)
    B_cat = B * np.clip(1 + rng.normal(0, 0.3, n), 0.4, 2.5)
    x0 = np.c_[xc, np.zeros(n)]
    out = dict(cat=cat, who=[int(i) for i in who], burn_step=kb, dt=dt, n=n)
    out["hist"], out["flag"], out["err"] = _track(truth, meas, x0, B_cat, dt)
    return out


def demo(dv=0.5, direction="along", seed=None):
    """One live scenario for the dashboard: a single payload burns at hour 12 among 60 objects."""
    seed = int(np.random.default_rng().integers(1, 10**6)) if seed is None else int(seed)
    r = simulate([(dv, direction)], seed=seed)
    i, h = r["who"][0], r["dt"] / 3600
    steps = np.array([a[0] for a in r["hist"][i]]); vals = np.array([a[1] for a in r["hist"][i]])
    roll = [[round(float(steps[j]) * h, 3), round(float(vals[j - WINDOW + 1:j + 1].mean()), 3)] for j in range(WINDOW - 1, len(vals))]
    f = r["flag"].get(i)
    early = f is not None and f < r["burn_step"]
    return dict(name=r["cat"]["names"][i], seed=seed, n_objects=r["n"], dv=dv, direction=direction, threshold=THRESHOLD,
                settle_h=SETTLE_H, burn_h=r["burn_step"] * h, flag_h=None if f is None else round(f * h, 2),
                detected=bool(f is not None and not early),
                delay_h=None if f is None or early else round((f - r["burn_step"]) * h, 2),
                false_flags=sum(1 for o in r["flag"] if o != i) + int(early), series=roll,
                err_before_m=float(1000 * r["err"][r["burn_step"], i]), err_end_m=float(1000 * r["err"][-1, i]))


def evaluate(seeds=(201, 202, 203)):
    sizes, ways = (0.1, 0.5, 1.0), ("along", "cross", "radial")
    burns = [(d, w) for d in sizes for w in ways for _ in range(6)]
    rows = {(d, w): [] for d in sizes for w in ways}
    false = total = 0
    for sd in seeds:
        r = simulate(burns, n=400, seed=sd)
        who = dict(zip(r["who"], burns))
        for o, f in r["flag"].items():
            false += o not in who or f < r["burn_step"]
        total += r["n"]
        for o, b in who.items():
            f = r["flag"].get(o)
            rows[b].append((f - r["burn_step"]) * r["dt"] / 3600 if f is not None and f >= r["burn_step"] else None)
        print(f"  seed {sd} done", flush=True)
    tab = [dict(dv=d, direction=w, burns=len(v), detected=sum(x is not None for x in v),
                median_delay_h=float(np.median([x for x in v if x is not None])) if any(x is not None for x in v) else None)
           for (d, w), v in rows.items()]
    return dict(rows=tab, false_flags=int(false), object_days=int(total), seeds=list(seeds), window=WINDOW, threshold=THRESHOLD)


if __name__ == "__main__":
    res = evaluate()
    rep = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "outputs", "report")
    os.makedirs(rep, exist_ok=True)
    json.dump(res, open(os.path.join(rep, "anomaly.json"), "w"), indent=1)
    L = ["# Manoeuvre detection (simulated)", "", "| Burn | Direction | Detected within 12 h | Median delay |", "|---|---|---:|---:|"]
    for t in res["rows"]:
        L.append(f"| {t['dv']} m/s | {t['direction']} | {t['detected']}/{t['burns']} | "
                 f"{'-' if t['median_delay_h'] is None else format(t['median_delay_h'], '.1f') + ' h'} |")
    L += ["", f"False flags: {res['false_flags']} in {res['object_days']} objects tracked for 24 h each."]
    open(os.path.join(rep, "anomaly.md"), "w").write("\n".join(L) + "\n")
    print("\n".join(L))
