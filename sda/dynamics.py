"""Orbital dynamics: two-body + J2 + exponential-atmosphere drag, vectorised over N objects.

Units: km, s, km/s.  Ballistic coefficient B = Cd*A/m in m^2/kg.
"""
import numpy as np

MU = 398600.4418          # km^3/s^2
RE = 6378.137             # km
J2 = 1.08262668e-3
OMEGA_E = 7.2921159e-5    # rad/s

# Vallado exponential atmosphere: base altitude [km], density [kg/m^3], scale height [km]
_ATM = np.array([
    [0, 1.225, 7.249], [100, 5.297e-7, 5.877], [150, 2.070e-9, 22.523],
    [200, 2.789e-10, 37.105], [250, 7.248e-11, 45.546], [300, 2.418e-11, 53.628],
    [350, 9.518e-12, 53.298], [400, 3.725e-12, 58.515], [450, 1.585e-12, 60.828],
    [500, 6.967e-13, 63.822], [600, 1.454e-13, 71.835], [700, 3.614e-14, 88.667],
    [800, 1.170e-14, 124.64], [900, 5.245e-15, 181.05], [1000, 3.019e-15, 268.00],
    [1100, 1.300e-15, 300.00], [1300, 4.000e-16, 400.00],
])


def density(h_km):
    idx = np.clip(np.searchsorted(_ATM[:, 0], h_km, side="right") - 1, 0, len(_ATM) - 1)
    h0, r0, H = _ATM[idx, 0], _ATM[idx, 1], _ATM[idx, 2]
    return r0 * np.exp(-(h_km - h0) / H)


def drag_accel(r, v, B, dens_scale=1.0):
    """Drag acceleration [km/s^2]. B shape (N,)."""
    rn = np.linalg.norm(r, axis=-1)
    rho = density(rn - RE) * dens_scale
    vrel = v.copy()
    vrel[..., 0] += OMEGA_E * r[..., 1]       # v - omega x r  (co-rotating atmosphere)
    vrel[..., 1] -= OMEGA_E * r[..., 0]
    vn = np.linalg.norm(vrel, axis=-1)
    # 0.5*B*rho*|v|^2 with v in m/s, result in m/s^2 -> km/s^2 : factor 1000
    return -(0.5 * B * rho * vn * 1000.0)[..., None] * vrel


def grav_accel(r):
    rn = np.linalg.norm(r, axis=-1, keepdims=True)
    a = -MU * r / rn**3
    zr2 = (r[..., 2:3] / rn) ** 2
    k = 1.5 * J2 * MU * RE**2 / rn**5
    aj = np.empty_like(r)
    aj[..., 0:1] = k * r[..., 0:1] * (5 * zr2 - 1)
    aj[..., 1:2] = k * r[..., 1:2] * (5 * zr2 - 1)
    aj[..., 2:3] = k * r[..., 2:3] * (5 * zr2 - 3)
    return a + aj


def deriv(s, B, dens_scale=1.0):
    r, v = s[..., :3], s[..., 3:6]
    a = grav_accel(r)
    if B is not None:
        a = a + drag_accel(r, v, B, dens_scale)
    return np.concatenate([v, a], axis=-1)


def rk4_step(s, dt, B, dens_fn=None, t=0.0):
    f = (lambda tt: 1.0) if dens_fn is None else dens_fn
    k1 = deriv(s, B, f(t))
    k2 = deriv(s + 0.5 * dt * k1, B, f(t + 0.5 * dt))
    k3 = deriv(s + 0.5 * dt * k2, B, f(t + 0.5 * dt))
    k4 = deriv(s + dt * k3, B, f(t + dt))
    return s + dt / 6.0 * (k1 + 2 * k2 + 2 * k3 + k4)


def propagate(s0, B, n_steps, dt, dens_fn=None, t_start=0.0, store_from=0):
    """Propagate states s0 (N,6). Returns pos, vel arrays of shape (n_steps+1-store_from, N, 3)."""
    s = s0.astype(float).copy()
    n_store = n_steps + 1 - store_from
    pos = np.empty((n_store, s.shape[0], 3))
    vel = np.empty((n_store, s.shape[0], 3))
    for k in range(n_steps + 1):
        if k >= store_from:
            pos[k - store_from] = s[:, :3]
            vel[k - store_from] = s[:, 3:]
        if k < n_steps:
            s = rk4_step(s, dt, B, dens_fn, t_start + k * dt)
    return pos, vel


