"""Multi-sensor fusion: a batched Extended Kalman Filter, one filter per object, all run at once.

State per object: [x, y, z, vx, vy, vz, beta]  where beta corrects the catalogue drag coefficient
(B_true = B_cat * (1 + beta)). Estimating beta is what lets fused predictions beat the catalogue.
"""
import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.stats import chi2
from . import dynamics as dyn

Q_BETA = 1e-10      # random-walk on beta [1/s]
GATE_PROB = 0.9999
GATE_2D = float(chi2.ppf(GATE_PROB, 2))
GATE_3D = float(chi2.ppf(GATE_PROB, 3))
LAST_ASSOC_STATS = {}


def process_q(B_cat, state):
    """Per-object white acceleration noise sized to unmodelled drag (density variation ~15 %)."""
    a_d = np.linalg.norm(dyn.drag_accel(state[:, :3], state[:, 3:6], B_cat), axis=1)
    return np.maximum((0.25 * a_d) ** 2 * 600.0, 1e-19)


def _step(x, P, B_cat, q, dt):
    s, Phi = dyn.rk4_step_stm(x[:, :6], dt, B_cat, x[:, 6])
    x = np.c_[s, x[:, 6]]
    P = Phi @ P @ np.transpose(Phi, (0, 2, 1)) + dyn.process_noise7(q, Q_BETA, dt)
    return x, P


def _update(x, P, idx, z, R):
    """Joseph-form position update for the objects in idx (unique within one call)."""
    Pi = P[idx]
    S = Pi[:, :3, :3] + R
    K = Pi[:, :, :3] @ np.linalg.inv(S)                      # (M,7,3)
    innov = z - x[idx, :3]
    x[idx] += np.einsum("mij,mj->mi", K, innov)
    H = np.zeros((1, 3, 7)); H[0, :, :3] = np.eye(3)
    IKH = np.eye(7)[None] - K @ H
    P[idx] = IKH @ Pi @ np.transpose(IKH, (0, 2, 1)) + K @ R @ np.transpose(K, (0, 2, 1))
    return innov


# Catalogue (TLE-quality) error model. Radial position errors come with the velocity error that keeps
# orbital energy fixed (as in a real orbit fit); energy error appears only as an in-track drift rate.
CAT_SIG_RIC = np.array([0.2, 1.0, 0.35])     # km
CAT_SIG_DRIFT = 1.5 / 86400 / 3              # km/s  (=> ~1.5 km/day in-track drift)
CAT_SIG_VNOISE = 1e-6                        # km/s
P0_INFLATE = 1.5 ** 2


def _energy_k(state):
    r = np.linalg.norm(state[:, :3], axis=1)
    v = np.linalg.norm(state[:, 3:6], axis=1)
    return dyn.MU / (r**2 * v)


def catalogue_errors(state, rng):
    R_, I_, C_ = dyn.ric_basis(state[:, :3], state[:, 3:6])
    n = len(state)
    d = rng.normal(size=(n, 3)) * CAT_SIG_RIC
    perr = R_ * d[:, :1] + I_ * d[:, 1:2] + C_ * d[:, 2:3]
    dv_al = rng.normal(0, CAT_SIG_DRIFT, n) - _energy_k(state) * d[:, 0]
    verr = I_ * dv_al[:, None] + rng.normal(0, CAT_SIG_VNOISE, (n, 3))
    return np.c_[perr, verr]


def initial_covariance(state):
    """Covariance of the catalogue error model above (inflated 1.5x in sigma), plus 30 % on drag."""
    R_, I_, C_ = dyn.ric_basis(state[:, :3], state[:, 3:6])
    E = np.stack([R_, I_, C_], axis=-1)
    k = _energy_k(state)
    P = np.zeros((len(state), 7, 7))
    P[:, :3, :3] = np.einsum("nij,j,nkj->nik", E, CAT_SIG_RIC**2, E)
    P[:, :3, 3:6] = -(k * CAT_SIG_RIC[0] ** 2)[:, None, None] * R_[:, :, None] * I_[:, None, :]
    P[:, 3:6, :3] = np.transpose(P[:, :3, 3:6], (0, 2, 1))
    P[:, 3:6, 3:6] = ((CAT_SIG_DRIFT**2 + k**2 * CAT_SIG_RIC[0] ** 2)[:, None, None] * I_[:, :, None] * I_[:, None, :]
                      + np.eye(3)[None] * CAT_SIG_VNOISE**2)
    P[:, :6, :6] *= P0_INFLATE
    P[:, 6, 6] = 0.3**2
    return P


