"""One complete scenario: build the sky, observe it, fuse, predict, screen, assess, task LiDAR, triage.

Timeline:  t0 ---- tracking (sensors observe, EKF fuses) ---- t_now ---- prediction window ---- end
"""
import time
import numpy as np

from . import dynamics as dyn, catalog, sensors, fusion, screening, pc as pcm, triage


def _log(msg, t0=[None]):
    if t0[0] is None:
        t0[0] = time.time()
    print(f"  [{time.time() - t0[0]:6.1f}s] {msg}", flush=True)


# --------------------------------------------------------------------------- event assessment

def assess_events(ev, x_now, P_now, B_cat, dt, hbr, obj_meas=None):
    """Propagate both objects of every event (state + covariance) to TCA, optionally folding in
    LiDAR measurements, then compute miss vector, combined covariance and Pc."""
    n_ev = len(ev)
    if n_ev == 0:
        return []
    objs = np.empty(2 * n_ev, int)
    objs[0::2], objs[1::2] = ev["i"], ev["j"]
    tgt = np.repeat(ev["step"], 2)
    meas_by_step = {}
    if obj_meas:
        for elem, (o, t) in enumerate(zip(objs, tgt)):
            for (k, z, R) in obj_meas.get(int(o), []):
                if k < t:
                    meas_by_step.setdefault(k, []).append((elem, z, R))
        meas_by_step = {k: (np.array([m[0] for m in v]), np.array([m[1] for m in v]),
                            np.array([m[2] for m in v])) for k, v in meas_by_step.items()}
    x, P = fusion.propagate_cov_batch(x_now[objs], P_now[objs], B_cat[objs], tgt, dt, meas_by_step)
    out = []
    for e in range(n_ev):
        xi, xj = x[2 * e], x[2 * e + 1]
        dr, dv = xj[:3] - xi[:3], xj[3:6] - xi[3:6]
        tau = float(np.clip(-dr @ dv / (dv @ dv), -dt, dt))
        miss_vec = dr + dv * tau
        C = P[2 * e, :3, :3] + P[2 * e + 1, :3, :3]
        r = pcm.foster_pc(miss_vec, dv, C, hbr)
        r.update(miss_km=float(np.linalg.norm(miss_vec)), rel_speed=float(np.linalg.norm(dv)),
                 tca_s=float(ev["step"][e] * dt + tau),
                 sig_i=float(np.sqrt(np.linalg.eigvalsh(P[2 * e, :3, :3]).max())),
                 sig_j=float(np.sqrt(np.linalg.eigvalsh(P[2 * e + 1, :3, :3]).max())))
        out.append(r)
    return out


def is_uncertain(a, cfg):
    return (cfg.pc_task_low <= a["pc"] < cfg.pc_alert) or (a["miss_km"] < 2.0 and a["sig_major"] > cfg.task_sigma_km)


def plan_tasking(ev, before, fpos, tpos, jd_now, cfg, rng):
    """Closed-loop tasking: pick uncertain events, schedule the first LiDAR pass of each object that
    ends at least `min_task_lead_min` before TCA, and simulate the laser measurements."""
    dt = cfg.dt
    lead = int(cfg.min_task_lead_min * 60 / dt)
    cand = [e for e in range(len(ev)) if is_uncertain(before[e], cfg)]
    cand.sort(key=lambda e: before[e]["mahalanobis"])
    deadline, order = {}, []
    for e in cand:
        for o, sig in ((int(ev["i"][e]), before[e]["sig_i"]), (int(ev["j"][e]), before[e]["sig_j"])):
            if sig < 0.03:            # already known to ~30 m: no need to spend laser time
                continue
            d = int(ev["step"][e]) - lead
            if o not in deadline:
                if len(order) >= cfg.lidar_budget:
                    continue
                order.append(o)
                deadline[o] = d
            else:
                deadline[o] = max(deadline[o], d)
    if not order:
        return {}, {}, cand
    objs = np.array(order)
    K = fpos.shape[0]
    lidar_sites = [sensors.SITES[i] for i in sensors.site_index("lidar")]
    vis_any = np.zeros((K, len(objs)), bool)
    site_of = np.full((K, len(objs)), -1)
    rng_store = np.zeros((K, len(objs)))
    u_store = np.zeros((K, len(objs), 3))
    for k in range(K):
        theta = dyn.gmst(jd_now + k * dt / 86400)
        for si, site in enumerate(lidar_sites):
            vis, rg, u = sensors.visibility(fpos[k, objs], site, theta)
            new = vis & ~vis_any[k]
            site_of[k, new] = si
            rng_store[k, new] = rg[new]
            u_store[k, new] = u[new]
            vis_any[k] |= vis
    obj_meas, info = {}, {}
    for c, o in enumerate(objs):
        steps = np.where(vis_any[: max(deadline[o], 0) + 1, c])[0]
        if len(steps) == 0:
            info[int(o)] = dict(status="no LiDAR pass before TCA")
            continue
        k1 = steps[0]
        pass_steps = [k1]
        while len(pass_steps) < 10 and pass_steps[-1] + 1 < K and vis_any[pass_steps[-1] + 1, c] \
                and pass_steps[-1] + 1 <= deadline[o]:
            pass_steps.append(pass_steps[-1] + 1)
        site = lidar_sites[site_of[k1, c]]
        ms = []
        for k in pass_steps:
            if rng.random() > site["pd_debris"]:
                continue
            # measurement geometry from the *true* position
            theta = dyn.gmst(jd_now + k * dt / 86400)
            _, rg, u = sensors.visibility(tpos[k, o:o + 1], site, theta)
            z, R = sensors.make_measurements(tpos[k, o:o + 1], site, rg, u, rng)
            ms.append((int(k), z[0], R[0]))
        if ms:
            obj_meas[int(o)] = ms
            info[int(o)] = dict(status="tasked", site=site["name"], first_step=int(ms[0][0]),
                                last_step=int(ms[-1][0]), n=len(ms))
        else:
            info[int(o)] = dict(status="LiDAR pass, no returns")
    return obj_meas, info, cand


