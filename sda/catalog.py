"""Space-object catalogue: synthetic LEO population, optional real-TLE loader, planted encounters."""
import datetime as dt
import numpy as np

from . import dynamics as dyn

TYPE_PAYLOAD, TYPE_DEBRIS, TYPE_RB = "PAYLOAD", "DEBRIS", "ROCKET BODY"


def _pick(rng, options, probs, n):
    idx = rng.choice(len(options), size=n, p=np.array(probs) / np.sum(probs))
    return np.array(options, dtype=object)[idx], idx


def generate_synthetic(cfg, rng):
    """Synthetic LEO catalogue shaped like the real one: crowded shells near 550 km (mega-constellations)
    and 750-850 km (old debris belt), with realistic inclination families."""
    n = cfg.n_objects
    types, _ = _pick(rng, [TYPE_PAYLOAD, TYPE_DEBRIS, TYPE_RB], [0.40, 0.50, 0.10], n)

    shell = rng.choice(4, size=n, p=[0.35, 0.30, 0.15, 0.20])
    alt = np.where(shell == 0, rng.normal(550, 25, n),
          np.where(shell == 1, rng.normal(780, 40, n),
          np.where(shell == 2, rng.normal(860, 30, n), rng.uniform(450, 1100, n))))
    alt = np.clip(alt, 430, 1200)

    inc = np.empty(n)
    pay = types == TYPE_PAYLOAD
    fam_p = rng.choice(5, size=n, p=[0.35, 0.35, 0.10, 0.10, 0.10])
    fam_d = rng.choice(5, size=n, p=[0.40, 0.15, 0.15, 0.10, 0.20])
    inc_p = np.select([fam_p == 0, fam_p == 1, fam_p == 2, fam_p == 3],
                      [53.0, 97.6, 86.4, 70.0], rng.uniform(30, 100, n))
    inc_d = np.select([fam_d == 0, fam_d == 1, fam_d == 2, fam_d == 3],
                      [98.5, 74.0, 82.5, 86.4], rng.uniform(30, 110, n))
    inc = np.where(pay, inc_p, inc_d) + rng.normal(0, 0.3, n)

    a = dyn.RE + alt
    emax = np.where(pay, 0.002, 0.02)
    e = rng.uniform(0, 1, n) * emax
    e = np.minimum(e, np.maximum(0, 1 - (dyn.RE + 420) / a))   # keep perigee > 420 km

    states = dyn.kep_to_cart(a, e, np.deg2rad(inc), rng.uniform(0, 2 * np.pi, n),
                             rng.uniform(0, 2 * np.pi, n), rng.uniform(0, 2 * np.pi, n))

    B = np.where(pay, np.exp(rng.uniform(np.log(0.005), np.log(0.02), n)),
        np.where(types == TYPE_RB, rng.uniform(0.005, 0.015, n),
                 np.exp(rng.uniform(np.log(0.01), np.log(0.2), n))))

    names = []
    for k, t in enumerate(types):
        if t == TYPE_PAYLOAD:
            names.append(f"PAYLOAD-{k:04d}")
        elif t == TYPE_RB:
            names.append(f"R/B-{k:04d}")
        else:
            names.append(f"DEB-{k:05d}")
    protected = np.zeros(n, bool)

    # Protected Indian assets: sun-synchronous EO satellites and a couple of LEO comms sats
    pay_idx = np.where(pay)[0]
    prot = rng.choice(pay_idx, size=min(cfg.n_protected, len(pay_idx)), replace=False)
    for j, k in enumerate(prot):
        names[k] = f"IND-EO-{j + 1:02d}" if j < cfg.n_protected - 3 else f"IND-COM-{j - cfg.n_protected + 4:02d}"
        protected[k] = True
        # put EO sats in SSO at 500-700 km so they sit in crowded space
        if names[k].startswith("IND-EO"):
            a_k = dyn.RE + rng.uniform(500, 700)
            states[k] = dyn.kep_to_cart(np.array([a_k]), np.array([0.001]), np.deg2rad(np.array([97.5])),
                                        rng.uniform(0, 2 * np.pi, 1), rng.uniform(0, 2 * np.pi, 1),
                                        rng.uniform(0, 2 * np.pi, 1))[0]

    return dict(state0=states, B=B, names=names, types=list(types), protected=protected,
                norad=np.arange(n) + 70000, source="synthetic")