def _mahalanobis_sq(diff, S, stats=None):
    """Squared Mahalanobis distance d^T S^-1 d with symmetry & singularity safeguards."""
    S = 0.5 * (S + np.transpose(S, (0, 2, 1)))
    try:
        sol = np.linalg.solve(S, diff[..., None])[..., 0]
        d2 = np.einsum("...i,...i->...", diff, sol)
        bad = ~np.isfinite(d2) | (d2 < -1e-9)
        if not np.any(bad):
            return np.maximum(d2, 0.0)
    except np.linalg.LinAlgError:
        d2 = np.full(diff.shape[0], np.nan)
        bad = np.ones(diff.shape[0], dtype=bool)
    if stats is not None:
        stats["singular_events"] = stats.get("singular_events", 0) + int(np.sum(bad))
    eye = np.eye(S.shape[-1])
    for idx in np.where(bad)[0]:
        Si = S[idx]
        evals = np.linalg.eigvalsh(Si)
        if np.any(~np.isfinite(Si)) or np.any(~np.isfinite(diff[idx])):
            d2[idx] = np.inf
            continue
        if evals.min() <= 1e-14:
            jitter = max(1e-12, abs(float(evals.min())) + 1e-12)
            Si = Si + jitter * eye
            if stats is not None:
                stats["regularized_events"] = stats.get("regularized_events", 0) + 1
        try:
            sol = np.linalg.solve(Si, diff[idx])
            val = float(np.dot(diff[idx], sol))
        except np.linalg.LinAlgError:
            val = float(diff[idx] @ np.linalg.pinv(Si) @ diff[idx])
            if stats is not None:
                stats["regularized_events"] = stats.get("regularized_events", 0) + 1
        d2[idx] = max(val, 0.0) if np.isfinite(val) else np.inf
    return d2


