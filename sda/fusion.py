"""Multi-sensor fusion: a batched Extended Kalman Filter, one filter per object, all run at once.

State per object: [x, y, z, vx, vy, vz, beta]  where beta corrects the catalogue drag coefficient
(B_true = B_cat * (1 + beta)). Estimating beta is what lets fused predictions beat the catalogue.
"""
import numpy as np
from . import dynamics as dyn

Q_BETA = 1e-10      # random-walk on beta [1/s]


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


def run_filter(x0, P0, B_cat, meas, k_track, dt):
    """Run every object's EKF through the tracking period. Returns state, covariance at t_now,
    last-observation step (-1 = never) and number of observations per object."""
    x, P = x0.copy(), P0.copy()
    n = len(x)
    last = np.full(n, -1)
    nobs = np.zeros(n, int)
    q = process_q(B_cat, x)
    for k in range(k_track + 1):
        for idx, z, R, _site in meas.get(k, []):
            _update(x, P, idx, z, R)
            last[idx] = k
            nobs[idx] += 1
        if k < k_track:
            x, P = _step(x, P, B_cat, q, dt)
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