def load_tle_file(path, epoch, max_objects=None, rng=None):
    """Load a real TLE file (2-line or 3-line) and convert each LEO object to a state at `epoch`.
    Positions are SGP4 TEME, treated as our inertial frame (difference is irrelevant here)."""
    from sgp4.api import Satrec, jday
    lines = [l.rstrip() for l in open(path, encoding="utf-8", errors="ignore") if l.strip()]
    recs, k = [], 0
    while k < len(lines):
        if lines[k].startswith("1 ") and k + 1 < len(lines) and lines[k + 1].startswith("2 "):
            recs.append((None, lines[k], lines[k + 1])); k += 2
        elif k + 2 < len(lines) and lines[k + 1].startswith("1 ") and lines[k + 2].startswith("2 "):
            recs.append((lines[k].strip().lstrip("0 ").strip(), lines[k + 1], lines[k + 2])); k += 3
        else:
            k += 1
    jd, fr = jday(epoch.year, epoch.month, epoch.day, epoch.hour, epoch.minute, epoch.second)
    states, B, names, types, norad = [], [], [], [], []
    for name, l1, l2 in recs:
        sat = Satrec.twoline2rv(l1, l2)
        err, r, v = sat.sgp4(jd, fr)
        if err != 0:
            continue
        r, v = np.array(r), np.array(v)
        rn = np.linalg.norm(r)
        a = 1 / (2 / rn - np.dot(v, v) / dyn.MU)
        if not (dyn.RE + 300 < rn < dyn.RE + 2000) or a <= 0 or a > dyn.RE + 2500:
            continue
        states.append(np.r_[r, v])
        bstar = sat.bstar
        B.append(float(np.clip(2 * bstar / 0.1570, 0.002, 0.3)) if bstar > 0 else 0.01)
        nm = name or f"NORAD-{sat.satnum}"
        names.append(nm)
        types.append(TYPE_DEBRIS if "DEB" in nm.upper() else TYPE_RB if "R/B" in nm.upper() else TYPE_PAYLOAD)
        norad.append(sat.satnum)
    states, B = np.array(states), np.array(B)
    prot_names = ("CARTOSAT", "RISAT", "RESOURCESAT", "OCEANSAT", "EOS-", "ASTROSAT", "SCATSAT")
    is_prot = np.array([any(p in n.upper() for p in prot_names) for n in names], bool)
    if max_objects and len(states) > max_objects:
        rng = rng or np.random.default_rng(0)
        prot_idx = np.where(is_prot)[0][:max_objects]       # always keep Indian assets
        rest = np.setdiff1d(np.arange(len(states)), prot_idx)
        keep = np.sort(np.r_[prot_idx, rng.choice(rest, max_objects - len(prot_idx), replace=False)])
        states, B = states[keep], B[keep]
        names = [names[i] for i in keep]; types = [types[i] for i in keep]; norad = [norad[i] for i in keep]
    protected = np.array([any(p in n.upper() for p in prot_names) for n in names], bool)
    return dict(state0=states, B=B, names=names, types=types, protected=protected,
                norad=np.array(norad), source=f"tle:{path}")