def associate_measurements(x, P, z, R, site="", gate_prob=GATE_PROB, stats=None):
    """ID-blind gated global nearest-neighbour association using linear_sum_assignment.

    Accepts NO ground-truth object IDs. Handles:
      - 2-D angular gating (dof=2) for optical sensors ("OPT" in site), projecting onto the
        two eigenvectors perpendicular to the unmeasured LOS range axis of R_j.
      - 3-D Mahalanobis gating (dof=3) for radar / LiDAR sensors.
      - Rectangular matrices (n_meas != n_tracks), clutter, missed detections, and singular S.
      - Finite sentinel costs (never np.inf) plus post-assignment gate filtering.

    Returns (track_idx, meas_idx, unassoc_meas_idx, diag_dict).
    """
    n_tracks = len(x)
    n_meas = len(z)
    if stats is None:
        stats = {}
    is_opt = "OPT" in str(site).upper()
    dof = 2 if is_opt else 3
    gate = float(chi2.ppf(gate_prob, dof))
    diag = dict(n_tracks=n_tracks, n_meas=n_meas, dof=dof, gate=gate,
                n_assigned=0, n_gated_out=0, n_candidates=0)
    if n_tracks == 0 or n_meas == 0:
        diag["n_gated_out"] = n_meas
        return np.zeros(0, int), np.zeros(0, int), np.arange(n_meas, dtype=int), diag

    x_pos = x[:, :3]
    P_pos = P[:, :3, :3]
    p_trace = np.maximum(np.trace(P_pos, axis1=1, axis2=2), 0.0)

    cand_rows, cand_cols, cand_d2 = [], [], []
    if is_opt:
        for j in range(n_meas):
            evals, evecs = np.linalg.eigh(0.5 * (R[j] + R[j].T))
            # Ascending eigenvalues: [0], [1] are angular tangent plane; [2] is LOS range.
            E2 = evecs[:, :2].T                                       # (2, 3)
            max_ang_var = max(float(evals[1]), 0.0)
            diff_all = z[j] - x_pos                                   # (N, 3)
            d2_all = diff_all @ E2.T                                  # (N, 2)
            # Provably safe coarse bound: lambda_max(S2) <= trace(P_pos) + max_ang_var.
            bound = gate * (p_trace + max_ang_var) * 1.01 + 1e-12
            hit = np.where(np.sum(d2_all * d2_all, axis=1) <= bound)[0]
            if len(hit) == 0:
                continue
            d2_hit = d2_all[hit]                                      # (C, 2)
            P_hit = P_pos[hit] + R[j][None]                           # (C, 3, 3)
            S2 = np.einsum("ai,nij,bj->nab", E2, P_hit, E2)           # (C, 2, 2)
            m2 = _mahalanobis_sq(d2_hit, S2, stats=stats)
            ok = m2 <= gate
            if np.any(ok):
                cols = hit[ok]
                cand_rows.append(np.full(len(cols), j, dtype=int))
                cand_cols.append(cols)
                cand_d2.append(m2[ok])
    else:
        r_trace = np.maximum(np.trace(R, axis1=1, axis2=2), 0.0)
        for j in range(n_meas):
            diff_all = z[j] - x_pos                                   # (N, 3)
            bound = gate * (p_trace + r_trace[j]) * 1.01 + 1e-12
            hit = np.where(np.sum(diff_all * diff_all, axis=1) <= bound)[0]
            if len(hit) == 0:
                continue
            S = P_pos[hit] + R[j][None]                               # (C, 3, 3)
            m2 = _mahalanobis_sq(diff_all[hit], S, stats=stats)
            ok = m2 <= gate
            if np.any(ok):
                cols = hit[ok]
                cand_rows.append(np.full(len(cols), j, dtype=int))
                cand_cols.append(cols)
                cand_d2.append(m2[ok])

    if not cand_rows:
        diag["n_gated_out"] = n_meas
        return np.zeros(0, int), np.zeros(0, int), np.arange(n_meas, dtype=int), diag

    rows_arr = np.concatenate(cand_rows)
    cols_arr = np.concatenate(cand_cols)
    d2_arr = np.concatenate(cand_d2)
    diag["n_candidates"] = int(len(rows_arr))

    # Compact rectangular cost matrix over active measurements and active tracks only.
    u_rows, inv_r = np.unique(rows_arr, return_inverse=True)
    u_cols, inv_c = np.unique(cols_arr, return_inverse=True)
    sentinel = max(gate, 1.0) * 100.0 + 1000.0
    cost = np.full((len(u_rows), len(u_cols)), sentinel, dtype=float)
    valid = np.zeros((len(u_rows), len(u_cols)), dtype=bool)
    cost[inv_r, inv_c] = d2_arr
    valid[inv_r, inv_c] = True

    r_sol, c_sol = linear_sum_assignment(cost)
    keep = valid[r_sol, c_sol] & (cost[r_sol, c_sol] <= gate)
    meas_idx = u_rows[r_sol[keep]]
    track_idx = u_cols[c_sol[keep]]

    assigned_mask = np.zeros(n_meas, dtype=bool)
    assigned_mask[meas_idx] = True
    unassoc = np.where(~assigned_mask)[0]
    diag["n_assigned"] = int(len(meas_idx))
    diag["n_gated_out"] = int(len(unassoc))
    return track_idx, meas_idx, unassoc, diag


