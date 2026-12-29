"""Indigenous SDA Shared Orbital Intelligence Layer.

Coordinates two INDEPENDENTLY trained, independently validated real-world AI models:
  1. MAD-LEO Maneuver Detector (models/madleo_model.py) — predicts whether a real orbital maneuver
     occurred inside a TLE observation window.
  2. ESA Conjunction Risk Model (models/esa_model.py) — predicts final CDM log10(Pc) (and P(>= -6))
     >= 2 days ahead of closest approach.

STRICT SCIENTIFIC RESTRICTIONS:
  - MAD-LEO probability is NEVER fed into ESA model features.
  - A detected maneuver NEVER automatically declares a collision threat.
  - A detected maneuver triggers `trajectory_reassessment.required = True` and awaits updated
    post-maneuver observations / CDM state before reassessment.
  - Missing or failed model artifacts return structured degraded statuses — NEVER fabricated scores.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MADLEO_ART = REPO_ROOT / "results" / "madleo_results" / "model_artifacts"
DEFAULT_ESA_ART = REPO_ROOT / "results" / "esa_results" / "model_artifacts"


class OrbitalIntelligenceLayer:
    """Common coordination interface across MAD-LEO and ESA model artifacts."""

    VERSION = "1.0.0"

    def __init__(
        self,
        madleo_artifacts: Path | str | None = None,
        esa_artifacts: Path | str | None = None,
    ) -> None:
        self.madleo_dir = Path(madleo_artifacts or DEFAULT_MADLEO_ART)
        self.esa_dir = Path(esa_artifacts or DEFAULT_ESA_ART)

    def _check_madleo(self) -> dict[str, Any]:
        req = ["madleo_xgboost.json", "feature_schema.json", "preprocessing_pipeline.joblib"]
        missing = [r for r in req if not (self.madleo_dir / r).exists()]
        if missing:
            return {"available": False, "artifacts_dir": str(self.madleo_dir), "missing": missing}
        schema = json.loads((self.madleo_dir / "feature_schema.json").read_text(encoding="utf-8"))
        return {
            "available": True,
            "model": "MAD-LEO-XGBoost",
            "model_version": schema.get("model_version"),
            "feature_count": len(schema.get("features", [])),
            "threshold": schema.get("decision_threshold"),
            "raan_available_in_training_tles": schema.get("raan_available_in_mission_reported_tles", False),
            "dataset_doi": schema.get("doi"),
            "xgboost_version": schema.get("xgboost_version"),
        }

    def _check_esa(self) -> dict[str, Any]:
        req = ["esa_model.json", "feature_schema.json", "preprocessing_pipeline.joblib"]
        missing = [r for r in req if not (self.esa_dir / r).exists()]
        if missing:
            return {"available": False, "artifacts_dir": str(self.esa_dir), "missing": missing}
        schema = json.loads((self.esa_dir / "feature_schema.json").read_text(encoding="utf-8"))
        return {
            "available": True,
            "model": "ESA-CDM-XGBoost",
            "model_version": schema.get("model_version"),
            "feature_count": len(schema.get("features", [])),
            "has_regressor": (self.esa_dir / "esa_regressor.json").exists(),
            "classification_threshold": schema.get("classification_threshold"),
            "target_semantics": schema.get("classification_target"),
            "prior_shift_ratio": schema.get("prior_shift_ratio"),
            "dataset_doi": schema.get("doi"),
            "xgboost_version": schema.get("xgboost_version"),
        }

    def status(self) -> dict[str, Any]:
        m = self._check_madleo()
        e = self._check_esa()
        return {
            "layer": "Indigenous SDA Shared Orbital Intelligence Layer",
            "version": self.VERSION,
            "checked_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ready_both": bool(m["available"] and e["available"]),
            "models": {"madleo": m, "esa": e},
            "scientific_guardrails": [
                "MAD-LEO outputs never feed into ESA model features.",
                "Detected maneuvers flag trajectory reassessment; never auto-declare collisions.",
                "Historical dataset metrics are strictly separated from live operational feeds.",
            ],
        }

    def assess(
        self,
        satellite_id: str,
        tle_features: dict[str, float] | None = None,
        cdm_features: dict[str, float] | None = None,
        post_maneuver_state_available: bool = False,
        observation_window: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        """Run coordinated maneuver → reassessment → conjunction risk decision-support workflow."""
        if not satellite_id or not isinstance(satellite_id, str):
            raise ValueError("satellite_id must be a non-empty string")

        from models.madleo_model import predict_madleo
        from models.esa_model import predict_esa

        timestamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        warnings: list[str] = []

        # Step 1: Independent MAD-LEO maneuver check
        m_status = self._check_madleo()
        if tle_features is None:
            maneuver_out: dict[str, Any] = {
                "model": "MAD-LEO",
                "status": "NO_TLE_INPUT",
                "probability": None,
                "reason": "No TLE orbital feature window supplied.",
            }
        elif not m_status["available"]:
            maneuver_out = {
                "model": "MAD-LEO",
                "status": "MODEL_UNAVAILABLE",
                "probability": None,
                "missing_artifacts": m_status["missing"],
            }
            warnings.append("MAD-LEO artifacts unavailable — maneuver check degraded (no score fabricated).")
        else:
            if not isinstance(tle_features, dict):
                raise ValueError("tle_features must be a mapping of feature name -> float")
            maneuver_out = predict_madleo(tle_features, self.madleo_dir)

        maneuver_detected = maneuver_out.get("status") == "DETECTED"

        # Step 2: Trajectory reassessment flag (NEVER auto-updates orbit or asserts collision!)
        if maneuver_detected:
            reassessment_out: dict[str, Any] = {
                "required": True,
                "status": "UPDATED_STATE_PROVIDED" if post_maneuver_state_available else "PENDING_POST_BURN_OBS",
                "observation_window": observation_window,
                "note": (
                    "Maneuver detected. Updated post-burn orbit/CDM supplied for independent ESA reassessment."
                    if post_maneuver_state_available
                    else "Maneuver detected. Old orbit estimate must be treated as stale until fresh post-burn "
                         "tracking observations produce an updated state."
                ),
            }
        else:
            reassessment_out = {
                "required": False,
                "status": "NOT_REQUIRED",
                "observation_window": observation_window,
                "note": "No maneuver flag raised in provided window." if maneuver_out.get("status") == "NO_MANEUVER"
                        else "Maneuver status inconclusive; continue routine tracking.",
            }

        # Step 3 & 4: Independent ESA CDM risk check (ONLY if compatible CDM features exist; NEVER uses MAD-LEO prob!)
        e_status = self._check_esa()
        if maneuver_detected and not post_maneuver_state_available:
            collision_out: dict[str, Any] = {
                "model": "ESA",
                "status": "AWAITING_UPDATED_STATE",
                "high_risk_probability": None,
                "predicted_final_log10_pc": None,
                "note": "Pre-maneuver CDM risk is stale after a detected burn; awaiting updated post-burn CDM/state.",
            }
        elif cdm_features is None:
            collision_out = {
                "model": "ESA",
                "status": "NO_CDM_INPUT",
                "high_risk_probability": None,
                "predicted_final_log10_pc": None,
                "reason": "No compatible ESA CDM feature vector supplied.",
            }
        elif not e_status["available"]:
            collision_out = {
                "model": "ESA",
                "status": "MODEL_UNAVAILABLE",
                "high_risk_probability": None,
                "predicted_final_log10_pc": None,
                "missing_artifacts": e_status["missing"],
            }
            warnings.append("ESA artifacts unavailable — collision-risk check degraded (no score fabricated).")
        else:
            if not isinstance(cdm_features, dict):
                raise ValueError("cdm_features must be a mapping of feature name -> float")
            res_e = predict_esa(cdm_features, self.esa_dir)
            collision_out = {
                "model": res_e["model"],
                "model_version": res_e["model_version"],
                "status": res_e["risk_status"],
                "target_semantics": res_e["target_semantics"],
                "high_risk_probability": res_e["high_risk_probability"],
                "predicted_final_log10_pc": res_e["predicted_final_log10_pc"],
                "threshold": res_e["threshold"],
                "missing_features_imputed": res_e["missing_features_imputed"],
                "top_shap_drivers": res_e["top_shap_drivers"],
                "time_to_tca_days": cdm_features.get("time_to_tca"),
                "miss_distance_m": cdm_features.get("miss_distance"),
            }

        # Step 5: Overall operational decision-support status
        c_stat = collision_out.get("status")
        if maneuver_detected and not post_maneuver_state_available:
            overall = "REASSESSMENT_REQUIRED"
        elif maneuver_detected and c_stat == "HIGH_RISK_CDM":
            overall = "POST_MANEUVER_HIGH_RISK_CDM_REVIEW"
        elif c_stat == "HIGH_RISK_CDM":
            overall = "HIGH_RISK_CDM_REVIEW"
        elif maneuver_detected and c_stat == "NOMINAL_CDM":
            overall = "MANEUVER_LOGGED_NOMINAL_CDM"
        elif c_stat == "NOMINAL_CDM" and maneuver_out.get("status") == "NO_MANEUVER":
            overall = "NOMINAL"
        elif c_stat == "MODEL_UNAVAILABLE" or maneuver_out.get("status") == "MODEL_UNAVAILABLE":
            overall = "DEGRADED_MISSING_MODEL"
        elif c_stat == "NOMINAL_CDM":
            overall = "NOMINAL_CDM_ONLY"
        elif maneuver_out.get("status") == "NO_MANEUVER":
            overall = "NO_MANEUVER_DETECTED"
        else:
            overall = "INSUFFICIENT_INPUT"

        return {
            "schema_version": self.VERSION,
            "assessed_at_utc": timestamp,
            "satellite_id": satellite_id,
            "maneuver_detection": maneuver_out,
            "trajectory_reassessment": reassessment_out,
            "collision_assessment": collision_out,
            "overall_status": overall,
            "warnings": warnings,
            "data_origin_note": "Inference uses independently trained historical real-data models (MAD-LEO & ESA Kelvins); "
                                "not connected to live operational satellite tracking unless fed real telemetry.",
        }