def plant_encounters(cat, cfg, rng, k_track, k_window, dens_fn):
    """Create debris objects whose true trajectories pass a chosen satellite at a chosen time and
    miss distance. We pick the encounter state at TCA and integrate the debris *backwards* to t0."""
    dt_s = cfg.dt
    specs = ([("collision", 0.0, 0.015)] * cfg.n_collisions +
             [("near_miss", 0.025, 0.150)] * cfg.n_threats +
             [("near_decoy", 0.3, 1.0)] * cfg.n_near_decoys +
             [("far_decoy", 1.0, 8.0)] * cfg.n_far_decoys)
    m = len(specs)
    if m == 0:
        return cat, []
    types = np.array(cat["types"], dtype=object)
    prot_idx = np.where(cat["protected"])[0]
    pay_idx = np.where(types == TYPE_PAYLOAD)[0]

    targets = []
    for kind, _, _ in specs:
        use_prot = len(prot_idx) and rng.random() < (0.45 if kind in ("collision", "near_miss") else 0.25)
        targets.append(int(rng.choice(prot_idx if use_prot else pay_idx)))
    targets = np.array(targets)
    # encounter step: 1 h after "now" until 1 h before window end
    lo = k_track + int(3600 / dt_s)
    hi = k_track + k_window - int(3600 / dt_s)
    k_c = rng.integers(lo, hi, m)

    s_t = dyn.propagate_to_steps(cat["state0"][targets], cat["B"][targets], k_c, dt_s, dens_fn)
    r_t, v_t = s_t[:, :3], s_t[:, 3:]
    theta = np.deg2rad(rng.uniform(15, 170, m)) * rng.choice([-1, 1], m)
    v_d = dyn.rotate_about(v_t, r_t, theta) * rng.uniform(0.997, 1.003, m)[:, None]
    v_rel = v_d - v_t
    rnd = rng.normal(size=(m, 3))
    rnd -= (np.sum(rnd * v_rel, 1) / np.sum(v_rel * v_rel, 1))[:, None] * v_rel
    rnd /= np.linalg.norm(rnd, axis=1, keepdims=True)
    miss = np.array([rng.uniform(lo_, hi_) for _, lo_, hi_ in specs])
    r_d = r_t + rnd * miss[:, None]
    B_d = np.exp(rng.uniform(np.log(0.01), np.log(0.1), m))

    # integrate backwards from each TCA step to step 0 (density model is time dependent, so do it
    # object by object grouped by start step)
    def backward(s_tca):
        s = s_tca.copy()
        for k in range(int(k_c.max()), 0, -1):
            s[k_c == k] = s_tca[k_c == k]        # objects join when we reach their TCA step
            s = dyn.rk4_step(s, -dt_s, B_d, dens_fn, k * dt_s)
            s[k_c < k] = s_tca[k_c < k]          # not started yet: keep parked at TCA state
        return s

    s_goal = np.c_[r_d, v_d]
    s_aim = s_goal.copy()
    for _ in range(3):                           # shooting correction: RK4 is not time-reversible
        s0_d = backward(s_aim)
        got = dyn.propagate_to_steps(s0_d, B_d, k_c, dt_s, dens_fn)
        s_aim = s_aim + (s_goal - got)

    n0 = len(cat["names"])
    planted = []
    for idx, (kind, _, _) in enumerate(specs):
        planted.append(dict(kind=kind, target=int(targets[idx]), debris=n0 + idx,
                            k_tca=int(k_c[idx]), design_miss_km=float(miss[idx])))
    cat = dict(cat)
    cat["state0"] = np.vstack([cat["state0"], s0_d])
    cat["B"] = np.r_[cat["B"], B_d]
    cat["names"] = list(cat["names"]) + [f"DEB-{90000 + i:05d}" for i in range(m)]
    cat["types"] = list(cat["types"]) + [TYPE_DEBRIS] * m
    cat["protected"] = np.r_[cat["protected"], np.zeros(m, bool)]
    cat["norad"] = np.r_[cat["norad"], 90000 + np.arange(m)]
    return cat, planted


def parse_epoch(s):
    return dt.datetime.fromisoformat(s)
