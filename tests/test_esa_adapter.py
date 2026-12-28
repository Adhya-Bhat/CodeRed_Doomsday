"""Unit tests for canonical ESA real-data adapter and semantic separation."""
import os
import sys
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)

from sda import esa_adapter as ea  # noqa: E402


def test_inventory_and_model_meta():
    inv = ea.inspect_person4_dir(REPO)
    assert len(inv) == 13, f"Expected 13 files in Person4_ESA, got {len(inv)}"
    mm = ea.load_model_metadata(REPO)
    assert mm["n_features"] == 42 and mm["num_trees"] == 250
    assert abs(mm["base_score"] - (66 / 8293)) < 1e-6


def test_canonical_esa_predictions_integrity():
    df, q = ea.load_canonical_esa_predictions(REPO)
    assert len(df) == 2167 and q["n_unique_events"] == 2167
    assert q["n_duplicate_rows"] == 0 and q["n_duplicate_event_ids"] == 0
    assert all(v == 0 for v in q["nan_counts"].values())
    assert all(v == 0 for v in q["inf_counts"].values())
    assert q["ended_high_matches_final_ge_m6"] is True
    assert q["model_alert_matches_thr"] is True
    # Physical collision truth MUST remain missing (no fabricated labels!)
    assert df["physical_collision_truth"].isna().all()
    assert (df["source_domain"] == "real_esa_test").all()


def test_bayes_prior_shift_monotonic_and_exact():
    p = np.array([0.008, 0.08, 0.5, 0.9])
    pi0 = 66 / 8293
    pi1 = 150 / 2167
    ps = ea.bayes_prior_shift(p, pi0, pi1)
    assert np.all(np.diff(ps) > 0), "Prior shift must preserve ranking"
    assert np.all((ps > 0) & (ps < 1))
    # Identity when pi_target == pi_train
    assert np.allclose(ea.bayes_prior_shift(p, pi0, pi0), p, atol=1e-9)
    # Odds shift exact check
    odds_ratio = (ps / (1 - ps)) / (p / (1 - p))
    expected_ratio = (pi1 / (1 - pi1)) / (pi0 / (1 - pi0))
    assert np.allclose(odds_ratio, expected_ratio, rtol=1e-6)


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"PASS: {name}")
    print("ALL ESA ADAPTER TESTS PASSED")