def run_filter(x0, P0, B_cat, meas, k_track, dt, associate=True, gate_prob=GATE_PROB, return_assoc_stats=False):
    """Run every object's EKF through the tracking period. Returns state, covariance at t_now,
    last-observation step (-1 = never) and number of observations per object.

    When associate=True (default on feat/track-association), measurements are shuffled and
    matched purely ID-blind via Mahalanobis gating + linear_sum_assignment. Ground-truth idx
    is used strictly AFTER assignment to record accuracy/swap diagnostics.
    """
    global LAST_ASSOC_STATS
    x, P = x0.copy(), P0.copy()
    n = len(x)
    last = np.full(n, -1)
    nobs = np.zeros(n, int)
    q = process_q(B_cat, x)
    rng_shuf = np.random.default_rng(0)
    stats = dict(
        associate=bool(associate), gate_prob=gate_prob,
        total_meas=0, total_assigned=0, correct_matches=0, swaps=0,
        gated_out=0, missed_tracks=0, singular_events=0, regularized_events=0,
        by_sensor={},
    )
    for k in range(k_track + 1):
        for true_idx, z, R, site in meas.get(k, []):
            m = len(z)
            stats["total_meas"] += m
            srec = stats["by_sensor"].setdefault(site, dict(meas=0, assigned=0, correct=0, swaps=0, gated_out=0))
            srec["meas"] += m
            if associate:
                perm = rng_shuf.permutation(m)
                z_in, R_in = z[perm], R[perm]
                true_eval = true_idx[perm]
                t_idx, m_idx, _unassoc, diag = associate_measurements(x, P, z_in, R_in, site=site,
                                                                      gate_prob=gate_prob, stats=stats)
                stats["total_assigned"] += diag["n_assigned"]
                stats["gated_out"] += diag["n_gated_out"]
                stats["missed_tracks"] += max(0, m - diag["n_assigned"])
                srec["assigned"] += diag["n_assigned"]
                srec["gated_out"] += diag["n_gated_out"]
                if len(t_idx):
                    # Post-assignment diagnostic ONLY (never seen by associate_measurements).
                    hit_ok = (t_idx == true_eval[m_idx])
                    n_ok = int(np.sum(hit_ok))
                    n_sw = int(len(t_idx) - n_ok)
                    stats["correct_matches"] += n_ok
                    stats["swaps"] += n_sw
                    srec["correct"] += n_ok
                    srec["swaps"] += n_sw
                    _update(x, P, t_idx, z_in[m_idx], R_in[m_idx])
                    last[t_idx] = k
                    nobs[t_idx] += 1
            else:
                _update(x, P, true_idx, z, R)
                last[true_idx] = k
                nobs[true_idx] += 1
                stats["total_assigned"] += m
                stats["correct_matches"] += m
                srec["assigned"] += m
                srec["correct"] += m
        if k < k_track:
            x, P = _step(x, P, B_cat, q, dt)
    tot_a = stats["total_assigned"]
    tot_m = stats["total_meas"]
    stats["association_accuracy"] = (stats["correct_matches"] / tot_a) if tot_a else None
    stats["swap_rate"] = (stats["swaps"] / tot_a) if tot_a else None
    stats["gated_out_rate"] = (stats["gated_out"] / tot_m) if tot_m else None
    stats["missed_assoc_rate"] = (stats["missed_tracks"] / tot_m) if tot_m else None
    LAST_ASSOC_STATS = stats
    if return_assoc_stats:
        return x, P, last, nobs, stats
    return x, P, last, nobs


def predict_positions(x_now, B_cat, k_window, dt):
    """Propagate fused mean states over the prediction window (no covariance) for screening."""
    return dyn.propagate(x_now[:, :6], B_cat * (1 + x_now[:, 6]), k_window, dt)


def propagate_cov_batch(x0, P0, B_cat, target_steps, dt, meas=None):
    """Propagate a batch of (state, covariance) pairs, each to its own target step, applying optional
    measurement updates on the way. meas: dict step -> (elem_idx, z, R).
    Returns x (M,7), P (M,7,7) at the target steps."""
    x, P = x0.copy(), P0.copy()
    q = process_q(B_cat, x)
    target_steps = np.asarray(target_steps)
    xo, Po = np.empty_like(x), np.empty_like(P)
    for k in range(int(target_steps.max()) + 1):
        if meas and k in meas:
            idx, z, R = meas[k]
            _update(x, P, idx, z, R)
        hit = target_steps == k
        if hit.any():
            xo[hit], Po[hit] = x[hit], P[hit]
        if k < target_steps.max():
            x, P = _step(x, P, B_cat, q, dt)
    return xo, Po
