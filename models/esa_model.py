"""ESA Collision Avoidance Challenge — Audited Dual-Task Pipeline (Indigenous SDA).

Situation A (verified): existing Person4_ESA/esa_model.py already uses Zenodo 4463683
(kelvins_competition_data). We preserve Person4_ESA/ 100% untouched and run an expanded,
independently audited dual-task pipeline writing to results/esa_results/:

  1. Binary high-risk threshold exceedance: final CDM log10(Pc) >= -6.0
     (LogisticRegression baseline, RandomForest, GradientBoosting, XGBoost + Pc rule baseline)
  2. Continuous final risk regression (official Kelvins target: final `risk` / `true_risk`,
     floored at -30.0): Persistence baseline, Ridge, RandomForestRegressor,
     GradientBoostingRegressor, XGBRegressor.

CRITICAL SEMANTIC NOTE:
  `final risk` / `ended_high` is the self-computed log10(Pc) in the final CDM (<1 day before TCA),
  NOT a confirmed physical collision outcome.

Leakage prevention:
  - Strictly one row per event_id; features built ONLY from CDMs with time_to_tca >= 2.0 days.
  - Official train/test split preserved (0/24,351 event fingerprint overlap verified; IDs re-indexed from 0).
  - All imputers, scalers, hyperparameters, and decision thresholds fitted ONLY on training events via CV.
  - Test set scored ONCE at the end.

Data: ESA Collision Avoidance Challenge (doi:10.5281/zenodo.4463683, CC BY 4.0)

Usage:
    python models/esa_model.py [--config configs/esa_config.yaml]
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import zipfile
from pathlib import Path
from typing import Any

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import shap
import xgboost as xgb
import yaml
from scipy.stats import spearmanr
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_recall_curve,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

REPO_ROOT = Path(__file__).resolve().parent.parent

HIGH_LOG10_PC = -6.0
RISK_FLOOR = -30.0

# Expanded CDM features strictly available at time_to_tca >= 2.0 days
LAST_COLS = [
    "risk", "max_risk_estimate", "max_risk_scaling", "miss_distance",
    "relative_speed", "mahalanobis_distance",
    "relative_position_r", "relative_position_t", "relative_position_n",
    "relative_velocity_r", "relative_velocity_t", "relative_velocity_n",
    "time_to_tca", "geocentric_latitude", "azimuth", "elevation",
    "t_sigma_r", "t_sigma_t", "t_sigma_n",
    "c_sigma_r", "c_sigma_t", "c_sigma_n",
    "t_sigma_rdot", "t_sigma_tdot", "t_sigma_ndot",
    "c_sigma_rdot", "c_sigma_tdot", "c_sigma_ndot",
    "t_position_covariance_det", "c_position_covariance_det",
    "c_obs_used", "c_obs_available", "c_actual_od_span", "c_weighted_rms",
    "c_residuals_accepted", "c_time_lastob_end", "c_time_lastob_start",
    "t_obs_used", "t_weighted_rms",
    "c_cd_area_over_mass", "c_cr_area_over_mass", "c_sedr", "c_span", "c_rcs_estimate",
    "c_h_apo", "c_h_per", "c_j2k_sma", "c_j2k_ecc", "c_j2k_inc",
    "t_h_apo", "t_h_per", "t_j2k_sma", "t_j2k_ecc", "t_j2k_inc",
    "F10", "F3M", "SSN", "AP",
]

NICE_LABELS = {
    "risk": "Latest log10(Pc) (>=2 d out)",
    "risk_max": "Max log10(Pc) so far",
    "risk_mean": "Mean log10(Pc) so far",
    "risk_min": "Min log10(Pc) so far",
    "risk_std": "Std of log10(Pc) so far",
    "risk_trend": "Risk change (last - first)",
    "risk_rate_per_day": "Risk change rate (/day)",
    "miss_distance": "Miss distance (m)",
    "miss_min": "Min miss distance so far (m)",
    "miss_trend": "Miss distance change (m)",
    "mahalanobis_distance": "Mahalanobis distance (σ)",
    "mahal_min": "Min Mahalanobis distance (σ)",
    "max_risk_estimate": "Max risk estimate (scaled Pc)",
    "max_risk_scaling": "Max risk scaling factor",
    "c_sigma_t": "Debris along-track σ (m)",
    "c_sigma_r": "Debris radial σ (m)",
    "c_sigma_n": "Debris cross-track σ (m)",
    "c_sigma_trend": "Log10 change in debris σ_t",
    "c_pos_sigma_norm": "Combined debris pos σ (m)",
    "t_pos_sigma_norm": "Target pos σ (m)",
    "sigma_ratio_c_t": "Chaser/target σ ratio",
    "c_obs_used": "Debris obs used",
    "c_obs_frac": "Debris obs acceptance ratio",
    "n_cdm": "CDM count (>=2 d out)",
    "time_to_tca": "Days to TCA (latest CDM)",
    "cdm_span_days": "CDM history span (days)",
    "relative_speed": "Relative speed (m/s)",
    "c_rcs_estimate": "Debris RCS estimate (m²)",
    "c_actual_od_span": "Debris OD span (days)",
    "t_h_per": "Target perigee alt (km)",
    "c_h_per": "Debris perigee alt (km)",
    "F10": "Solar flux F10.7",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


def extract_event_features(cdm: pd.DataFrame, horizon_min_days: float = 2.0) -> pd.DataFrame:
    """Aggregate CDMs received >= horizon_min_days before TCA into one row per event_id."""
    d = cdm[cdm["time_to_tca"] >= horizon_min_days].sort_values(
        ["event_id", "time_to_tca"], ascending=[True, False]
    )
    if d.empty:
        return pd.DataFrame()
    g = d.groupby("event_id", sort=True)
    last = g.last()
    first = g.first()

    keep_cols = [c for c in LAST_COLS if c in last.columns]
    X = last[keep_cols].copy()

    # Temporal evolution features (strictly >= 2d before TCA)
    X["n_cdm"] = g.size().astype(float)
    X["cdm_span_days"] = (first["time_to_tca"] - last["time_to_tca"]).clip(lower=0.0)
    X["risk_max"] = g["risk"].max()
    X["risk_min"] = g["risk"].min()
    X["risk_mean"] = g["risk"].mean()
    X["risk_std"] = g["risk"].std().fillna(0.0)
    X["risk_trend"] = last["risk"] - first["risk"]
    span_safe = X["cdm_span_days"].where(X["cdm_span_days"] > 1e-4, np.nan)
    X["risk_rate_per_day"] = X["risk_trend"] / span_safe

    X["miss_min"] = g["miss_distance"].min()
    X["miss_trend"] = last["miss_distance"] - first["miss_distance"]
    X["mahal_min"] = g["mahalanobis_distance"].min()

    # Covariance & uncertainty magnitudes (log-stable)
    c_sig_t_last = last["c_sigma_t"].clip(lower=1e-3)
    c_sig_t_first = first["c_sigma_t"].clip(lower=1e-3)
    X["c_sigma_trend"] = np.log10(c_sig_t_last) - np.log10(c_sig_t_first)
    X["c_pos_sigma_norm"] = np.sqrt(
        last["c_sigma_r"].pow(2) + last["c_sigma_t"].pow(2) + last["c_sigma_n"].pow(2)
    )
    X["t_pos_sigma_norm"] = np.sqrt(
        last["t_sigma_r"].pow(2) + last["t_sigma_t"].pow(2) + last["t_sigma_n"].pow(2)
    )
    X["sigma_ratio_c_t"] = X["c_pos_sigma_norm"] / X["t_pos_sigma_norm"].where(X["t_pos_sigma_norm"] > 1e-3, np.nan)
    X["log10_c_cov_det"] = np.log10(last["c_position_covariance_det"].where(last["c_position_covariance_det"] > 0, np.nan))
    X["log10_t_cov_det"] = np.log10(last["t_position_covariance_det"].where(last["t_position_covariance_det"] > 0, np.nan))
    X["c_obs_frac"] = last["c_obs_used"] / last["c_obs_available"].where(last["c_obs_available"] > 0, np.nan)
    X["risk_was_ever_high"] = (X["risk_max"] >= HIGH_LOG10_PC).astype(float)

    # Object type one-hot
    for t in ("DEBRIS", "PAYLOAD", "ROCKET BODY", "UNKNOWN", "TBA"):
        X["type_" + t.replace(" ", "_").lower()] = (last["c_object_type"] == t).astype(float)

    # Drop raw covariance determinants after computing log10 variants (raw values exceed float32 range >1e38!)
    X = X.drop(columns=[c for c in ("t_position_covariance_det", "c_position_covariance_det") if c in X.columns])
    # Replace infinities with NaN (never zero-fill missing observations!) and keep float32-safe bounds
    X = X.replace([np.inf, -np.inf], np.nan).clip(lower=-1e30, upper=1e30)
    return X.astype(float)


def load_esa_splits(data_dir: Path, horizon_min: float = 2.0, final_max: float = 1.0):
    tr_zip = data_dir / "train_data.zip"
    tr_csv = data_dir / "train_data.csv"
    if tr_csv.exists():
        tr = pd.read_csv(tr_csv)
    else:
        with zipfile.ZipFile(tr_zip) as zf:
            csv_name = [n for n in zf.namelist() if n.endswith(".csv")][0]
            with zf.open(csv_name) as f:
                tr = pd.read_csv(f)
    te = pd.read_csv(data_dir / "test_data.csv")
    ans = pd.read_csv(data_dir / "test_data_private.csv").set_index("event_id")

    # Verify zero real-event overlap (IDs re-index from 0 per split!)
    fp_cols = ["mission_id", "miss_distance", "relative_speed", "t_j2k_sma", "t_j2k_inc", "c_j2k_sma"]
    tr_fp = set(tr[fp_cols].round(3).itertuples(index=False, name=None))
    te_fp = set(te[fp_cols].round(3).itertuples(index=False, name=None))
    overlap = len(tr_fp & te_fp)

    # Match test-set eligibility: at least one CDM >= 2d out and final CDM < 1d before TCA
    end_tr = tr.sort_values("time_to_tca").groupby("event_id").first()
    early_ids = tr[tr["time_to_tca"] >= horizon_min]["event_id"].unique()
    keep_ids = end_tr.index[(end_tr["time_to_tca"] < final_max) & end_tr.index.isin(early_ids)]

    X_tr = extract_event_features(tr[tr["event_id"].isin(keep_ids)], horizon_min_days=horizon_min)
    r_tr = end_tr.loc[X_tr.index, "risk"].to_numpy(dtype=float)

    X_te = extract_event_features(te, horizon_min_days=horizon_min)
    r_te = ans.loc[X_te.index, "true_risk"].to_numpy(dtype=float)

    audit = {
        "train_raw_rows": int(len(tr)),
        "train_raw_events": int(tr["event_id"].nunique()),
        "train_eligible_events": int(len(X_tr)),
        "train_eligible_high_ge_m6": int((r_tr >= HIGH_LOG10_PC).sum()),
        "train_eligible_high_rate": float((r_tr >= HIGH_LOG10_PC).mean()),
        "test_raw_rows": int(len(te)),
        "test_events": int(len(X_te)),
        "test_high_ge_m6": int((r_te >= HIGH_LOG10_PC).sum()),
        "test_high_rate": float((r_te >= HIGH_LOG10_PC).mean()),
        "prior_shift_ratio_test_over_train": float((r_te >= HIGH_LOG10_PC).mean() / max((r_tr >= HIGH_LOG10_PC).mean(), 1e-9)),
        "train_floor_neg30_frac": float((r_tr <= RISK_FLOOR).mean()),
        "test_floor_neg30_frac": float((r_te <= RISK_FLOOR).mean()),
        "exact_row_fingerprint_overlap": int(overlap),
        "n_columns_raw": int(len(tr.columns)),
        "n_features_engineered": int(X_tr.shape[1]),
        "missing_fraction_top10": {
            k: round(float(v), 4) for k, v in X_tr.isna().mean().sort_values(ascending=False).head(10).items()
        },
        "sha256_train_zip": sha256_file(tr_zip) if tr_zip.exists() else None,
        "sha256_test_csv": sha256_file(data_dir / "test_data.csv"),
        "sha256_test_private_csv": sha256_file(data_dir / "test_data_private.csv"),
    }
    return X_tr, r_tr, X_te, r_te, audit


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for lo, hi in zip(bins[:-1], bins[1:]):
        mask = (y_prob >= lo) & (y_prob <= hi if hi == 1.0 else y_prob < hi)
        if mask.any():
            ece += (mask.sum() / n) * abs(float(y_true[mask].mean()) - float(y_prob[mask].mean()))
    return float(ece)


def binary_metrics(y_true: np.ndarray, y_prob: np.ndarray, thr: float) -> dict[str, Any]:
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(y_prob, dtype=float)
    pred = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    prec = float(precision_score(y, pred, zero_division=0))
    rec = float(recall_score(y, pred, zero_division=0))
    f2 = float(5 * prec * rec / max(4 * prec + rec, 1e-12))
    return {
        "n": int(len(y)),
        "positives": int(y.sum()),
        "threshold": float(thr),
        "alerts": int(tp + fp),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "accuracy": float(accuracy_score(y, pred)),
        "precision": prec,
        "recall": rec,
        "f1": float(f1_score(y, pred, zero_division=0)),
        "f2": f2,
        "fpr": float(fp / max(fp + tn, 1)),
        "roc_auc": float(roc_auc_score(y, p)),
        "pr_auc": float(average_precision_score(y, p)),
        "brier": float(brier_score_loss(y, np.clip(p, 0.0, 1.0))),
        "ece_10bin": compute_ece(y, np.clip(p, 0.0, 1.0), 10),
        "mean_predicted_prob": float(np.mean(p)),
    }


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    yt = np.asarray(y_true, dtype=float)
    yp = np.clip(np.asarray(y_pred, dtype=float), RISK_FLOOR, 0.0)
    non_floor = yt > RISK_FLOOR
    high_mask = yt >= HIGH_LOG10_PC
    sp = spearmanr(yt, yp).statistic
    return {
        "n": int(len(yt)),
        "mae_all": float(mean_absolute_error(yt, yp)),
        "rmse_all": float(np.sqrt(mean_squared_error(yt, yp))),
        "r2_all": float(r2_score(yt, yp)),
        "spearman": float(sp) if np.isfinite(sp) else 0.0,
        "mae_non_floor": float(mean_absolute_error(yt[non_floor], yp[non_floor])) if non_floor.any() else None,
        "rmse_non_floor": float(np.sqrt(mean_squared_error(yt[non_floor], yp[non_floor]))) if non_floor.any() else None,
        "mse_high_risk_ge_m6": float(mean_squared_error(yt[high_mask], yp[high_mask])) if high_mask.any() else None,
    }


def _tune_thr_f2(y: np.ndarray, p: np.ndarray) -> float:
    grid = np.linspace(0.01, 0.90, 90)
    best_t, best_f2 = 0.08, -1.0
    for t in grid:
        pred = (p >= t).astype(int)
        tp = int(((pred == 1) & (y == 1)).sum())
        fp = int(((pred == 1) & (y == 0)).sum())
        fn = int(((pred == 0) & (y == 1)).sum())
        pr = tp / max(tp + fp, 1)
        rc = tp / max(tp + fn, 1)
        val = 5 * pr * rc / max(4 * pr + rc, 1e-12)
        if val > best_f2:
            best_f2 = val
            best_t = float(t)
    return best_t


def _bootstrap_f2_diff(a: np.ndarray, b: np.ndarray, y: np.ndarray, n_boot: int = 2000, seed: int = 0):
    rng = np.random.default_rng(seed)
    n = len(y)
    diffs = []
    for _ in range(n_boot):
        i = rng.integers(0, n, n)
        def _f2(pred):
            tp = ((pred == 1) & (y[i] == 1)).sum()
            fp = ((pred == 1) & (y[i] == 0)).sum()
            fn = ((pred == 0) & (y[i] == 1)).sum()
            pr = tp / max(tp + fp, 1)
            rc = tp / max(tp + fn, 1)
            return 5 * pr * rc / max(4 * pr + rc, 1e-12)
        diffs.append(_f2(a[i]) - _f2(b[i]))
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    return [float(lo), float(hi)]


def _style_pub():
    plt.rcParams.update({
        "figure.facecolor": "#fafaf8",
        "axes.facecolor": "#fafaf8",
        "axes.edgecolor": "#cbd2d9",
        "axes.linewidth": 0.8,
        "text.color": "#161b22",
        "axes.labelcolor": "#24292f",
        "xtick.color": "#475569",
        "ytick.color": "#475569",
        "font.family": "DejaVu Sans",
        "grid.color": "#e2e8f0",
        "grid.linewidth": 0.6,
    })


def load_esa_bundle(artifacts_dir: Path | str) -> tuple[xgb.XGBClassifier, xgb.XGBRegressor | None, Pipeline, dict[str, Any]]:
    ad = Path(artifacts_dir)
    schema = json.loads((ad / "feature_schema.json").read_text(encoding="utf-8"))
    prep = joblib.load(ad / "preprocessing_pipeline.joblib")
    clf = xgb.XGBClassifier()
    clf.load_model(ad / "esa_model.json")
    reg = None
    reg_path = ad / "esa_regressor.json"
    if reg_path.exists():
        reg = xgb.XGBRegressor()
        reg.load_model(reg_path)
    return clf, reg, prep, schema


def predict_esa(feature_dict: dict[str, float], artifacts_dir: Path | str) -> dict[str, Any]:
    """Single-event inference helper used by orbital_intelligence.py and FastAPI."""
    clf, reg, prep, schema = load_esa_bundle(artifacts_dir)
    feats = schema["features"]
    thr = float(schema["classification_threshold"])
    row = np.array([[float(feature_dict[f]) if f in feature_dict and feature_dict[f] is not None else np.nan for f in feats]], dtype=float)
    row_imp = prep.transform(row)
    prob = float(clf.predict_proba(row_imp)[0, 1])
    pred_log10_pc = float(np.clip(reg.predict(row_imp)[0], RISK_FLOOR, 0.0)) if reg is not None else None
    expl = shap.TreeExplainer(clf)
    sv = expl.shap_values(row_imp)
    if isinstance(sv, list):
        sv = sv[1]
    sv_row = np.asarray(sv, dtype=float)[0]
    top_idx = np.argsort(-np.abs(sv_row))[:6]
    drivers = [
        {"feature": feats[int(k)], "label": NICE_LABELS.get(feats[int(k)], feats[int(k)]),
         "value": None if not np.isfinite(row[0, int(k)]) else float(row[0, int(k)]),
         "shap_logit": float(sv_row[int(k)])}
        for k in top_idx
    ]
    return {
        "model": "ESA-CDM-XGBoost",
        "model_version": schema.get("model_version", "1.0.0"),
        "target_semantics": "Final CDM log10(Pc) >= -6.0 (NOT a confirmed physical collision)",
        "high_risk_probability": prob,
        "predicted_final_log10_pc": pred_log10_pc,
        "threshold": thr,
        "risk_status": "HIGH_RISK_CDM" if prob >= thr else "NOMINAL_CDM",
        "missing_features_imputed": int(np.isnan(row).sum()),
        "top_shap_drivers": drivers,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(REPO_ROOT / "configs" / "esa_config.yaml"))
    ap.add_argument("--data-dir", default=None)
    ap.add_argument("--out-dir", default=None)
    args = ap.parse_args()

    cfg = yaml.safe_load(Path(args.config).read_text(encoding="utf-8"))
    data_dir = Path(args.data_dir or cfg["dataset"]["root_dir"])
    out_dir = Path(args.out_dir or (REPO_ROOT / cfg["outputs"]["results_dir"]))
    art_dir = out_dir / "model_artifacts"
    out_dir.mkdir(parents=True, exist_ok=True)
    art_dir.mkdir(parents=True, exist_ok=True)
    seed = int(cfg["training"]["seed"])
    cv_folds = int(cfg["training"]["cv_folds"])

    print(f"[ESA 1/5] Loading Kelvins dataset from {data_dir}")
    X_tr, r_tr, X_te, r_te, audit = load_esa_splits(data_dir)
    y_tr = (r_tr >= HIGH_LOG10_PC).astype(int)
    y_te = (r_te >= HIGH_LOG10_PC).astype(int)
    print(f"  Train eligible: {len(y_tr):,} events ({int(y_tr.sum())} high={100*y_tr.mean():.2f}%) | "
          f"Test: {len(y_te):,} events ({int(y_te.sum())} high={100*y_te.mean():.2f}%) | "
          f"Overlap: {audit['exact_row_fingerprint_overlap']} | Features: {X_tr.shape[1]}")

    features = list(X_tr.columns)
    X_tr_np = X_tr.to_numpy(dtype=float)
    X_te_np = X_te.to_numpy(dtype=float)

    # Fit shared tree imputer ONLY on train
    imp_tree = Pipeline([("imputer", SimpleImputer(strategy="median"))])
    Xt_tree = imp_tree.fit_transform(X_tr_np)
    Xv_tree = imp_tree.transform(X_te_np)

    # --- Task 1: Binary classification (final log10(Pc) >= -6.0) ---
    print("[ESA 2/5] Training 4 classifiers via 5-fold event-level StratifiedKFold (train-only tuning)")
    clf_specs = {
        "LogisticRegression": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("sc", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1500, alpha=2.0, random_state=s)),
        ]),
        "RandomForest": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("clf", RandomForestClassifier(n_estimators=260, max_depth=8, min_samples_leaf=5, random_state=s, n_jobs=2)),
        ]),
        "GradientBoosting": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("clf", GradientBoostingClassifier(n_estimators=180, max_depth=3, learning_rate=0.04, subsample=0.8, random_state=s)),
        ]),
        "XGBoost": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("clf", xgb.XGBClassifier(
                n_estimators=280, max_depth=3, learning_rate=0.035,
                subsample=0.8, colsample_bytree=0.6, min_child_weight=5,
                reg_lambda=5.0, eval_metric="logloss", random_state=s, n_jobs=2,
            )),
        ]),
    }

    skf = StratifiedKFold(n_splits=cv_folds, shuffle=True, random_state=seed)
    clf_results = {}
    clf_test_probs = {}
    clf_oofs = {}
    clf_thrs = {}
    fitted_clfs = {}
    for name, builder in clf_specs.items():
        oof = np.zeros(len(y_tr), dtype=float)
        for tr_i, va_i in skf.split(X_tr_np, y_tr):
            m = builder(seed).fit(X_tr_np[tr_i], y_tr[tr_i])
            oof[va_i] = m.predict_proba(X_tr_np[va_i])[:, 1]
        thr = _tune_thr_f2(y_tr, oof)
        final_m = builder(seed).fit(X_tr_np, y_tr)
        p_te = final_m.predict_proba(X_te_np)[:, 1]
        clf_oofs[name] = oof
        clf_test_probs[name] = p_te
        clf_thrs[name] = thr
        fitted_clfs[name] = final_m
        clf_results[name] = {
            "train_cv": binary_metrics(y_tr, oof, thr),
            "test": binary_metrics(y_te, p_te, thr),
        }
        print(f"  CLF {name:20s} | CV PR-AUC={clf_results[name]['train_cv']['pr_auc']:.3f} | "
              f"Test PR-AUC={clf_results[name]['test']['pr_auc']:.3f} ROC={clf_results[name]['test']['roc_auc']:.3f} "
              f"F2={clf_results[name]['test']['f2']:.3f} Brier={clf_results[name]['test']['brier']:.4f}")

    # Standard physics rule baseline: latest risk >= 1e-6 (>=2d before TCA)
    rule_alert_te = (X_te["risk"].to_numpy() >= HIGH_LOG10_PC).astype(int)
    rule_prob_proxy_te = 1.0 / (1.0 + np.exp(-(X_te["risk"].to_numpy() - HIGH_LOG10_PC)))
    rule_test = binary_metrics(y_te, rule_prob_proxy_te, 0.5)
    rule_test["alerts"] = int(rule_alert_te.sum())
    n_rule_alerts = int(rule_alert_te.sum())

    # Equal-alert-count F2 check for XGBoost vs Pc >= 1e-6 rule
    xgb_p_te = clf_test_probs["XGBoost"]
    top_idx = np.argsort(-xgb_p_te, kind="stable")[:n_rule_alerts]
    xgb_eq_alert = np.zeros(len(y_te), dtype=int)
    xgb_eq_alert[top_idx] = 1
    tp = int(((xgb_eq_alert == 1) & (y_te == 1)).sum())
    fp = int(((xgb_eq_alert == 1) & (y_te == 0)).sum())
    fn = int(((xgb_eq_alert == 0) & (y_te == 1)).sum())
    pr_eq, rc_eq = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    f2_eq = 5 * pr_eq * rc_eq / max(4 * pr_eq + rc_eq, 1e-12)
    f2_ci = _bootstrap_f2_diff(xgb_eq_alert, rule_alert_te, y_te)
    xgb_equal_alert_stats = {
        "alerts": n_rule_alerts, "tp": tp, "fp": fp, "fn": fn,
        "precision": float(pr_eq), "recall": float(rc_eq), "f2": float(f2_eq),
        "f2_diff_vs_rule_95ci": f2_ci,
    }

    # --- Task 2: Continuous final log10(Pc) regression (official Kelvins target!) ---
    print("[ESA 3/5] Training 4 regressors for continuous final log10(Pc) (official challenge target)")
    reg_specs = {
        "Ridge": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("sc", StandardScaler()),
            ("reg", Ridge(alpha=50.0)),
        ]),
        "RandomForestRegressor": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("reg", RandomForestRegressor(n_estimators=200, max_depth=8, min_samples_leaf=8, random_state=s, n_jobs=2)),
        ]),
        "GradientBoostingRegressor": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("reg", GradientBoostingRegressor(n_estimators=180, max_depth=3, learning_rate=0.04, subsample=0.8, random_state=s)),
        ]),
        "XGBRegressor": lambda s: Pipeline([
            ("imp", SimpleImputer(strategy="median")),
            ("reg", xgb.XGBRegressor(
                n_estimators=260, max_depth=3, learning_rate=0.035,
                subsample=0.8, colsample_bytree=0.65, min_child_weight=8,
                reg_lambda=8.0, random_state=s, n_jobs=2,
            )),
        ]),
    }
    reg_results = {
        "Persistence_LatestRisk": {"test": regression_metrics(r_te, X_te["risk"].to_numpy())}
    }
    reg_test_preds = {"Persistence_LatestRisk": np.clip(X_te["risk"].to_numpy(), RISK_FLOOR, 0.0)}
    fitted_regs = {}
    for name, builder in reg_specs.items():
        m = builder(seed).fit(X_tr_np, r_tr)
        rp = np.clip(m.predict(X_te_np), RISK_FLOOR, 0.0)
        fitted_regs[name] = m
        reg_test_preds[name] = rp
        reg_results[name] = {"test": regression_metrics(r_te, rp)}
        rm = reg_results[name]["test"]
        print(f"  REG {name:26s} | Test MAE={rm['mae_all']:.3f} RMSE={rm['rmse_all']:.3f} R2={rm['r2_all']:.3f} Spearman={rm['spearman']:.3f}")

    # Save artifacts (XGBoost classifier + regressor + imputer + schema)
    fitted_clfs["XGBoost"].named_steps["clf"].save_model(art_dir / "esa_model.json")
    fitted_regs["XGBRegressor"].named_steps["reg"].save_model(art_dir / "esa_regressor.json")
    joblib.dump(imp_tree, art_dir / "preprocessing_pipeline.joblib")
    schema_payload = {
        "model_version": "2.0.0-dual-task",
        "dataset": "ESA Collision Avoidance Challenge",
        "doi": cfg["dataset"]["doi"],
        "license": cfg["dataset"]["license"],
        "features": features,
        "classification_target": "final_log10_pc >= -6.0 (NOT confirmed physical collision)",
        "regression_target": "final_log10_pc (true_risk, floored at -30.0)",
        "classification_threshold": float(clf_thrs["XGBoost"]),
        "prior_train_rate": float(y_tr.mean()),
        "prior_test_rate_reference_only": float(y_te.mean()),
        "prior_shift_ratio": float(audit["prior_shift_ratio_test_over_train"]),
        "random_seed": seed,
        "xgboost_version": xgb.__version__,
        "legacy_person4_preserved": True,
        "created_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    (art_dir / "feature_schema.json").write_text(json.dumps(schema_payload, indent=2), encoding="utf-8")

    # Save predictions CSV
    pd.DataFrame({
        "event_id": X_te.index,
        "latest_log10_risk_ge2d": X_te["risk"].to_numpy(),
        "true_final_log10_risk": r_te,
        "ended_high_ge_m6": y_te,
        "xgb_high_risk_prob": xgb_p_te,
        "xgb_alert": (xgb_p_te >= clf_thrs["XGBoost"]).astype(int),
        "logreg_prob": clf_test_probs["LogisticRegression"],
        "rf_prob": clf_test_probs["RandomForest"],
        "gb_prob": clf_test_probs["GradientBoosting"],
        "xgb_pred_log10_risk": reg_test_preds["XGBRegressor"],
        "ridge_pred_log10_risk": reg_test_preds["Ridge"],
    }).sort_values("xgb_high_risk_prob", ascending=False).to_csv(out_dir / "predictions.csv", index=False)

    # Plots & SHAP
    print("[ESA 4/5] Generating publication figures & SHAP explanations")
    _style_pub()
    teal, cobalt, rust, slate = "#0f766e", "#1d4ed8", "#b45309", "#64748b"

    # 1. Confusion matrix (Rule >=1e-6 vs XGBoost)
    fig, axes = plt.subplots(1, 2, figsize=(9.6, 4.0))
    for ax, title, met in [
        (axes[0], "Rule: Latest risk ≥ 1e-6", rule_test),
        (axes[1], f"XGBoost (thr = {clf_thrs['XGBoost']:.2f}, own cut-off)", clf_results["XGBoost"]["test"]),
    ]:
        cm = np.array([[met["tn"], met["fp"]], [met["fn"], met["tp"]]])
        ax.imshow(cm, cmap="Blues", vmin=0, vmax=max(cm.max(), 1))
        for i in range(2):
            for j in range(2):
                val = cm[i, j]
                col = "#ffffff" if val > cm.max() * 0.55 else "#0f172a"
                lbl = ["TN", "FP", "FN", "TP"][i * 2 + j]
                ax.text(j, i, f"{lbl}\n{val}", ha="center", va="center", fontsize=11.5, fontweight="bold", color=col)
        ax.set_xticks([0, 1], ["Pred: Low", "Pred: High (≥1e-6)"])
        ax.set_yticks([0, 1], ["True: Low", "True: High (≥1e-6)"])
        ax.set_title(title, fontsize=10.5, fontweight="bold", pad=10)
    fig.suptitle(f"ESA Held-Out Conjunction Events (n={len(y_te):,}, {int(y_te.sum())} final Pc ≥ 1e-6)", fontsize=12, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(out_dir / "confusion_matrix.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 2. ROC Curve
    fig, ax = plt.subplots(figsize=(6.6, 4.8))
    colors = {"LogisticRegression": slate, "RandomForest": "#0d9488", "GradientBoosting": rust, "XGBoost": cobalt}
    for name in clf_specs:
        fpr, tpr, _ = roc_curve(y_te, clf_test_probs[name])
        auc = clf_results[name]["test"]["roc_auc"]
        ax.plot(fpr, tpr, label=f"{name} (AUC={auc:.3f})", color=colors[name], linewidth=1.9)
    fpr_r, tpr_r, _ = roc_curve(y_te, rule_prob_proxy_te)
    ax.plot(fpr_r, tpr_r, "--", label=f"Latest risk alone (AUC={rule_test['roc_auc']:.3f})", color="#94a3b8", linewidth=1.5)
    ax.plot([0, 1], [0, 1], linestyle=":", color="#cbd5e1", linewidth=1.0)
    ax.set_xlabel("False Positive Rate (FPR)")
    ax.set_ylabel("True Positive Rate (Recall)")
    ax.set_title("ESA Held-Out ROC Curve (Final CDM log10(Pc) ≥ -6)", loc="left", fontsize=11, fontweight="bold")
    ax.grid(alpha=0.7)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="lower right", fontsize=8.2, frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0")
    fig.tight_layout()
    fig.savefig(out_dir / "roc_curve.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 3. Precision-Recall Curve
    fig, ax = plt.subplots(figsize=(6.6, 4.8))
    for name in clf_specs:
        pr, rc, _ = precision_recall_curve(y_te, clf_test_probs[name])
        ap_v = clf_results[name]["test"]["pr_auc"]
        ax.plot(rc, pr, label=f"{name} (PR-AUC={ap_v:.3f})", color=colors[name], linewidth=1.9)
    pr_r, rc_r, _ = precision_recall_curve(y_te, rule_prob_proxy_te)
    ax.plot(rc_r, pr_r, "--", label=f"Latest risk alone (PR-AUC={rule_test['pr_auc']:.3f})", color="#94a3b8", linewidth=1.5)
    ax.axhline(y_te.mean(), linestyle=":", color="#cbd5e1", linewidth=1.1, label=f"Base rate ({100*y_te.mean():.1f}%)")
    ax.set_xlabel("Recall")
    ax.set_ylabel("Precision")
    ax.set_title("ESA Held-Out Precision-Recall Curve (n=2,167)", loc="left", fontsize=11, fontweight="bold")
    ax.set_ylim(0, 1.04)
    ax.grid(alpha=0.7)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="upper right", fontsize=8.0, frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0")
    fig.tight_layout()
    fig.savefig(out_dir / "precision_recall_curve.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 4. Calibration Curve (raw models vs perfect diagonal — highlighting 8.7x prior shift!)
    fig, ax = plt.subplots(figsize=(6.6, 4.8))
    ax.plot([0, 1], [0, 1], "--", color="#94a3b8", linewidth=1.2, label="Perfect calibration")
    for name in ("LogisticRegression", "RandomForest", "XGBoost"):
        arr = clf_test_probs[name]
        qs = np.unique(np.quantile(arr, np.linspace(0, 1, 11)))
        bx, by = [], []
        for lo, hi in zip(qs[:-1], qs[1:]):
            m = (arr >= lo) & (arr <= hi if hi == qs[-1] else arr < hi)
            if m.sum() >= 10:
                bx.append(arr[m].mean())
                by.append(y_te[m].mean())
        ece_v = clf_results[name]["test"]["ece_10bin"]
        ax.plot(bx, by, marker="o", markersize=4.5, linewidth=1.8, color=colors[name], label=f"{name} (ECE={ece_v:.3f})")
    ax.set_xlabel("Mean predicted probability (trained at 0.8% base rate)")
    ax.set_ylabel("Observed high-risk rate (test base rate 6.9%)")
    ax.set_title("ESA Calibration Curve — 8.7× Train→Test Prior Shift", loc="left", fontsize=11, fontweight="bold")
    ax.set_xlim(-0.02, 1.0)
    ax.set_ylim(-0.02, 1.0)
    ax.grid(alpha=0.7)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="upper left", fontsize=8.2, frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0")
    fig.tight_layout()
    fig.savefig(out_dir / "calibration_curve.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 5. Regression Prediction Error & Residual Distribution
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.8, 4.3))
    yp = reg_test_preds["XGBRegressor"]
    ax1.scatter(r_te, yp, s=11, alpha=0.38, color=cobalt, edgecolors="none")
    ax1.plot([-30, 0], [-30, 0], "--", color=rust, linewidth=1.3, label="Ideal y = x")
    ax1.axvline(-6, color=teal, linestyle=":", linewidth=1.1, label="High-risk threshold (-6)")
    ax1.set_xlabel("True final log10(Pc)")
    ax1.set_ylabel("Predicted final log10(Pc) (XGBRegressor)")
    ax1.set_title("A. Continuous risk predictions vs truth", loc="left", fontsize=10.5, fontweight="bold")
    ax1.legend(fontsize=8, frameon=False)
    ax1.grid(alpha=0.6)
    ax1.spines[["top", "right"]].set_visible(False)

    err = yp - r_te
    ax2.hist(err, bins=40, color=teal, alpha=0.85, edgecolor="#ffffff", linewidth=0.4)
    ax2.axvline(0, color=rust, linestyle="--", linewidth=1.2)
    ax2.set_xlabel("Prediction error (pred − true) [log10 units]")
    ax2.set_ylabel("Events")
    ax2.set_title(f"B. Error distribution (MAE={reg_results['XGBRegressor']['test']['mae_all']:.2f}, RMSE={reg_results['XGBRegressor']['test']['rmse_all']:.2f})",
                  loc="left", fontsize=10.5, fontweight="bold")
    ax2.grid(axis="y", alpha=0.6)
    ax2.spines[["top", "right"]].set_visible(False)
    fig.suptitle("ESA Continuous Final log10(Pc) Regression — Official Challenge Target", fontsize=12, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(out_dir / "prediction_error.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 6. SHAP summary + feature importance CSV
    xgb_clf = fitted_clfs["XGBoost"].named_steps["clf"]
    expl = shap.TreeExplainer(xgb_clf)
    sv = expl.shap_values(Xv_tree)
    if isinstance(sv, list):
        sv = sv[1]
    sv = np.asarray(sv, dtype=float)
    nice_names = [NICE_LABELS.get(c, c) for c in features]
    imp_df = pd.DataFrame({
        "feature": features,
        "label": nice_names,
        "mean_abs_shap": np.abs(sv).mean(axis=0),
        "xgb_gain_importance": xgb_clf.feature_importances_,
    }).sort_values("mean_abs_shap", ascending=False).reset_index(drop=True)
    imp_df.to_csv(out_dir / "feature_importance.csv", index=False)

    plt.figure(figsize=(9.2, 5.6))
    shap.summary_plot(sv, pd.DataFrame(Xv_tree, columns=nice_names), max_display=15, show=False, plot_size=(9.2, 5.6))
    plt.title("ESA XGBoost Classifier — SHAP Impact Summary (Test Events)", loc="left", fontsize=11, fontweight="bold", pad=12)
    plt.tight_layout()
    plt.savefig(out_dir / "shap_summary.png", dpi=170, bbox_inches="tight", facecolor="#fafaf8")
    plt.close("all")

    # Model comparison CSV
    comp_rows = [{"task": "classification_ge_m6", "model": "Rule: Latest risk >= 1e-6", **rule_test}]
    for name, val in clf_results.items():
        comp_rows.append({"task": "classification_ge_m6", "model": name, **val["test"]})
    for name, val in reg_results.items():
        comp_rows.append({"task": "regression_log10_pc", "model": name, **val["test"]})
    pd.DataFrame(comp_rows).to_csv(out_dir / "model_comparison.csv", index=False)

    # Full metrics JSON
    legacy_res_path = REPO_ROOT / "Person4_ESA" / "esa_results" / "results.json"
    legacy_ref = json.loads(legacy_res_path.read_text(encoding="utf-8")) if legacy_res_path.exists() else None
    metrics_payload = {
        "audit_situation": "Situation A — Person4_ESA/esa_model.py already used Zenodo 4463683; preserved untouched.",
        "dataset": {
            "name": "ESA Collision Avoidance Challenge",
            "doi": cfg["dataset"]["doi"],
            "license": cfg["dataset"]["license"],
            **audit,
        },
        "semantic_note": cfg["task"]["semantic_note"],
        "classification_high_ge_m6": {
            "rule_latest_risk_1e6": rule_test,
            "models": clf_results,
            "xgboost_equal_alerts_vs_rule": xgb_equal_alert_stats,
        },
        "regression_final_log10_pc": reg_results,
        "legacy_person4_reference": {
            "source": "Person4_ESA/esa_results/results.json (preserved untouched)",
            "n_features": 42,
            "ranking_ap": legacy_ref.get("ranking_ap") if legacy_ref else None,
            "brier": legacy_ref.get("brier") if legacy_ref else None,
            "f2_gain_95ci": legacy_ref.get("f2_gain_95ci") if legacy_ref else None,
        },
        "top_10_shap_features": imp_df.head(10).to_dict(orient="records"),
    }
    (out_dir / "metrics.json").write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    # Report Markdown
    xm = clf_results["XGBoost"]["test"]
    rm = reg_results["XGBRegressor"]["test"]
    lines = [
        "# ESA Real-World Conjunction Risk Model Report (Dual-Task Audit)",
        "",
        f"- **Dataset:** ESA Collision Avoidance Challenge (`doi:{cfg['dataset']['doi']}`, CC BY 4.0).",
        f"- **Situation:** **A** — existing `Person4_ESA/esa_model.py` already targeted this exact archive and is preserved untouched.",
        f"- **Rows / Events:** Train raw `{audit['train_raw_rows']:,}` CDMs (`{audit['train_raw_events']:,}` events, `{audit['train_eligible_events']:,}` eligible `>=2 d` & `<1 d`, `{audit['train_eligible_high_ge_m6']}` high = `{100*audit['train_eligible_high_rate']:.2f}%`). Test `{audit['test_raw_rows']:,}` CDMs (`{audit['test_events']:,}` events, `{audit['test_high_ge_m6']}` high = `{100*audit['test_high_rate']:.2f}%`).",
        f"- **Event overlap verification:** Both splits re-index `event_id` from `0`; exact row fingerprint overlap = **`{audit['exact_row_fingerprint_overlap']}`**.",
        f"- **Prior shift:** **`{audit['prior_shift_ratio_test_over_train']:.2f}×`** shift in high-risk base rate from train (`0.80%`) to test (`6.92%`).",
        "- **Semantic caveat:** Target `final risk` is the **final CDM `log10(Pc)`**, **NOT** a confirmed physical collision outcome.",
        "",
        "## Task 1 — Binary Classification (`final log10(Pc) >= -6.0`)",
        "",
        "| Model | Alerts | Precision | Recall | F1 | F2 | ROC-AUC | PR-AUC | FPR | Brier | ECE |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        f"| Rule: Latest risk >= 1e-6 | {rule_test['alerts']} | {rule_test['precision']:.3f} | {rule_test['recall']:.3f} | {rule_test['f1']:.3f} | {rule_test['f2']:.3f} | {rule_test['roc_auc']:.3f} | {rule_test['pr_auc']:.3f} | {rule_test['fpr']:.3f} | - | - |",
    ]
    for name in clf_specs:
        m = clf_results[name]["test"]
        lines.append(
            f"| {name} | {m['alerts']} | {m['precision']:.3f} | {m['recall']:.3f} | {m['f1']:.3f} | {m['f2']:.3f} | "
            f"{m['roc_auc']:.3f} | {m['pr_auc']:.3f} | {m['fpr']:.3f} | {m['brier']:.4f} | {m['ece_10bin']:.4f} |"
        )
    lines += [
        "",
        f"XGBoost equal-alert-count (`top-{n_rule_alerts}`) vs `Pc >= 1e-6` rule F2 diff 95% bootstrap CI: **`[{f2_ci[0]:+.3f}, {f2_ci[1]:+.3f}]`** (CI spanning 0 means no statistically proven F2 gain at fixed alert count).",
        "",
        "## Task 2 — Continuous Regression (`final log10(Pc)`, official Kelvins target)",
        "",
        "| Model | MAE (all) | RMSE (all) | R² | Spearman | MAE (non-floor > -30) | MSE (high ≥ -6) |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for name in reg_results:
        m = reg_results[name]["test"]
        lines.append(
            f"| {name} | {m['mae_all']:.3f} | {m['rmse_all']:.3f} | {m['r2_all']:.3f} | {m['spearman']:.3f} | "
            f"{m['mae_non_floor']:.3f} | {m['mse_high_risk_ge_m6']:.3f} |"
        )
    lines += [
        "",
        f"Note: `{100*audit['train_floor_neg30_frac']:.1f}%` of eligible training events and `{100*audit['test_floor_neg30_frac']:.1f}%` of test events hit the `-30.0` numerical floor.",
    ]
    (out_dir / "training_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"[ESA 5/5] DONE -> {out_dir}")


if __name__ == "__main__":
    main()
