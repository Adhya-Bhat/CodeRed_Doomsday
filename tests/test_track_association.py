"""Synthetic unit tests for ID-blind measurement association in sda/fusion.py."""
import os
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from sda import fusion


def _make_state_cov(positions, pos_var=0.04):
    n = len(positions)
    x = np.zeros((n, 7))
    x[:, :3] = positions
    P = np.zeros((n, 7, 7))
    for i in range(n):
        P[i, :3, :3] = np.eye(3) * pos_var
        P[i, 3:6, 3:6] = np.eye(3) * 1e-6
        P[i, 6, 6] = 0.09
    return x, P


def _radar_R(m, var=0.01):
    return np.repeat(np.eye(3)[None] * var, m, axis=0)


def _optical_R(m, los_unit=(0.0, 0.0, 1.0), r_var=1e4, ang_var=1e-4):
    u = np.asarray(los_unit, float)
    u /= np.linalg.norm(u)
    ref = np.array([1.0, 0.0, 0.0]) if abs(u[2]) > 0.9 else np.array([0.0, 0.0, 1.0])
    e1 = np.cross(u, ref); e1 /= np.linalg.norm(e1)
    e2 = np.cross(u, e1)
    E = np.stack([u, e1, e2], axis=-1)
    R0 = E @ np.diag([r_var, ang_var, ang_var]) @ E.T
    return np.repeat(R0[None], m, axis=0)


def test_1_identical_positions():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 10.0, 0.0], [7000.0, 20.0, 0.0]])
    x, P = _make_state_cov(pos)
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, pos.copy(), _radar_R(3), site="RADAR-EAST")
    assert set(zip(t_idx.tolist(), m_idx.tolist())) == {(0, 0), (1, 1), (2, 2)}
    assert len(unassoc) == 0


def test_2_3_shuffled_and_swapped_order():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 5.0, 0.0], [7000.0, 12.0, 0.0], [7000.0, 25.0, 0.0]])
    x, P = _make_state_cov(pos)
    rng = np.random.default_rng(42)
    z_base = pos + rng.normal(0, 0.05, size=pos.shape)
    R_base = _radar_R(4)
    # Shuffled permutation
    perm = np.array([2, 0, 3, 1])
    t_idx, m_idx, unassoc, _ = fusion.associate_measurements(x, P, z_base[perm], R_base[perm], site="RADAR-NORTH")
    mapping = {int(t): int(perm[m]) for t, m in zip(t_idx, m_idx)}
    assert mapping == {0: 0, 1: 1, 2: 2, 3: 3}, f"Unexpected mapping: {mapping}"
    assert len(unassoc) == 0


def test_4_fewer_meas_than_tracks():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 10.0, 0.0], [7000.0, 20.0, 0.0]])
    x, P = _make_state_cov(pos)
    z = pos[[0, 2]]
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, z, _radar_R(2), site="RADAR-EAST")
    assert dict(zip(m_idx.tolist(), t_idx.tolist())) == {0: 0, 1: 2}
    assert len(unassoc) == 0 and diag["n_tracks"] == 3 and diag["n_meas"] == 2


def test_5_6_more_meas_and_clutter_beyond_gate():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 10.0, 0.0]])
    x, P = _make_state_cov(pos)
    z = np.vstack([pos[0], [7500.0, 500.0, 500.0], pos[1], [6000.0, -300.0, 100.0]])
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, z, _radar_R(4), site="RADAR-EAST")
    assert dict(zip(t_idx.tolist(), m_idx.tolist())) == {0: 0, 1: 2}
    assert sorted(unassoc.tolist()) == [1, 3] and diag["n_gated_out"] == 2


def test_7_sensor_dropout_empty():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 10.0, 0.0]])
    x, P = _make_state_cov(pos)
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, np.zeros((0, 3)), np.zeros((0, 3, 3)), site="RADAR-EAST")
    assert len(t_idx) == 0 and len(m_idx) == 0 and len(unassoc) == 0