# --------------------------------------------------------------------------- features

def build_features(ev, assess, last_obs, nobs, obj_meas, k_track, dt):
    f = {k: [] for k in triage.FEATURES}
    for e, a in enumerate(assess):
        ages, counts = [], []
        for o in (int(ev["i"][e]), int(ev["j"][e])):
            step = int(ev["step"][e])
            lid = [m[0] for m in obj_meas.get(o, []) if m[0] < step] if obj_meas else []
            if lid:
                ages.append((step - max(lid)) * dt / 3600)
            elif last_obs[o] >= 0:
                ages.append((k_track + step - last_obs[o]) * dt / 3600)
            else:
                ages.append((k_track + step) * dt / 3600 + 24.0)
            counts.append(nobs[o] + len(lid))
        f["log10_pc"].append(np.log10(max(a["pc"], 1e-20)))
        f["miss_km"].append(a["miss_km"])
        f["mahalanobis"].append(min(a["mahalanobis"], 1e3))
        f["sigma_major_km"].append(a["sig_major"])
        f["sigma_minor_km"].append(a["sig_minor"])
        f["rel_speed_kms"].append(a["rel_speed"])
        f["hours_to_tca"].append(a["tca_s"] / 3600)
        f["max_data_age_h"].append(max(ages))
        f["min_obs_count"].append(min(counts))
    return {k: np.array(v) for k, v in f.items()}


# --------------------------------------------------------------------------- main entry