def propagate_to_steps(s0, B, steps, dt, dens_fn=None, t_start=0.0):
    """Propagate each object to its own step count (can be negative => backwards). Returns (N,6)."""
    steps = np.asarray(steps)
    out = np.empty_like(s0, dtype=float)
    sign = 1 if np.all(steps >= 0) else -1
    assert np.all(steps * sign >= 0), "mixed directions not supported"
    s = s0.astype(float).copy()
    n = int(np.abs(steps).max()) if len(steps) else 0
    absteps = np.abs(steps)
    for k in range(n + 1):
        hit = absteps == k
        out[hit] = s[hit]
        if k < n:
            s = rk4_step(s, sign * dt, B, dens_fn, t_start + sign * k * dt)
    return out


# ---------------------------------------------------------------- linearisation (for the filter)

def gravity_gradient(r):
    """Gravity gradient d(a)/d(r) including J2, shape (N,3,3).
    Two-body part analytic, J2 part by central differences (the J2 term matters: without it the
    filter becomes overconfident about orbital energy after a few passes)."""
    rn = np.linalg.norm(r, axis=-1)
    u = r / rn[:, None]
    G = (MU / rn**3)[:, None, None] * (3 * u[:, :, None] * u[:, None, :] - np.eye(3)[None])
    h = 1e-2
    for c in range(3):
        d = np.zeros(3); d[c] = h
        G[:, :, c] += (_j2_accel(r + d) - _j2_accel(r - d)) / (2 * h)
    return G


def _j2_accel(r):
    rn = np.linalg.norm(r, axis=-1, keepdims=True)
    zr2 = (r[..., 2:3] / rn) ** 2
    k = 1.5 * J2 * MU * RE**2 / rn**5
    aj = np.empty_like(r)
    aj[..., 0:1] = k * r[..., 0:1] * (5 * zr2 - 1)
    aj[..., 1:2] = k * r[..., 1:2] * (5 * zr2 - 1)
    aj[..., 2:3] = k * r[..., 2:3] * (5 * zr2 - 3)
    return aj


def _A7(s, B_cat, beta):
    """Jacobian of the 7-state dynamics at state s (N,6)."""
    N = s.shape[0]
    A = np.zeros((N, 7, 7))
    A[:, :3, 3:6] = np.eye(3)[None]
    A[:, 3:6, :3] = gravity_gradient(s[:, :3])
    A[:, 3:6, 6] = drag_accel(s[:, :3], s[:, 3:6], B_cat)
    return A


def rk4_step_stm(s, dt, B_cat, beta):
    """One RK4 step of the mean state AND its 7x7 state-transition matrix (variational equations
    integrated with the same RK4 stages). B_eff = B_cat * (1 + beta)."""
    B = B_cat * (1 + beta)
    k1 = deriv(s, B); s2 = s + 0.5 * dt * k1
    k2 = deriv(s2, B); s3 = s + 0.5 * dt * k2
    k3 = deriv(s3, B); s4 = s + dt * k3
    k4 = deriv(s4, B)
    s_new = s + dt / 6.0 * (k1 + 2 * k2 + 2 * k3 + k4)
    I7 = np.eye(7)[None]
    A1, A2, A3, A4 = (_A7(x, B_cat, beta) for x in (s, s2, s3, s4))
    K1 = A1
    K2 = A2 @ (I7 + 0.5 * dt * K1)
    K3 = A3 @ (I7 + 0.5 * dt * K2)
    K4 = A4 @ (I7 + dt * K3)
    Phi = I7 + dt / 6.0 * (K1 + 2 * K2 + 2 * K3 + K4)
    return s_new, Phi


def stm7(r, a_drag_cat, dt):
    """2nd-order state transition matrix for state [r, v, beta] (7 states).
    beta scales the catalogue drag: a_drag = a_drag_cat * (1 + beta)."""
    N = r.shape[0]
    G = gravity_gradient(r)
    I3 = np.eye(3)[None]
    G2 = G @ G
    Phi = np.zeros((N, 7, 7))
    # 4th-order series of exp(A dt) with A = [[0, I], [G, 0]]
    Phi[:, :3, :3] = I3 + G * dt**2 / 2 + G2 * dt**4 / 24
    Phi[:, :3, 3:6] = I3 * dt + G * dt**3 / 6
    Phi[:, 3:6, :3] = G * dt + G2 * dt**3 / 6
    Phi[:, 3:6, 3:6] = I3 + G * dt**2 / 2 + G2 * dt**4 / 24
    Phi[:, :3, 6] = a_drag_cat * dt**2 / 2
    Phi[:, 3:6, 6] = a_drag_cat * dt
    Phi[:, 6, 6] = 1.0
    return Phi


