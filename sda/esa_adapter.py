"""Canonical adapter & forensic validator for Person4_ESA real-world CDM outputs.

Preserves Person4_ESA/ untouched and enforces strict semantic separation between:
  - real ESA held-out CDM event risk records (2015-2019, doi:10.5281/zenodo.4463683, CC BY 4.0)
  - simulated synthetic EKF/conjunction records (CodeRed_Doomsday)

Supports two inputs:
  1. Packaged repo artefacts (default): Person4_ESA/esa_results/{predictions.csv, results.json, model.json}
  2. Optional raw Kelvins folder (--esa-data PATH): train_data.csv/.zip, test_data.csv, test_data_private.csv
     (not bundled in this repo; auto-detected when supplied locally).
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
from typing import Any

import numpy as np
import pandas as pd

DATASET_ID = "esa_kelvins_cdm_2015_2019"
DATASET_DOI = "10.5281/zenodo.4463683"
DATASET_LICENSE = "CC BY 4.0"
PROCESSING_VERSION = "1.0.0"

EXPECTED_PRED_COLS = [
    "event_id",
    "latest_log10_risk",
    "model_probability",
    "model_alert",
    "final_log10_risk",
    "ended_high",
]

# Semantic map of features stored inside Person4_ESA/esa_results/model.json (trained on raw CDMs)
RAW_CDM_FEATURE_GROUPS = {
    "risk_and_geometry": [
        "risk", "max_risk_estimate", "max_risk_scaling", "miss_distance",
        "relative_speed", "mahalanobis_distance",
        "relative_position_r", "relative_position_t", "relative_position_n", "time_to_tca",
    ],
    "covariance_sigma": [
        "t_sigma_r", "t_sigma_t", "t_sigma_n", "c_sigma_r", "c_sigma_t", "c_sigma_n", "c_sigma_trend",
    ],
    "tracking_and_od": [
        "c_obs_used", "c_obs_available", "c_actual_od_span", "c_weighted_rms",
        "c_time_lastob_end", "c_time_lastob_start", "n_cdm",
    ],
    "physical_and_orbit": [
        "c_cd_area_over_mass", "c_sedr", "c_span", "c_h_apo", "c_h_per", "c_j2k_inc", "t_h_per",
    ],
    "space_weather": ["F10", "AP"],
    "temporal_trends": ["risk_max", "risk_mean", "risk_std", "risk_trend", "miss_trend"],
    "object_type_onehot": ["type_debris", "type_payload", "type_rocket_body", "type_unknown"],
}


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_person4_dir(repo_root: str) -> list[dict[str, Any]]:
    base = os.path.join(repo_root, "Person4_ESA")
    rows = []
    for dp, _dns, fns in sorted(os.walk(base)):
        for fn in sorted(fns):
            full = os.path.join(dp, fn)
            rel = os.path.relpath(full, repo_root).replace("\\", "/")
            ext = os.path.splitext(fn)[1].lower()
            st = os.stat(full)
            rows.append(
                {
                    "relative_path": rel,
                    "filename": fn,
                    "extension": ext,
                    "size_bytes": int(st.st_size),
                    "sha256": sha256_file(full),
                    "category": _classify_file(rel),
                    "usable_as_direct_input": rel.endswith(("predictions.csv", "results.json", "model.json"))
                    and "esa_results/" in rel,
                }
            )
    return rows


def _classify_file(rel: str) -> str:
    if rel.endswith("predictions.csv"):
        return "derived_model_predictions_and_cdm_risk_outcomes"
    if rel.endswith("model.json"):
        return "trained_xgboost_binary_classifier_artifact"
    if rel.endswith("results.json") or rel.endswith("results.md"):
        return "aggregated_evaluation_metrics"
    if rel.endswith(".png"):
        return "precomputed_visualization"
    if rel.endswith(".py"):
        return "standalone_training_and_eval_script"
    if rel.endswith(".md"):
        return "documentation"
    return "other"


def has_raw_kelvins(esa_data_dir: str | None) -> bool:
    if not esa_data_dir or not os.path.isdir(esa_data_dir):
        return False
    tr = os.path.exists(os.path.join(esa_data_dir, "train_data.csv")) or os.path.exists(
        os.path.join(esa_data_dir, "train_data.zip")
    )
    te = os.path.exists(os.path.join(esa_data_dir, "test_data.csv"))
    ans = os.path.exists(os.path.join(esa_data_dir, "test_data_private.csv"))
    return bool(tr and te and ans)


def load_model_metadata(repo_root: str) -> dict[str, Any]:
    path = os.path.join(repo_root, "Person4_ESA", "esa_results", "model.json")
    with open(path, encoding="utf-8") as f:
        m = json.load(f)
    ln = m.get("learner", {})
    fnames = ln.get("feature_names", [])
    base_raw = ln.get("learner_model_param", {}).get("base_score", [None])
    if isinstance(base_raw, list):
        base_score = float(base_raw[0]) if base_raw else None
    else:
        base_score = float(str(base_raw).strip("[]"))
    trees = ln.get("gradient_booster", {}).get("model", {}).get("trees", [])
    return {
        "xgboost_version": m.get("version"),
        "n_features": len(fnames),
        "feature_names": fnames,
        "feature_groups": RAW_CDM_FEATURE_GROUPS,
        "objective": ln.get("objective", {}).get("name"),
        "base_score": base_score,
        "num_trees": len(trees),
        "sha256": sha256_file(path),
    }


def load_canonical_esa_predictions(repo_root: str) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Load Person4_ESA/esa_results/predictions.csv into canonical provenance-preserving schema."""
    pred_path = os.path.join(repo_root, "Person4_ESA", "esa_results", "predictions.csv")
    res_path = os.path.join(repo_root, "Person4_ESA", "esa_results", "results.json")
    df_raw = pd.read_csv(pred_path)
    with open(res_path, encoding="utf-8") as f:
        res_meta = json.load(f)

    missing_cols = [c for c in EXPECTED_PRED_COLS if c not in df_raw.columns]
    if missing_cols:
        raise ValueError(f"Missing expected columns in {pred_path}: {missing_cols}")

    n_raw = len(df_raw)
    n_dup_rows = int(df_raw.duplicated().sum())
    n_dup_ids = int(df_raw["event_id"].duplicated().sum())
    nan_counts = {c: int(df_raw[c].isna().sum()) for c in EXPECTED_PRED_COLS}
    inf_counts = {
        c: int(np.isinf(pd.to_numeric(df_raw[c], errors="coerce").to_numpy(dtype=float)).sum())
        for c in ("latest_log10_risk", "model_probability", "final_log10_risk")
    }

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out = pd.DataFrame(
        {
            "source_domain": "real_esa_test",
            "source_dataset_id": DATASET_ID,
            "source_file": "Person4_ESA/esa_results/predictions.csv",
            "source_record_id": df_raw["event_id"].astype(int),
            "original_object_id": pd.NA,
            "event_id": df_raw["event_id"].astype(int),
            "horizon_class": ">=2d_to_<1d",
            "initial_log10_pc": df_raw["latest_log10_risk"].astype(float),
            "final_log10_pc": df_raw["final_log10_risk"].astype(float),
            "delta_log10_pc": (df_raw["final_log10_risk"] - df_raw["latest_log10_risk"]).astype(float),
            "initial_high_ge_1e6": (df_raw["latest_log10_risk"] >= -6.0).astype(bool),
            "initial_high_ge_1e4": (df_raw["latest_log10_risk"] >= -4.0).astype(bool),
            "final_high_ge_1e6": df_raw["ended_high"].astype(bool),
            "final_high_ge_1e4": (df_raw["final_log10_risk"] >= -4.0).astype(bool),
            "model_probability": df_raw["model_probability"].astype(float),
            "model_alert_default": df_raw["model_alert"].astype(bool),
            "physical_collision_truth": pd.NA,  # NOT present in ESA CDM dataset!
            "label_origin": "final_cdm_log10_pc_ge_-6",
            "uncertainty_source": "unavailable_in_predictions_csv",
            "coordinate_frame": "not_applicable_scalar_pc",
            "time_standard": "not_present_in_predictions_csv",
            "unit_system": "log10_probability",
            "processing_version": PROCESSING_VERSION,
            "processing_timestamp": now_iso,
            "integration_version": "esa_hybrid_v1",
        }
    )

    quality = {
        "n_rows": int(n_raw),
        "n_unique_events": int(out["event_id"].nunique()),
        "n_duplicate_rows": n_dup_rows,
        "n_duplicate_event_ids": n_dup_ids,
        "nan_counts": nan_counts,
        "inf_counts": inf_counts,
        "latest_log10_risk_range": [float(out["initial_log10_pc"].min()), float(out["initial_log10_pc"].max())],
        "final_log10_risk_range": [float(out["final_log10_pc"].min()), float(out["final_log10_pc"].max())],
        "model_prob_range": [float(out["model_probability"].min()), float(out["model_probability"].max())],
        "n_ended_high_ge_1e6": int(out["final_high_ge_1e6"].sum()),
        "ended_high_rate": float(out["final_high_ge_1e6"].mean()),
        "train_events_from_results_json": int(res_meta["train_events"]),
        "train_high_from_results_json": int(res_meta["train_high"]),
        "train_high_rate": float(res_meta["train_high"] / res_meta["train_events"]),
        "prior_shift_ratio_test_over_train": float(
            (out["final_high_ge_1e6"].mean()) / (res_meta["train_high"] / res_meta["train_events"])
        ),
        "ended_high_matches_final_ge_m6": bool(
            ((out["final_log10_pc"] >= -6.0) == out["final_high_ge_1e6"]).all()
        ),
        "model_alert_matches_thr": bool(
            ((out["model_probability"] >= res_meta["model_threshold"]) == out["model_alert_default"]).all()
        ),
        "model_threshold": float(res_meta["model_threshold"]),
        "rule_threshold": float(res_meta["rule_threshold"]),
        "sha256_predictions_csv": sha256_file(pred_path),
        "sha256_results_json": sha256_file(res_path),
        "raw_kelvins_present": False,
        "note": "ESA `ended_high` is final CDM log10(Pc) >= -6, NOT a confirmed physical collision.",
    }
    return out, quality