def run_scenario(cfg, model=None, threshold=0.5, keep_demo=False):
    T0 = time.time()
    rng = np.random.default_rng(cfg.seed)
    dt = cfg.dt
    t0 = catalog.parse_epoch(cfg.epoch)
    jd0 = dyn.julian_date(t0)
    Kt = int(round(cfg.track_hours * 3600 / dt))
    Kw = int(round(cfg.window_hours * 3600 / dt))
    jd_now = jd0 + Kt * dt / 86400
    phase = rng.uniform(0, 2 * np.pi)
    dens_fn = lambda t: 1.0 + 0.15 * np.sin(2 * np.pi * t / 86400 + phase)   # unmodelled density swing

    # 1. catalogue + planted encounters --------------------------------------------------
    if cfg.tle_file:
        cat = catalog.load_tle_file(cfg.tle_file, t0, max_objects=cfg.n_objects, rng=rng)
    else:
        cat = catalog.generate_synthetic(cfg, rng)
    cat, planted = catalog.plant_encounters(cat, cfg, rng, Kt, Kw, dens_fn)
    N = len(cat["names"])
    B_true = cat["B"]
    print(f"  seed {cfg.seed}: {N} objects ({len(planted)} planted encounters)", flush=True)

    # 2. truth -----------------------------------------------------------------------------
    tpos_all, tvel_all = dyn.propagate(cat["state0"], B_true, Kt + Kw, dt, dens_fn)
    tpos, tvel = tpos_all[Kt:], tvel_all[Kt:]

    # 3. catalogue (TLE-quality) knowledge ----------------------------------------------------
    B_cat = B_true * np.clip(1 + rng.normal(0, 0.3, N), 0.4, 2.5)
    s0 = cat["state0"]
    x_cat0 = s0 + fusion.catalogue_errors(s0, rng)

    # 4. baseline: catalogue propagated forward, no new observations -------------------------
    bpos, bvel = dyn.propagate(x_cat0, B_cat, Kt + Kw, dt, store_from=Kt)

    # 5. sensors + fusion ------------------------------------------------------------------
    meas, counts = sensors.tracking_measurements(tpos_all[: Kt + 1], Kt, dt, jd0, cat["types"], rng)
    del tpos_all, tvel_all
    x0 = np.c_[x_cat0, np.zeros(N)]
    P0 = fusion.initial_covariance(x_cat0)
    x_now, P_now, last_obs, nobs = fusion.run_filter(x0, P0, B_cat, meas, Kt, dt)
    fpos, fvel = fusion.predict_positions(x_now, B_cat, Kw, dt)

    # 6. screening -------------------------------------------------------------------------
    tev, tstats = screening.screen(tpos, tvel, dt, cfg.screen_km)
    bev, _ = screening.screen(bpos, bvel, dt, cfg.screen_km)
    fev, fstats = screening.screen(fpos, fvel, dt, cfg.screen_km)
    b_true = screening.match(bev, tev, dt)
    f_true = screening.match(fev, tev, dt)

    # 7. physics assessment, closed-loop tasking, re-assessment ------------------------------
    before = assess_events(fev, x_now, P_now, B_cat, dt, cfg.hbr_km)
    obj_meas, task_info, uncertain = plan_tasking(fev, before, fpos, tpos, jd_now, cfg, rng)
    after = assess_events(fev, x_now, P_now, B_cat, dt, cfg.hbr_km, obj_meas) if obj_meas else before

    feats = build_features(fev, after, last_obs, nobs, obj_meas, Kt, dt)
    labels = (f_true < cfg.threat_km).astype(int)
    ai_prob = shap_vals = None
    shap_base = None
    if model is not None and len(fev):
        X = triage.to_matrix(feats)
        ai_prob = model.predict_proba(X)[:, 1]
        shap_vals, shap_base = triage.explain(model, X)

    # 8. accuracy diagnostics -----------------------------------------------------------------
    err_now = np.linalg.norm(x_now[:, :3] - tpos[0], axis=1)
    err_cat = np.linalg.norm(bpos[0] - tpos[0], axis=1)
    sig_now = np.sqrt(np.trace(P_now[:, :3, :3], axis1=1, axis2=2))
    err_end_f = np.linalg.norm(fpos[-1] - tpos[-1], axis=1)
    err_end_b = np.linalg.norm(bpos[-1] - tpos[-1], axis=1)

    res = dict(
        seed=cfg.seed, cfg=cfg.to_dict(), n_objects=N, planted=planted,
        jd0=jd0, jd_now=jd_now, k_track=Kt, k_window=Kw,
        sensor_counts=counts, n_observed=int((last_obs >= 0).sum()),
        truth_events=tev, baseline_events=bev, baseline_true_miss=b_true,
        fused_events=fev, fused_true_miss=f_true, labels=labels,
        before=before, after=after, uncertain=uncertain, task_info=task_info,
        lidar_meas_steps={o: [m[0] for m in v] for o, v in obj_meas.items()},
        features=feats, ai_prob=ai_prob, shap=shap_vals, shap_base=shap_base, threshold=threshold,
        screen_stats=fstats,
        accuracy=dict(
            median_err_now_fused_km=float(np.median(err_now[last_obs >= 0])) if (last_obs >= 0).any() else None,
            median_err_now_catalog_km=float(np.median(err_cat)),
            median_err_24h_fused_km=float(np.median(err_end_f)),
            median_err_24h_catalog_km=float(np.median(err_end_b)),
            frac_within_3sigma_now=float(np.mean(err_now < 3 * sig_now)),
        ),
        names=cat["names"], types=cat["types"], protected=cat["protected"].tolist(),
        norad=cat["norad"].tolist(), source=cat["source"],
        runtime_s=time.time() - T0,
    )
    if keep_demo:
        res["fpos"] = fpos.astype(np.float32)
        res["tpos_sample"] = tpos[::20].astype(np.float32)
    print(f"  seed {cfg.seed}: done in {res['runtime_s']:.0f}s | truth events {len(tev)}, "
          f"baseline {len(bev)}, fused {len(fev)}, tasked {len(obj_meas)}", flush=True)
    return res