def process_noise7(q, q_beta, dt):
    """White-acceleration process noise. q (N,) in km^2/s^3."""
    N = q.shape[0]
    Q = np.zeros((N, 7, 7))
    I3 = np.eye(3)[None]
    Q[:, :3, :3] = (q * dt**3 / 3)[:, None, None] * I3
    Q[:, :3, 3:6] = (q * dt**2 / 2)[:, None, None] * I3
    Q[:, 3:6, :3] = Q[:, :3, 3:6]
    Q[:, 3:6, 3:6] = (q * dt)[:, None, None] * I3
    Q[:, 6, 6] = q_beta * dt
    return Q


# ---------------------------------------------------------------- frames & geometry

def ric_basis(r, v):
    """Radial / in-track / cross-track unit vectors, each (N,3)."""
    R = r / np.linalg.norm(r, axis=-1, keepdims=True)
    C = np.cross(r, v)
    C /= np.linalg.norm(C, axis=-1, keepdims=True)
    I = np.cross(C, R)
    return R, I, C


def julian_date(dt_obj):
    import datetime as _d
    j2000 = _d.datetime(2000, 1, 1, 12, 0, 0)
    return 2451545.0 + (dt_obj - j2000).total_seconds() / 86400.0


def gmst(jd):
    d = jd - 2451545.0
    return np.deg2rad((280.46061837 + 360.98564736629 * d) % 360.0)


def eci_to_ecef(r, theta):
    """Rotate ECI->ECEF by GMST theta. r (...,3); theta scalar or broadcastable to r[...,0]."""
    c, s = np.cos(theta), np.sin(theta)
    out = np.empty_like(r)
    out[..., 0] = c * r[..., 0] + s * r[..., 1]
    out[..., 1] = -s * r[..., 0] + c * r[..., 1]
    out[..., 2] = r[..., 2]
    return out


def ecef_to_eci(r, theta):
    return eci_to_ecef(r, -theta)


def geodetic_to_ecef(lat_deg, lon_deg, alt_km):
    a, f = 6378.137, 1 / 298.257223563
    e2 = f * (2 - f)
    lat, lon = np.deg2rad(lat_deg), np.deg2rad(lon_deg)
    N = a / np.sqrt(1 - e2 * np.sin(lat) ** 2)
    return np.array([(N + alt_km) * np.cos(lat) * np.cos(lon),
                     (N + alt_km) * np.cos(lat) * np.sin(lon),
                     (N * (1 - e2) + alt_km) * np.sin(lat)])


def sun_unit_eci(jd):
    """Low-precision solar direction (Astronomical Almanac), good to ~0.01 deg."""
    n = jd - 2451545.0
    L = np.deg2rad((280.460 + 0.9856474 * n) % 360)
    g = np.deg2rad((357.528 + 0.9856003 * n) % 360)
    lam = L + np.deg2rad(1.915) * np.sin(g) + np.deg2rad(0.020) * np.sin(2 * g)
    eps = np.deg2rad(23.439 - 4e-7 * n)
    return np.array([np.cos(lam), np.cos(eps) * np.sin(lam), np.sin(eps) * np.sin(lam)])


def kep_to_cart(a, e, i, raan, argp, nu):
    """Vectorised Keplerian elements (km, rad) -> ECI state (N,6)."""
    p = a * (1 - e**2)
    r_pf = np.stack([p * np.cos(nu) / (1 + e * np.cos(nu)),
                     p * np.sin(nu) / (1 + e * np.cos(nu)),
                     np.zeros_like(nu)], axis=-1)
    v_pf = np.stack([-np.sqrt(MU / p) * np.sin(nu),
                     np.sqrt(MU / p) * (e + np.cos(nu)),
                     np.zeros_like(nu)], axis=-1)
    cO, sO, ci, si, cw, sw = np.cos(raan), np.sin(raan), np.cos(i), np.sin(i), np.cos(argp), np.sin(argp)
    R = np.stack([
        np.stack([cO * cw - sO * sw * ci, -cO * sw - sO * cw * ci, sO * si], -1),
        np.stack([sO * cw + cO * sw * ci, -sO * sw + cO * cw * ci, -cO * si], -1),
        np.stack([sw * si, cw * si, ci], -1)], axis=-2)
    r = np.einsum("nij,nj->ni", R, r_pf)
    v = np.einsum("nij,nj->ni", R, v_pf)
    return np.concatenate([r, v], axis=-1)


def rotate_about(vec, axis, angle):
    """Rodrigues rotation, vec/axis (N,3), angle (N,)."""
    k = axis / np.linalg.norm(axis, axis=-1, keepdims=True)
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    return vec * c + np.cross(k, vec) * s + k * np.sum(k * vec, -1, keepdims=True) * (1 - c)