def load_canonical_synthetic_events(repo_root: str) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Extract canonical event-level risk evolution from cached synthetic test runs (seeds 42-45)."""
    import glob
    import pickle

    cache_dir = os.path.join(repo_root, "outputs", "cache")
    rows = []
    used_files = []
    for seed in (42, 43, 44, 45):
        hits = glob.glob(os.path.join(cache_dir, f"seed{seed}_*_model*.pkl"))
        if not hits:
            continue
        p = max(hits, key=os.path.getmtime)
        used_files.append(os.path.relpath(p, repo_root).replace("\\", "/"))
        with open(p, "rb") as f:
            r = pickle.load(f)
        for idx, (bef, aft) in enumerate(zip(r["before"], r["after"])):
            pc_b = float(max(bef["pc"], 1e-30))
            pc_a = float(max(aft["pc"], 1e-30))
            tm = float(r["fused_true_miss"][idx])
            rows.append(
                {
                    "source_domain": "synthetic_sim_test",
                    "source_dataset_id": f"codered_sim_seed{seed}",
                    "source_file": os.path.relpath(p, repo_root).replace("\\", "/"),
                    "source_record_id": idx,
                    "event_id": int(seed * 100000 + idx),
                    "simulation_seed": int(seed),
                    "horizon_class": "0-24h_pre_vs_post_lidar",
                    "initial_log10_pc": float(np.log10(pc_b)),
                    "final_log10_pc": float(np.log10(pc_a)),
                    "delta_log10_pc": float(np.log10(pc_a) - np.log10(pc_b)),
                    "initial_high_ge_1e6": bool(pc_b >= 1e-6),
                    "initial_high_ge_1e4": bool(pc_b >= 1e-4),
                    "final_high_ge_1e6": bool(pc_a >= 1e-6),
                    "final_high_ge_1e4": bool(pc_a >= 1e-4),
                    "model_probability": float(r["ai_prob"][idx]) if r["ai_prob"] is not None else np.nan,
                    "model_alert_default": bool(
                        (pc_a >= 1e-4) or (r["ai_prob"][idx] >= r["threshold"])
                    )
                    if r["ai_prob"] is not None
                    else bool(pc_a >= 1e-4),
                    "true_miss_km": tm,
                    "physical_collision_truth": bool(tm < 0.020),
                    "dangerous_pass_truth": bool(tm < 0.200),
                    "label_origin": "simulated_ground_truth_miss_km",
                    "uncertainty_source": "ekf_joseph_form_plus_lidar",
                    "coordinate_frame": "ECI_synthetic_J2_drag",
                    "time_standard": "UTC_synthetic",
                    "unit_system": "km_s_log10_probability",
                    "processing_version": PROCESSING_VERSION,
                }
            )
    df = pd.DataFrame(rows)
    meta = {
        "n_rows": int(len(df)),
        "used_cache_files": used_files,
        "n_collision_truth": int(df["physical_collision_truth"].sum()) if len(df) else 0,
        "n_dangerous_truth": int(df["dangerous_pass_truth"].sum()) if len(df) else 0,
        "n_final_ge_1e6": int(df["final_high_ge_1e6"].sum()) if len(df) else 0,
        "n_final_ge_1e4": int(df["final_high_ge_1e4"].sum()) if len(df) else 0,
    }
    return df, meta


def ingest_raw_kelvins_summary(esa_data_dir: str) -> dict[str, Any]:
    """Optional hook: if the user supplies raw kelvins_competition_data, extract real orbital/uncertainty stats."""
    tr_path = os.path.join(esa_data_dir, "train_data.csv")
    if not os.path.exists(tr_path):
        tr_path = os.path.join(esa_data_dir, "train_data.zip")
    tr = pd.read_csv(tr_path)
    cols = [c for c in ("c_h_per", "c_h_apo", "c_j2k_inc", "t_h_per", "c_sigma_r", "c_sigma_t", "c_sigma_n", "miss_distance", "relative_speed", "c_cd_area_over_mass") if c in tr.columns]
    stats = {}
    for c in cols:
        s = pd.to_numeric(tr[c], errors="coerce").dropna()
        if len(s):
            stats[c] = {
                "count": int(len(s)),
                "median": float(s.median()),
                "p10": float(s.quantile(0.10)),
                "p90": float(s.quantile(0.90)),
            }
    return {"raw_path": esa_data_dir, "train_rows": int(len(tr)), "train_events": int(tr["event_id"].nunique()), "stats": stats}


def bayes_prior_shift(prob: np.ndarray, pi_train: float, pi_target: float) -> np.ndarray:
    """Exact Bayes prior-odds correction: logit(p') = logit(p) + logit(pi_target) - logit(pi_train)."""
    p = np.clip(np.asarray(prob, dtype=float), 1e-9, 1.0 - 1e-9)
    logit_p = np.log(p / (1.0 - p))
    shift = np.log(pi_target / (1.0 - pi_target)) - np.log(pi_train / (1.0 - pi_train))
    return 1.0 / (1.0 + np.exp(-(logit_p + shift)))


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for lo, hi in zip(bins[:-1], bins[1:]):
        mask = (y_prob >= lo) & (y_prob < hi if hi < 1.0 else y_prob <= hi)
        if mask.any():
            ece += (mask.sum() / n) * abs(float(y_true[mask].mean()) - float(y_prob[mask].mean()))
    return float(ece)


def measure_binary(alert: np.ndarray, target: np.ndarray) -> dict[str, Any]:
    a = np.asarray(alert, dtype=bool)
    y = np.asarray(target, dtype=bool)
    tp = int((a & y).sum())
    fp = int((a & ~y).sum())
    fn = int((~a & y).sum())
    tn = int((~a & ~y).sum())
    prec = tp / max(tp + fp, 1)
    rec = tp / max(tp + fn, 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-12)
    f2 = 5 * prec * rec / max(4 * prec + rec, 1e-12)
    return {
        "alerts": tp + fp,
        "caught": tp,
        "missed": fn,
        "false_alerts": fp,
        "true_negatives": tn,
        "precision": float(prec),
        "recall": float(rec),
        "f1": float(f1),
        "f2": float(f2),
    }
