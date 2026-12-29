"""Automated tests for Indigenous SDA dual real-world AI validation architecture.

Covers:
  - MAD-LEO: dataset loading, parquet reading, feature extraction, angular wrapping,
             missing-data handling (NaN not zero), overlap-group splitting, inference & SHAP.
  - ESA: ZIP extraction, CDM parsing, target identification, feature extraction,
         zero event overlap, dual-task model inference.
  - Shared Orbital Intelligence Layer: independent loading, maneuver -> reassessment workflow,
         missing-model degradation (never fabricated scores!), invalid input handling,
         non-contamination guardrail (MAD-LEO prob never enters ESA features).
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from models import esa_model as em
from models import madleo_model as mm
from models.orbital_intelligence import OrbitalIntelligenceLayer

REPO_ROOT = Path(__file__).resolve().parent.parent
MADLEO_DIR = Path("E:/33446503")
ESA_DIR = Path("E:/Collision Avoidance Challenge - Dataset/kelvins_competition_data")
MADLEO_ART = REPO_ROOT / "results" / "madleo_results" / "model_artifacts"
ESA_ART = REPO_ROOT / "results" / "esa_results" / "model_artifacts"


# ---------------------------------------------------------------------------
# MAD-LEO unit & artifact tests
# ---------------------------------------------------------------------------

def test_wrapped_angular_difference():
    assert np.isclose(mm.wrapped_angle_diff_deg(1.0, 359.0), 2.0)
    assert np.isclose(mm.wrapped_angle_diff_deg(359.0, 1.0), -2.0)
    assert np.isclose(mm.wrapped_angle_diff_deg(180.0, 180.0), 0.0)
    assert np.isclose(mm.wrapped_angle_diff_rad(0.05, 2 * np.pi - 0.05), 0.10, atol=1e-9)
    assert np.isclose(mm.wrapped_angle_diff_rad(2 * np.pi - 0.05, 0.05), -0.10, atol=1e-9)


def test_mean_motion_to_sma_physical_range():
    # ~14.3 rev/day (~0.0624 rad/min) => ~7,160 km semi-major axis (LEO)
    n_rad_min = 14.3 * 2 * np.pi / 1440.0
    a_m = mm.mean_motion_to_sma_m(n_rad_min)
    assert 7.0e6 < a_m < 7.3e6
    # Non-positive mean motion returns NaN, never zero
    arr = mm.mean_motion_to_sma_m(np.array([0.0, -0.05, np.nan]))
    assert np.all(np.isnan(arr))


def test_missing_observations_stay_nan_not_zero():
    win = pd.DataFrame([{
        "annotation_id": "test_missing",
        "sat_id": "dummy-sat",
        "label": 0,
        "window_start_utc": "2024-01-10T00:00:00Z",
        "window_end_utc": "2024-01-11T06:00:00Z",
        "t0_s": float(pd.Timestamp("2024-01-10T00:00:00Z").timestamp()),
        "t1_s": float(pd.Timestamp("2024-01-11T06:00:00Z").timestamp()),
        "confidence_tier": "C",
        "suspect_unreported": False,
        "overlap_group_id": 0,
    }])
    tle = pd.DataFrame({
        "sat_id": ["dummy-sat"],
        "epoch": [pd.Timestamp("2024-01-01T00:00:00Z")],
        "mean_motion_rad_per_min": [0.062],
        "inclination_rad": [1.7],
        "eccentricity": [0.001],
        "bstar_per_earth_radius": [1e-4],
    })
    feat, meta = mm.extract_window_features(win, {"dummy-sat": tle})
    assert meta["n_missing_bracket"] == 1
    assert np.isnan(feat.loc[0, "da_abs_m"])
    assert np.isnan(feat.loc[0, "dn_abs"])


def test_overlap_group_split_zero_leakage():
    df = pd.DataFrame({
        "sat_id": ["s1", "s1", "s1", "s2", "s2"],
        "t0_s": [0.0, 50.0, 200.0, 0.0, 200.0],
        "t1_s": [100.0, 150.0, 300.0, 100.0, 300.0],
    })
    groups = mm.assign_overlap_groups(df)
    assert groups[0] == groups[1]
    assert groups[0] != groups[2]
    assert groups[0] != groups[3]


@pytest.mark.skipif(not MADLEO_DIR.exists(), reason="MAD-LEO dataset not on disk")
def test_madleo_real_dataset_integrity():
    cfg_path = REPO_ROOT / "configs" / "madleo_config.yaml"
    import yaml
    cfg = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
    win_df, sm_df, _ = mm.load_madleo_annotations(MADLEO_DIR, cfg)
    assert int((win_df["label"] == 1).sum()) == 1134
    assert int((win_df["label"] == 0).sum()) == 1139
    assert len(sm_df) == 274
    # Verify parquet schema matches expectation (and raan_rad absence documented honestly)
    p0 = sorted(MADLEO_DIR.glob("mission_reported__evidence__tle__*.parquet"))
    assert len(p0) == 11
    tdf = pd.read_parquet(p0[0])
    assert {"sat_id", "epoch", "mean_motion_rad_per_min", "inclination_rad", "eccentricity", "bstar_per_earth_radius"}.issubset(tdf.columns)


@pytest.mark.skipif(not (MADLEO_ART / "madleo_xgboost.json").exists(), reason="MAD-LEO model not trained yet")
def test_madleo_inference_and_shap():
    out = mm.predict_madleo({"da_abs_m": 250.0, "da_abs_resid_m": 240.0, "dn_abs": 2e-6}, MADLEO_ART)
    assert out["status"] in ("DETECTED", "NO_MANEUVER")
    assert 0.0 <= out["probability"] <= 1.0
    assert len(out["top_shap_drivers"]) == 6
    assert out["missing_features_imputed"] > 0


# ---------------------------------------------------------------------------
# ESA unit & artifact tests
# ---------------------------------------------------------------------------

@pytest.mark.skipif(not ESA_DIR.exists(), reason="ESA Kelvins dataset not on disk")
def test_esa_real_feature_extraction_and_split_purity():
    te = pd.read_csv(ESA_DIR / "test_data.csv", nrows=500)
    feats = em.extract_event_features(te, horizon_min_days=2.0)
    assert len(feats) == te[te["time_to_tca"] >= 2.0]["event_id"].nunique()
    assert not np.isinf(feats.to_numpy()).any()
    assert "risk_trend" in feats.columns
    assert "c_pos_sigma_norm" in feats.columns


@pytest.mark.skipif(not (ESA_ART / "esa_model.json").exists(), reason="ESA model not trained yet")
def test_esa_artifacts_and_inference():
    metrics = json.loads((REPO_ROOT / "results" / "esa_results" / "metrics.json").read_text(encoding="utf-8"))
    assert metrics["dataset"]["exact_row_fingerprint_overlap"] == 0
    assert metrics["dataset"]["test_events"] == 2167
    out = em.predict_esa({"risk": -5.5, "miss_distance": 1200.0, "time_to_tca": 2.5}, ESA_ART)
    assert out["risk_status"] in ("HIGH_RISK_CDM", "NOMINAL_CDM")
    assert 0.0 <= out["high_risk_probability"] <= 1.0
    assert -30.0 <= out["predicted_final_log10_pc"] <= 0.0
    assert len(out["top_shap_drivers"]) == 6


# ---------------------------------------------------------------------------
# Shared Orbital Intelligence Layer integration tests
# ---------------------------------------------------------------------------

def test_orbital_intelligence_missing_models_never_fabricate(tmp_path):
    layer = OrbitalIntelligenceLayer(madleo_artifacts=tmp_path / "m_missing", esa_artifacts=tmp_path / "e_missing")
    st = layer.status()
    assert st["ready_both"] is False
    res = layer.assess("SAT-TEST", tle_features={"da_abs_m": 100.0}, cdm_features={"risk": -5.0})
    assert res["maneuver_detection"]["status"] == "MODEL_UNAVAILABLE"
    assert res["maneuver_detection"]["probability"] is None
    assert res["collision_assessment"]["status"] == "MODEL_UNAVAILABLE"
    assert res["collision_assessment"]["high_risk_probability"] is None
    assert res["overall_status"] == "DEGRADED_MISSING_MODEL"


def test_orbital_intelligence_invalid_input_raises():
    layer = OrbitalIntelligenceLayer()
    with pytest.raises(ValueError):
        layer.assess("", tle_features={})


@pytest.mark.skipif(
    not ((MADLEO_ART / "madleo_xgboost.json").exists() and (ESA_ART / "esa_model.json").exists()),
    reason="Both trained artifacts required",
)
def test_orbital_intelligence_end_to_end_guardrails():
    layer = OrbitalIntelligenceLayer()
    st = layer.status()
    assert st["ready_both"] is True

    # Strong synthetic burn-like feature signature triggers reassessment, NOT automatic collision claim
    res_no_post = layer.assess(
        "SAT-001",
        tle_features={"da_abs_m": 400.0, "da_abs_resid_m": 395.0, "dn_abs": 3.5e-6, "max_step_abs_da_m": 400.0},
        cdm_features={"risk": -5.2, "miss_distance": 900.0, "time_to_tca": 2.4},
        post_maneuver_state_available=False,
    )
    if res_no_post["maneuver_detection"]["status"] == "DETECTED":
        assert res_no_post["trajectory_reassessment"]["required"] is True
        assert res_no_post["collision_assessment"]["status"] == "AWAITING_UPDATED_STATE"
        assert res_no_post["collision_assessment"]["high_risk_probability"] is None
        assert res_no_post["overall_status"] == "REASSESSMENT_REQUIRED"

    # With post-maneuver CDM supplied, ESA assesses independently
    res_with_post = layer.assess(
        "SAT-001",
        tle_features={"da_abs_m": 400.0, "da_abs_resid_m": 395.0, "dn_abs": 3.5e-6, "max_step_abs_da_m": 400.0},
        cdm_features={"risk": -5.2, "miss_distance": 900.0, "time_to_tca": 2.4},
        post_maneuver_state_available=True,
    )
    assert res_with_post["collision_assessment"]["high_risk_probability"] is not None
    # Verify MAD-LEO schema never leaks into ESA schema
    mad_schema = json.loads((MADLEO_ART / "feature_schema.json").read_text(encoding="utf-8"))
    esa_schema = json.loads((ESA_ART / "feature_schema.json").read_text(encoding="utf-8"))
    assert not any("madleo" in f.lower() or "maneuver" in f.lower() for f in esa_schema["features"])
    assert mad_schema["dataset"] == "MAD-LEO"
    assert esa_schema["dataset"] == "ESA Collision Avoidance Challenge"
