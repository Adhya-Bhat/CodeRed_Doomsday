"""Probability of collision (Foster/Chan 2-D method in the encounter plane)."""
import numpy as np


def encounter_frame(miss_vec, rel_vel):
    y = rel_vel / np.linalg.norm(rel_vel)
    x = miss_vec - np.dot(miss_vec, y) * y
    nx = np.linalg.norm(x)
    if nx < 1e-12:
        x = np.cross(y, [0, 0, 1.0]) if abs(y[2]) < 0.9 else np.cross(y, [1.0, 0, 0])
        nx = np.linalg.norm(x)
    x = x / nx
    z = np.cross(x, y)
    return np.stack([x, z]), nx


def foster_pc(miss_vec, rel_vel, C, hbr, n=64):
    """Integrate the 2-D Gaussian of the combined position covariance over the hard-body circle.
    Returns dict(pc, mahalanobis, sig_major, sig_minor, angle, m2, C2)."""
    Bm, miss_perp = encounter_frame(miss_vec, rel_vel)
    C2 = Bm @ C @ Bm.T + np.eye(2) * 1e-14
    m2 = np.array([miss_perp, 0.0])
    inv = np.linalg.inv(C2)
    det = np.linalg.det(C2)
    g = (np.arange(n) + 0.5) / n * 2 * hbr - hbr
    X, Y = np.meshgrid(g, g)
    inside = X**2 + Y**2 <= hbr**2
    px, py = X[inside] + m2[0], Y[inside] + m2[1]
    quad = inv[0, 0] * px**2 + 2 * inv[0, 1] * px * py + inv[1, 1] * py**2
    dens = np.exp(-0.5 * quad) / (2 * np.pi * np.sqrt(det))
    pc = float(np.clip(dens.sum() * (2 * hbr / n) ** 2, 0, 1))
    w, V = np.linalg.eigh(C2)
    return dict(pc=pc, mahalanobis=float(np.sqrt(m2 @ inv @ m2)),
                sig_major=float(np.sqrt(w[1])), sig_minor=float(np.sqrt(max(w[0], 0))),
                angle=float(np.degrees(np.arctan2(V[1, 1], V[0, 1]))),
                m2=m2.tolist(), C2=C2.tolist())