def test_8_optical_2d_range_invariant():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 10.0, 0.0]])
    x, P = _make_state_cov(pos, pos_var=0.04)
    # Optical LOS along Z; shift measurement Z by +80 km (unknown range!) -> MUST STILL MATCH!
    z = pos.copy()
    z[0, 2] += 80.0
    z[1, 2] -= 50.0
    z_far_cross = np.array([[7000.0, 100.0, 80.0]])  # huge cross-LOS error -> MUST BE GATED OUT!
    z_all = np.vstack([z, z_far_cross])
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(
        x, P, z_all, _optical_R(3, los_unit=(0, 0, 1)), site="OPTICAL-HANLE"
    )
    assert diag["dof"] == 2
    assert dict(zip(t_idx.tolist(), m_idx.tolist())) == {0: 0, 1: 1}
    assert unassoc.tolist() == [2]


def test_9_3d_lidar():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 1.0, 0.0]])
    x, P = _make_state_cov(pos, pos_var=1e-4)
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, pos[[1, 0]], _radar_R(2, var=1e-6), site="LIDAR-SOUTH")
    assert diag["dof"] == 3
    assert dict(zip(t_idx.tolist(), m_idx.tolist())) == {1: 0, 0: 1}


def test_10_11_ill_conditioned_and_singular_S():
    pos = np.array([[7000.0, 0.0, 0.0]])
    x, P = _make_state_cov(pos, pos_var=0.0)  # zero track covariance
    R_zero = np.zeros((1, 3, 3))              # singular S = 0!
    stats = {}
    t_idx, m_idx, unassoc, _ = fusion.associate_measurements(x, P, pos.copy(), R_zero, site="RADAR-EAST", stats=stats)
    assert len(t_idx) == 1 and stats.get("singular_events", 0) >= 1 and stats.get("regularized_events", 0) >= 1
    # Ill-conditioned S (1e10 condition number)
    P_ill = P.copy()
    P_ill[0, :3, :3] = np.diag([10.0, 1e-9, 1e-9])
    R_ill = np.diag([10.0, 1e-9, 1e-9])[None]
    z_ill = pos + np.array([[0.1, 0.0, 0.0]])
    t2, _, _, _ = fusion.associate_measurements(x, P_ill, z_ill, R_ill, site="RADAR-EAST")
    assert len(t2) == 1


def test_12_no_valid_assignment():
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 5.0, 0.0]])
    x, P = _make_state_cov(pos)
    z = np.array([[8000.0, 0.0, 0.0], [9000.0, 0.0, 0.0]])
    t_idx, m_idx, unassoc, diag = fusion.associate_measurements(x, P, z, _radar_R(2), site="RADAR-EAST")
    assert len(t_idx) == 0 and len(unassoc) == 2 and diag["n_gated_out"] == 2


def test_13_14_nearby_targets_optimal_assignment():
    # Two closely spaced tracks with overlapping gates -> global Hungarian avoids greedy swap!
    pos = np.array([[7000.0, 0.0, 0.0], [7000.0, 0.4, 0.0]])
    x, P = _make_state_cov(pos, pos_var=0.05)
    # z0 is closer to t0 (0.05 km) than t1 (0.35 km); z1 is at 0.19 km from t0, 0.21 km from t1
    # Greedy on z1 first would steal t0 and force z0 onto t1 (bad!). Hungarian assigns (t0->z0, t1->z1).
    z = np.array([[7000.0, 0.19, 0.0], [7000.0, 0.05, 0.0]])
    t_idx, m_idx, unassoc, _ = fusion.associate_measurements(x, P, z, _radar_R(2, var=0.01), site="RADAR-EAST")
    assert dict(zip(t_idx.tolist(), m_idx.tolist())) == {0: 1, 1: 0}
    assert len(unassoc) == 0


def test_contracts_preserved():
    for name in ("initial_covariance", "process_q", "_update", "_step", "catalogue_errors", "predict_positions", "propagate_cov_batch"):
        assert hasattr(fusion, name), f"Missing contract: {name}"


if __name__ == "__main__":
    tests = [(k, v) for k, v in globals().items() if k.startswith("test_") and callable(v)]
    for name, fn in tests:
        fn()
        print(f"PASS: {name}")
    print(f"ALL {len(tests)} TRACK ASSOCIATION TESTS PASSED")
