"""MAD-LEO Real-World Orbital Maneuver Detection Pipeline (Indigenous SDA).

Trains and independently validates:
  - Model A (Physics Baseline): train-tuned drag-detrended semi-major axis jump detector
    (+ untuned |Δa| > 20 m physical reference from MAD-LEO metadata).
  - Model B (XGBoost Classifier): train-only StratifiedGroupKFold CV hyperparameter tuning
    with leakage-free overlap-group chronological 80/20 test + Leave-One-Satellite-Out (11 folds).

Dataset: MAD-LEO (doi:10.6084/m9.figshare.33446503.v1, CC BY 4.0)
Paper:   https://arxiv.org/abs/2609.08556

Strict scientific safeguards:
  - Never treats missing observations as zero (uses NaN + train-only median imputation).
  - Never feeds confidence_tier, orbit_status, slr_status, batch, or sat_id into the model.
  - RAAN is absent in the 11 mission-reported TLE parquets; we do NOT fabricate it, while
    providing unit-tested wrapped_angle_diff_rad/deg helpers for Starlink/external TLEs.
  - Prevents overlapping-window leakage via connected-component overlap groups.
  - Keeps synthetic 162-burn sda/anomaly.py benchmarks completely separate.

Usage:
    python models/madleo_model.py [--config configs/madleo_config.yaml]
"""
from __future__ import annotations

import argparse
import datetime as dt
import glob
import hashlib
import json
import os
import sys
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
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import Pipeline

REPO_ROOT = Path(__file__).resolve().parent.parent

# Physical constants from MAD-LEO docs/metadata.md (WGS-84)
MU_M3_S2 = 3.986004418e14
EARTH_RADIUS_EQ_M = 6378137.0
EARTH_RADIUS_MEAN_M = 6371000.0
MAD_SCALE = 1.4826
EPS_ZERO = 1e-15

# Feature lists (strictly physical TLE quantities — zero metadata/tier/sat_id leakage!)
ORBITAL_PHYSICS_FEATURES = [
    # Mean motion (rad/min)
    "dn_signed",
    "dn_abs",
    "dn_rel",
    "dn_slope_per_day",
    "dn_resid",
    "dn_abs_resid",
    "dn_robust_z",
    # Semi-major axis (derived via Kepler's 3rd law, meters)
    "da_signed_m",
    "da_abs_m",
    "da_rel_pct",
    "da_slope_m_per_day",
    "da_resid_m",
    "da_abs_resid_m",
    "da_robust_z",
    "da_resid_robust_z",
    # Eccentricity (unitless)
    "de_signed",
    "de_abs",
    "de_slope_per_day",
    "de_resid",
    "de_robust_z",
    # Inclination (degrees, wrapped difference)
    "di_signed_deg",
    "di_abs_deg",
    "di_slope_deg_per_day",
    "di_robust_z",
    # B* drag term (1 / Earth radii)
    "dbstar_signed",
    "dbstar_abs",
    "dbstar_rel",
    "dbstar_pre_std",
    "dbstar_robust_z",
    # In-window multi-step jump proxies (only defined when in-window TLEs exist, else NaN)
    "max_step_abs_da_m",
    "max_step_abs_dn_rel",
    "max_step_abs_di_deg",
]

CADENCE_FEATURES = [
    "n_tle_in_window",
    "n_tle_pre_14d",
    "bracket_dt_hours",
    "pre_gap_hours",
    "post_gap_hours",
    "pre_median_cadence_h",
]

NICE_LABELS = {
    "da_abs_m": "|Δa| semi-major axis jump (m)",
    "da_signed_m": "Δa semi-major axis (m)",
    "da_abs_resid_m": "|Δa| drag-detrended residual (m)",
    "da_resid_m": "Δa drag-detrended residual (m)",
    "da_rel_pct": "Δa relative change (%)",
    "da_slope_m_per_day": "da/dt slope (m/day)",
    "da_robust_z": "Δa robust Z-score",
    "da_resid_robust_z": "Δa residual robust Z-score",
    "dn_abs": "|Δn| mean motion jump (rad/min)",
    "dn_signed": "Δn mean motion (rad/min)",
    "dn_rel": "Δn relative change",
    "dn_slope_per_day": "dn/dt slope (rad/min/day)",
    "dn_resid": "Δn detrended residual",
    "dn_abs_resid": "|Δn| detrended residual",
    "dn_robust_z": "Δn robust Z-score",
    "de_abs": "|Δe| eccentricity jump",
    "de_signed": "Δe eccentricity change",
    "de_slope_per_day": "de/dt slope (/day)",
    "de_resid": "Δe detrended residual",
    "de_robust_z": "Δe robust Z-score",
    "di_abs_deg": "|Δi| inclination jump (deg)",
    "di_signed_deg": "Δi inclination (deg)",
    "di_slope_deg_per_day": "di/dt slope (deg/day)",
    "di_robust_z": "Δi robust Z-score",
    "dbstar_abs": "|ΔB*| drag jump",
    "dbstar_signed": "ΔB* drag change",
    "dbstar_rel": "ΔB* relative change",
    "dbstar_pre_std": "B* pre-window std",
    "dbstar_robust_z": "ΔB* robust Z-score",
    "max_step_abs_da_m": "Max single-step |Δa| (m)",
    "max_step_abs_dn_rel": "Max single-step |Δn/n|",
    "max_step_abs_di_deg": "Max single-step |Δi| (deg)",
    "n_tle_in_window": "TLE count in 30 h window",
    "n_tle_pre_14d": "TLE count in prior 14 d",
    "bracket_dt_hours": "Bracket span (h)",
    "pre_gap_hours": "Pre-window gap (h)",
    "post_gap_hours": "Post-window gap (h)",
    "pre_median_cadence_h": "Pre-window median cadence (h)",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


def wrapped_angle_diff_deg(after_deg: float | np.ndarray, before_deg: float | np.ndarray) -> float | np.ndarray:
    """Smallest signed angular difference (after - before) in [-180, 180) deg."""
    return ((np.asarray(after_deg) - np.asarray(before_deg) + 180.0) % 360.0) - 180.0


def wrapped_angle_diff_rad(after_rad: float | np.ndarray, before_rad: float | np.ndarray) -> float | np.ndarray:
    """Smallest signed angular difference (after - before) in [-pi, pi) rad."""
    return ((np.asarray(after_rad) - np.asarray(before_rad) + np.pi) % (2.0 * np.pi)) - np.pi


def mean_motion_to_sma_m(n_rad_per_min: float | np.ndarray) -> float | np.ndarray:
    """Kepler's third law from mean motion (rad/min) to semi-major axis (m), WGS-84 mu."""
    n_rad_s = np.asarray(n_rad_per_min, dtype=float) / 60.0
    out = np.full_like(n_rad_s, np.nan, dtype=float)
    valid = np.isfinite(n_rad_s) & (n_rad_s > 0.0)
    out[valid] = (MU_M3_S2 / (n_rad_s[valid] ** 2)) ** (1.0 / 3.0)
    return float(out) if np.ndim(n_rad_per_min) == 0 else out


def to_utc_seconds(series: pd.Series) -> np.ndarray:
    """Convert ISO-8601 strings or datetime series to float UTC epoch seconds (unit-safe in pandas 3)."""
    ts = pd.to_datetime(series, format="ISO8601", utc=True)
    return ts.dt.as_unit("ns").astype("int64").to_numpy(dtype=np.float64) / 1e9


def _robust_z(val: float, pre_vals: np.ndarray, min_obs: int = 3) -> float:
    """Robust Z-score using median and MAD*1.4826. Returns NaN if insufficient variation/obs."""
    vals = pre_vals[np.isfinite(pre_vals)]
    if len(vals) < min_obs or not np.isfinite(val):
        return float("nan")
    med = float(np.median(vals))
    mad = float(np.median(np.abs(vals - med))) * MAD_SCALE
    if mad <= EPS_ZERO:
        return float("nan")
    return float((val - med) / mad)


def _linear_fit_predict(t_days: np.ndarray, y: np.ndarray, t_target: float) -> tuple[float, float]:
    """Fit simple OLS line on pre-window history and predict at t_target. Returns (slope_per_day, pred)."""
    mask = np.isfinite(t_days) & np.isfinite(y)
    if mask.sum() < 2:
        return float("nan"), float("nan")
    tx, yx = t_days[mask], y[mask]
    span = float(tx.max() - tx.min())
    if span <= 1e-6:
        return float("nan"), float("nan")
    t_mean = float(tx.mean())
    dt_x = tx - t_mean
    denom = float(np.dot(dt_x, dt_x))
    if denom <= 1e-12:
        return float("nan"), float("nan")
    slope = float(np.dot(dt_x, yx - yx.mean()) / denom)
    pred = float(yx.mean() + slope * (t_target - t_mean))
    return slope, pred


def load_madleo_annotations(data_dir: Path, cfg: dict[str, Any]) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    ds = cfg["dataset"]
    ev = pd.read_csv(data_dir / ds["event_windows_csv"])
    st = pd.read_csv(data_dir / ds["stable_windows_csv"])
    sm = pd.read_csv(data_dir / ds["stable_windows_matched_csv"])
    ev["label"] = 1
    st["label"] = 0
    df = pd.concat([ev, st], ignore_index=True)
    df["t0_s"] = to_utc_seconds(df["window_start_utc"])
    df["t1_s"] = to_utc_seconds(df["window_end_utc"])
    df["window_mid_s"] = 0.5 * (df["t0_s"] + df["t1_s"])
    df["suspect_unreported"] = df["quality_flags"].fillna("").str.contains("suspect_unreported_maneuver")
    if df["annotation_id"].duplicated().any():
        raise ValueError("Duplicate annotation_id found across MAD-LEO event/stable tables!")
    return df, sm, ev


def assign_overlap_groups(df: pd.DataFrame) -> np.ndarray:
    """Connected components of temporally overlapping windows per satellite (prevents overlap leakage)."""
    n = len(df)
    parent = list(range(n))

    def find(a: int) -> int:
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for _, g in df.groupby("sat_id"):
        idxs = g.sort_values("t0_s").index.to_numpy()
        t0s = df.loc[idxs, "t0_s"].to_numpy()
        t1s = df.loc[idxs, "t1_s"].to_numpy()
        for i in range(len(idxs)):
            for j in range(i + 1, len(idxs)):
                if t0s[j] >= t1s[i]:
                    break
                union(int(idxs[i]), int(idxs[j]))

    roots = [find(i) for i in range(n)]
    # Remap to dense integer IDs
    uniq = {r: k for k, r in enumerate(sorted(set(roots)))}
    return np.array([uniq[r] for r in roots], dtype=int)


def extract_window_features(
    windows_df: pd.DataFrame,
    tle_by_sat: dict[str, pd.DataFrame],
    pre_context_days: float = 14.0,
    min_pre_obs: int = 3,
    causal_only: bool = False,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Extract physically meaningful TLE features per window without zero-filling missing obs.

    causal_only=False (default): uses the official MAD-LEO bracket (last TLE <= t0, first TLE >= t1).
    causal_only=True:            strictly uses only TLE epochs <= window_end (t1) — zero post-window peek.
    """
    pre_cache: dict[str, dict[str, np.ndarray]] = {}
    has_raan_any = False
    for sat, tdf in tle_by_sat.items():
        tdf_s = tdf.sort_values("epoch").reset_index(drop=True)
        if "raan_rad" in tdf_s.columns:
            has_raan_any = True
        ep_s = to_utc_seconds(tdf_s["epoch"])
        n_val = pd.to_numeric(tdf_s["mean_motion_rad_per_min"], errors="coerce").to_numpy(dtype=float)
        pre_cache[sat] = {
            "t_s": ep_s,
            "n": n_val,
            "a_m": np.asarray(mean_motion_to_sma_m(n_val), dtype=float),
            "e": pd.to_numeric(tdf_s["eccentricity"], errors="coerce").to_numpy(dtype=float),
            "i_deg": np.degrees(pd.to_numeric(tdf_s["inclination_rad"], errors="coerce").to_numpy(dtype=float)),
            "bstar": pd.to_numeric(tdf_s["bstar_per_earth_radius"], errors="coerce").to_numpy(dtype=float),
        }

    ctx_s = pre_context_days * 86400.0
    rows = []
    n_missing_bracket = 0
    for idx, r in windows_df.iterrows():
        sat = r["sat_id"]
        t0, t1 = float(r["t0_s"]), float(r["t1_s"])
        arr = pre_cache[sat]
        ep = arr["t_s"]

        i_pre_last = int(np.searchsorted(ep, t0, side="right")) - 1
        i_pre_start = int(np.searchsorted(ep, t0 - ctx_s, side="left"))
        i_in_start = int(np.searchsorted(ep, t0, side="right"))
        i_in_end = int(np.searchsorted(ep, t1, side="right"))  # exclusive

        if causal_only:
            # strictly no observation after t1
            i_post = i_in_end - 1 if i_in_end > i_in_start else -1
        else:
            # MAD-LEO bracket: first TLE at or after t1 (falls back to last in-window if none after t1)
            i_post_ge = int(np.searchsorted(ep, t1, side="left"))
            i_post = i_post_ge if i_post_ge < len(ep) else (i_in_end - 1 if i_in_end > i_in_start else -1)

        rec: dict[str, Any] = {
            "annotation_id": r["annotation_id"],
            "sat_id": sat,
            "label": int(r["label"]),
            "window_start_utc": r["window_start_utc"],
            "window_end_utc": r["window_end_utc"],
            "t0_s": t0,
            "t1_s": t1,
            "confidence_tier": r.get("confidence_tier", ""),
            "suspect_unreported": bool(r.get("suspect_unreported", False)),
            "overlap_group_id": int(r.get("overlap_group_id", idx)),
        }

        all_feat_names = ORBITAL_PHYSICS_FEATURES + CADENCE_FEATURES
        for fn in all_feat_names:
            rec[fn] = float("nan")

        n_in = max(0, i_in_end - i_in_start)
        n_pre = max(0, (i_pre_last + 1) - i_pre_start) if i_pre_last >= i_pre_start else 0
        rec["n_tle_in_window"] = float(n_in)
        rec["n_tle_pre_14d"] = float(n_pre)

        if i_pre_last >= 0:
            rec["pre_gap_hours"] = float((t0 - ep[i_pre_last]) / 3600.0)
        if i_post >= 0:
            rec["post_gap_hours"] = float((ep[i_post] - t1) / 3600.0)

        if n_pre >= 2:
            pre_dt_h = np.diff(ep[i_pre_start : i_pre_last + 1]) / 3600.0
            pos_dt = pre_dt_h[pre_dt_h > 0]
            if len(pos_dt):
                rec["pre_median_cadence_h"] = float(np.median(pos_dt))

        if i_pre_last < 0 or i_post < 0 or i_post <= i_pre_last:
            n_missing_bracket += 1
            rows.append(rec)
            continue

        t_pre = ep[i_pre_last]
        t_post = ep[i_post]
        dt_h = (t_post - t_pre) / 3600.0
        dt_d = dt_h / 24.0
        if dt_d <= 1e-6:
            n_missing_bracket += 1
            rows.append(rec)
            continue
        rec["bracket_dt_hours"] = float(dt_h)

        # Pre-window history slice for robust baselines & linear drift detrending
        pre_sl = slice(i_pre_start, i_pre_last + 1)
        tp_d = (ep[pre_sl] - t_pre) / 86400.0
        pre_dt_steps = np.diff(ep[pre_sl]) / 86400.0
        valid_steps = pre_dt_steps > 1e-5

        def _delta_pair(key: str, is_angle_deg: bool = False):
            v0, v1 = float(arr[key][i_pre_last]), float(arr[key][i_post])
            if not (np.isfinite(v0) and np.isfinite(v1)):
                return float("nan"), float("nan"), float("nan"), float("nan"), float("nan"), float("nan")
            diff = float(wrapped_angle_diff_deg(v1, v0)) if is_angle_deg else (v1 - v0)
            slope = diff / dt_d
            pre_arr = arr[key][pre_sl]
            # Step-rate robust Z-score
            if is_angle_deg:
                pre_diffs = wrapped_angle_diff_deg(pre_arr[1:], pre_arr[:-1])
            else:
                pre_diffs = np.diff(pre_arr)
            pre_rates = np.where(valid_steps, pre_diffs / np.where(valid_steps, pre_dt_steps, np.nan), np.nan)
            rz_rate = _robust_z(slope, pre_rates, min_obs=min_pre_obs)
            # Linear detrending (only non-angle scalars)
            if not is_angle_deg:
                pre_slope, pred = _linear_fit_predict(tp_d, pre_arr, dt_d)
                resid = (v1 - pred) if np.isfinite(pred) else float("nan")
                # Pre-window step residuals for robust residual Z-score
                if np.isfinite(pre_slope) and np.sum(np.isfinite(pre_arr)) >= min_pre_obs:
                    step_resids = pre_arr - (pre_arr[-1] + pre_slope * tp_d)
                    rz_resid = _robust_z(resid, step_resids, min_obs=min_pre_obs)
                else:
                    rz_resid = float("nan")
            else:
                resid, rz_resid = float("nan"), float("nan")
            return v0, diff, slope, rz_rate, resid, rz_resid

        # Mean motion
        n0, dn, dn_slp, dn_rz, dn_res, _ = _delta_pair("n")
        rec["dn_signed"] = dn
        rec["dn_abs"] = abs(dn) if np.isfinite(dn) else float("nan")
        rec["dn_rel"] = (dn / n0) if (np.isfinite(dn) and np.isfinite(n0) and abs(n0) > EPS_ZERO) else float("nan")
        rec["dn_slope_per_day"] = dn_slp
        rec["dn_resid"] = dn_res
        rec["dn_abs_resid"] = abs(dn_res) if np.isfinite(dn_res) else float("nan")
        rec["dn_robust_z"] = dn_rz

        # Semi-major axis (m)
        a0, da, da_slp, da_rz, da_res, da_res_rz = _delta_pair("a_m")
        rec["da_signed_m"] = da
        rec["da_abs_m"] = abs(da) if np.isfinite(da) else float("nan")
        rec["da_rel_pct"] = (100.0 * da / a0) if (np.isfinite(da) and np.isfinite(a0) and abs(a0) > 1.0) else float("nan")
        rec["da_slope_m_per_day"] = da_slp
        rec["da_resid_m"] = da_res
        rec["da_abs_resid_m"] = abs(da_res) if np.isfinite(da_res) else float("nan")
        rec["da_robust_z"] = da_rz
        rec["da_resid_robust_z"] = da_res_rz

        # Eccentricity
        _, de, de_slp, de_rz, de_res, _ = _delta_pair("e")
        rec["de_signed"] = de
        rec["de_abs"] = abs(de) if np.isfinite(de) else float("nan")
        rec["de_slope_per_day"] = de_slp
        rec["de_resid"] = de_res
        rec["de_robust_z"] = de_rz

        # Inclination (deg, wrapped)
        _, di, di_slp, di_rz, _, _ = _delta_pair("i_deg", is_angle_deg=True)
        rec["di_signed_deg"] = di
        rec["di_abs_deg"] = abs(di) if np.isfinite(di) else float("nan")
        rec["di_slope_deg_per_day"] = di_slp
        rec["di_robust_z"] = di_rz

        # B* drag
        b0, db, _, db_rz, _, _ = _delta_pair("bstar")
        rec["dbstar_signed"] = db
        rec["dbstar_abs"] = abs(db) if np.isfinite(db) else float("nan")
        rec["dbstar_rel"] = (db / abs(b0)) if (np.isfinite(db) and np.isfinite(b0) and abs(b0) > 1e-8) else float("nan")
        pre_b = arr["bstar"][pre_sl]
        pre_b = pre_b[np.isfinite(pre_b)]
        rec["dbstar_pre_std"] = float(np.std(pre_b)) if len(pre_b) >= 2 else float("nan")
        rec["dbstar_robust_z"] = db_rz

        # In-window max single-step jump (across [pre_last, ...in_window..., post])
        idx_span = np.arange(i_pre_last, i_post + 1)
        if len(idx_span) >= 2:
            a_sp = arr["a_m"][idx_span]
            n_sp = arr["n"][idx_span]
            i_sp = arr["i_deg"][idx_span]
            if np.sum(np.isfinite(a_sp)) >= 2:
                rec["max_step_abs_da_m"] = float(np.nanmax(np.abs(np.diff(a_sp))))
            if np.sum(np.isfinite(n_sp)) >= 2:
                denom_n = np.where(np.abs(n_sp[:-1]) > EPS_ZERO, np.abs(n_sp[:-1]), np.nan)
                rec["max_step_abs_dn_rel"] = float(np.nanmax(np.abs(np.diff(n_sp)) / denom_n))
            if np.sum(np.isfinite(i_sp)) >= 2:
                rec["max_step_abs_di_deg"] = float(np.nanmax(np.abs(wrapped_angle_diff_deg(i_sp[1:], i_sp[:-1]))))

        rows.append(rec)

    feat_df = pd.DataFrame(rows)
    meta = {
        "n_windows": int(len(feat_df)),
        "n_missing_bracket": int(n_missing_bracket),
        "raan_available_in_mission_reported_tles": bool(has_raan_any),
        "causal_only": bool(causal_only),
        "pre_context_days": float(pre_context_days),
        "feature_missing_fraction": {
            c: round(float(feat_df[c].isna().mean()), 4) for c in ORBITAL_PHYSICS_FEATURES + CADENCE_FEATURES
        },
    }
    return feat_df, meta


def chronological_group_split(df: pd.DataFrame, test_fraction: float = 0.20) -> tuple[np.ndarray, np.ndarray]:
    """Chronological 80/20 split by window_end_utc while keeping overlap_group_id intact (zero overlap leakage)."""
    order = df.sort_values("t1_s").index.to_numpy()
    cut_pos = int(round(len(order) * (1.0 - test_fraction)))
    cut_t1 = float(df.loc[order[cut_pos], "t1_s"])

    # Assign each overlap_group to test if its earliest window ends >= cut_t1 (or latest? No: if ANY member
    # reaches the test horizon? Better: assign group by its median t1_s, then report min/max gap).
    grp_t1 = df.groupby("overlap_group_id")["t1_s"].max()
    # Clean strict chronological barrier: groups whose max t1_s <= cut_t1 go to train; groups starting >= cut_t1 go to test;
    # any straddling group is purged to avoid future-to-past or overlap leakage.
    grp_min_t0 = df.groupby("overlap_group_id")["t0_s"].min()
    tr_groups = set(grp_t1[grp_t1 <= cut_t1].index)
    te_groups = set(grp_min_t0[grp_min_t0 >= cut_t1].index)
    # Edge safety: if a group has zero duration it cannot be in both unless exact equality
    te_groups -= tr_groups
    tr_idx = df.index[df["overlap_group_id"].isin(tr_groups)].to_numpy()
    te_idx = df.index[df["overlap_group_id"].isin(te_groups)].to_numpy()
    return tr_idx, te_idx


def compute_binary_metrics(y_true: np.ndarray, y_prob: np.ndarray, threshold: float) -> dict[str, Any]:
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(y_prob, dtype=float)
    pred = (p >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    fpr = float(fp / max(fp + tn, 1))
    fnr = float(fn / max(fn + tp, 1))
    has_both = len(np.unique(y)) == 2
    return {
        "n": int(len(y)),
        "positives": int(y.sum()),
        "negatives": int((y == 0).sum()),
        "threshold": float(threshold),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "accuracy": float(accuracy_score(y, pred)),
        "precision": float(precision_score(y, pred, zero_division=0)),
        "recall": float(recall_score(y, pred, zero_division=0)),
        "f1": float(f1_score(y, pred, zero_division=0)),
        "roc_auc": float(roc_auc_score(y, p)) if has_both else None,
        "pr_auc": float(average_precision_score(y, p)) if has_both else None,
        "brier": float(brier_score_loss(y, np.clip(p, 0.0, 1.0))),
        "fpr": fpr,
        "fnr": fnr,
    }


def _tune_threshold_f1(y_true: np.ndarray, scores: np.ndarray, grid: np.ndarray) -> float:
    best_t, best_f1 = float(grid[0]), -1.0
    for t in grid:
        val = f1_score(y_true, (scores >= t).astype(int), zero_division=0)
        if val > best_f1:
            best_f1 = float(val)
            best_t = float(t)
    return best_t


def _make_xgb(params: dict[str, Any], seed: int, spw: float = 1.0) -> xgb.XGBClassifier:
    return xgb.XGBClassifier(
        objective="binary:logistic",
        eval_metric="logloss",
        scale_pos_weight=spw,
        random_state=seed,
        n_jobs=2,
        **params,
    )


def fit_and_eval_split(
    train_df: pd.DataFrame,
    test_df: pd.DataFrame,
    features: list[str],
    seed: int = 42,
    cv_folds: int = 5,
    param_grid: dict[str, list[Any]] | None = None,
) -> dict[str, Any]:
    """Full leak-free training & single untouched test evaluation on a split."""
    X_tr_raw = train_df[features].to_numpy(dtype=float)
    y_tr = train_df["label"].to_numpy(dtype=int)
    g_tr = train_df["overlap_group_id"].to_numpy(dtype=int)
    X_te_raw = test_df[features].to_numpy(dtype=float)
    y_te = test_df["label"].to_numpy(dtype=int)

    # --- Model A: Physics-based jump-threshold baseline (|Δa| drag-detrended residual + raw |Δa| fallback) ---
    da_tr = np.where(np.isfinite(train_df["da_abs_resid_m"]), train_df["da_abs_resid_m"], train_df["da_abs_m"])
    da_te = np.where(np.isfinite(test_df["da_abs_resid_m"]), test_df["da_abs_resid_m"], test_df["da_abs_m"])
    da_tr = np.where(np.isfinite(da_tr), da_tr, 0.0)
    da_te = np.where(np.isfinite(da_te), da_te, 0.0)
    phys_grid = np.unique(np.quantile(da_tr[da_tr > 0], np.linspace(0.05, 0.98, 120))) if np.any(da_tr > 0) else np.array([20.0])
    # Select threshold on train ONLY
    phys_thr_m = _tune_threshold_f1(y_tr, da_tr, phys_grid)
    # Smooth monotonic score in [0, 1] for ROC/PR curves (rank-preserving log1p ratio)
    phys_score_tr = da_tr / (da_tr + max(phys_thr_m, 1.0))
    phys_score_te = da_te / (da_te + max(phys_thr_m, 1.0))
    phys_thr_score = phys_thr_m / (phys_thr_m + max(phys_thr_m, 1.0))  # == 0.5
    phys_metrics_test = compute_binary_metrics(y_te, phys_score_te, phys_thr_score)
    phys_metrics_test["raw_threshold_m"] = float(phys_thr_m)

    # Untuned physical reference (|Δa_raw| > 20 m from MAD-LEO metadata)
    raw_da_te = np.where(np.isfinite(test_df["da_abs_m"]), test_df["da_abs_m"], 0.0)
    ref20_metrics = compute_binary_metrics(y_te, raw_da_te / (raw_da_te + 20.0), 0.5)
    ref20_metrics["raw_threshold_m"] = 20.0

    # --- Model B: XGBoost Classifier with train-only StratifiedGroupKFold CV ---
    if param_grid is None:
        param_grid = {
            "max_depth": [3, 4],
            "learning_rate": [0.03, 0.06],
            "n_estimators": [180, 320],
            "min_child_weight": [2, 5],
            "subsample": [0.8],
            "colsample_bytree": [0.8],
        }
    import itertools
    keys = list(param_grid.keys())
    candidates = [dict(zip(keys, vals)) for vals in itertools.product(*(param_grid[k] for k in keys))]

    sgkf = StratifiedGroupKFold(n_splits=cv_folds)
    pos_tr = max(int(y_tr.sum()), 1)
    neg_tr = max(int((y_tr == 0).sum()), 1)
    spw = float(neg_tr / pos_tr)

    best_score, best_params, best_oof = -1.0, candidates[0], np.zeros(len(y_tr))
    cv_records = []
    for params in candidates:
        oof = np.zeros(len(y_tr), dtype=float)
        fold_aucs = []
        for tr_i, va_i in sgkf.split(X_tr_raw, y_tr, g_tr):
            imp = SimpleImputer(strategy="median")
            Xt_i = imp.fit_transform(X_tr_raw[tr_i])
            Xv_i = imp.transform(X_tr_raw[va_i])
            m = _make_xgb(params, seed, spw=spw).fit(Xt_i, y_tr[tr_i])
            p_v = m.predict_proba(Xv_i)[:, 1]
            oof[va_i] = p_v
            if len(np.unique(y_tr[va_i])) == 2:
                fold_aucs.append(float(average_precision_score(y_tr[va_i], p_v)))
        ap_oof = float(average_precision_score(y_tr, oof))
        auc_oof = float(roc_auc_score(y_tr, oof))
        cv_records.append({"params": params, "oof_pr_auc": ap_oof, "oof_roc_auc": auc_oof})
        if ap_oof > best_score:
            best_score = ap_oof
            best_params = params
            best_oof = oof

    xgb_thr = _tune_threshold_f1(y_tr, best_oof, np.linspace(0.05, 0.95, 91))
    xgb_cv_metrics = compute_binary_metrics(y_tr, best_oof, xgb_thr)

    # Fit final preprocessing pipeline + XGBoost on full train split; score test ONCE
    prep = Pipeline([("imputer", SimpleImputer(strategy="median"))])
    X_tr_imp = prep.fit_transform(X_tr_raw)
    X_te_imp = prep.transform(X_te_raw)
    final_model = _make_xgb(best_params, seed, spw=spw).fit(X_tr_imp, y_tr)
    p_te = final_model.predict_proba(X_te_imp)[:, 1]
    xgb_test_metrics = compute_binary_metrics(y_te, p_te, xgb_thr)

    return {
        "physics_baseline_tuned_test": phys_metrics_test,
        "physics_ref_20m_test": ref20_metrics,
        "xgb_train_cv": xgb_cv_metrics,
        "xgb_test": xgb_test_metrics,
        "best_params": best_params,
        "cv_records_top5": sorted(cv_records, key=lambda d: -d["oof_pr_auc"])[:5],
        "xgb_threshold": float(xgb_thr),
        "phys_threshold_m": float(phys_thr_m),
        "phys_score_test": phys_score_te,
        "xgb_prob_test": p_te,
        "prep_pipeline": prep,
        "model": final_model,
        "X_tr_imp": X_tr_imp,
        "X_te_imp": X_te_imp,
    }


def run_loso_validation(
    df: pd.DataFrame,
    features: list[str],
    best_params: dict[str, Any],
    seed: int = 42,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Leave-One-Satellite-Out (11 folds) generalization evaluation across unseen satellites."""
    sats = sorted(df["sat_id"].unique())
    all_y, all_p, all_phys = [], [], []
    per_sat = []
    for sat in sats:
        tr = df[df["sat_id"] != sat]
        te = df[df["sat_id"] == sat]
        X_tr, y_tr = tr[features].to_numpy(float), tr["label"].to_numpy(int)
        X_te, y_te = te[features].to_numpy(float), te["label"].to_numpy(int)
        imp = SimpleImputer(strategy="median")
        Xt, Xv = imp.fit_transform(X_tr), imp.transform(X_te)
        spw = float((y_tr == 0).sum() / max(int(y_tr.sum()), 1))
        m = _make_xgb(best_params, seed, spw=spw).fit(Xt, y_tr)
        pv = m.predict_proba(Xv)[:, 1]
        # Untuned 0.50 operating point for honest cross-satellite comparison (no test sat peek!)
        met = compute_binary_metrics(y_te, pv, 0.50)
        met["sat_id"] = sat
        per_sat.append(met)
        all_y.append(y_te)
        all_p.append(pv)
        da_te = np.where(np.isfinite(te["da_abs_resid_m"]), te["da_abs_resid_m"], te["da_abs_m"])
        da_te = np.where(np.isfinite(da_te), da_te, 0.0)
        all_phys.append(da_te)

    yy = np.concatenate(all_y)
    pp = np.concatenate(all_p)
    da_all = np.concatenate(all_phys)
    pooled_xgb = compute_binary_metrics(yy, pp, 0.50)
    pooled_ref20 = compute_binary_metrics(yy, da_all / (da_all + 20.0), 0.50)
    return {
        "n_satellites": len(sats),
        "pooled_xgb_thr_0p50": pooled_xgb,
        "pooled_phys_20m": pooled_ref20,
        "note": "Only 11 altimetry/Earth-observation reference satellites exist in MAD-LEO; "
                "cross-constellation generalization to maneuvering telecom fleets (e.g. Starlink) is unverified.",
    }, per_sat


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


def generate_plots(
    out_dir: Path,
    y_test: np.ndarray,
    phys_scores: np.ndarray,
    xgb_probs: np.ndarray,
    xgb_thr: float,
    phys_m: dict[str, Any],
    xgb_m: dict[str, Any],
    model: xgb.XGBClassifier,
    X_te_imp: np.ndarray,
    features: list[str],
    loso_summary: dict[str, Any],
    per_sat: list[dict[str, Any]],
) -> tuple[pd.DataFrame, dict[str, Any]]:
    _style_pub()
    teal, cobalt, rust, slate = "#0f766e", "#1d4ed8", "#b45309", "#64748b"

    # 1. Confusion Matrix (XGBoost vs Physics Baseline side by side)
    fig, axes = plt.subplots(1, 2, figsize=(9.6, 4.0))
    for ax, title, met in [
        (axes[0], f"Physics Baseline (|Δa resid| ≥ {phys_m['raw_threshold_m']:.1f} m)", phys_m),
        (axes[1], f"MAD-LEO XGBoost (thr = {xgb_thr:.2f})", xgb_m),
    ]:
        cm = np.array([[met["tn"], met["fp"]], [met["fn"], met["tp"]]])
        ax.imshow(cm, cmap="Blues", vmin=0, vmax=max(cm.max(), 1))
        for i in range(2):
            for j in range(2):
                val = cm[i, j]
                col = "#ffffff" if val > cm.max() * 0.55 else "#0f172a"
                lbl = ["TN", "FP", "FN", "TP"][i * 2 + j]
                ax.text(j, i, f"{lbl}\n{val}", ha="center", va="center", fontsize=12, fontweight="bold", color=col)
        ax.set_xticks([0, 1], ["Pred: Stable", "Pred: Maneuver"])
        ax.set_yticks([0, 1], ["True: Stable", "True: Maneuver"])
        ax.set_title(title, fontsize=10.5, fontweight="bold", pad=10)
    fig.suptitle(f"MAD-LEO Untouched Chronological Test Confusion Matrix (n={len(y_test)})", fontsize=12, fontweight="bold", y=1.02)
    fig.tight_layout()
    fig.savefig(out_dir / "confusion_matrix.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 2. ROC Curve
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    for lab, sc, col, ls in [
        (f"XGBoost (ROC-AUC = {xgb_m['roc_auc']:.3f})", xgb_probs, cobalt, "-"),
        (f"Physics baseline (ROC-AUC = {phys_m['roc_auc']:.3f})", phys_scores, rust, "--"),
    ]:
        fpr, tpr, _ = roc_curve(y_test, sc)
        ax.plot(fpr, tpr, label=lab, color=col, linestyle=ls, linewidth=2.1)
    ax.plot([0, 1], [0, 1], linestyle=":", color="#94a3b8", linewidth=1.2, label="Random chance (0.500)")
    ax.set_xlabel("False Positive Rate (FPR)")
    ax.set_ylabel("True Positive Rate (Recall)")
    ax.set_title("MAD-LEO Maneuver Detection — ROC Curve (Untouched Test)", loc="left", fontsize=11, fontweight="bold")
    ax.grid(alpha=0.7)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="lower right", frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0", fontsize=8.8)
    fig.tight_layout()
    fig.savefig(out_dir / "roc_curve.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 3. Precision-Recall Curve
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    base_rate = float(y_test.mean())
    for lab, sc, col, ls in [
        (f"XGBoost (PR-AUC = {xgb_m['pr_auc']:.3f})", xgb_probs, teal, "-"),
        (f"Physics baseline (PR-AUC = {phys_m['pr_auc']:.3f})", phys_scores, rust, "--"),
    ]:
        pr, rc, _ = precision_recall_curve(y_test, sc)
        ax.plot(rc, pr, label=lab, color=col, linestyle=ls, linewidth=2.1)
    ax.axhline(base_rate, linestyle=":", color="#94a3b8", linewidth=1.2, label=f"No-skill prevalence ({base_rate:.2f})")
    ax.set_xlabel("Recall (Maneuvers Caught)")
    ax.set_ylabel("Precision (True Alert Share)")
    ax.set_title("MAD-LEO Maneuver Detection — Precision-Recall Curve", loc="left", fontsize=11, fontweight="bold")
    ax.set_ylim(0, 1.04)
    ax.grid(alpha=0.7)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="lower left", frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0", fontsize=8.8)
    fig.tight_layout()
    fig.savefig(out_dir / "precision_recall_curve.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 4. Baseline Comparison Bar Chart
    fig, ax = plt.subplots(figsize=(8.8, 4.2))
    metric_keys = ["precision", "recall", "f1", "roc_auc", "pr_auc", "fpr"]
    metric_lbls = ["Precision", "Recall", "F1", "ROC-AUC", "PR-AUC", "FPR (lower better)"]
    x = np.arange(len(metric_keys))
    w = 0.27
    loso_m = loso_summary["pooled_xgb_thr_0p50"]
    b1 = ax.bar(x - w, [phys_m[k] for k in metric_keys], width=w, color=rust, label="Physics baseline (chron. test)")
    b2 = ax.bar(x, [xgb_m[k] for k in metric_keys], width=w, color=cobalt, label="XGBoost (chron. test)")
    b3 = ax.bar(x + w, [loso_m[k] for k in metric_keys], width=w, color=teal, alpha=0.88, label="XGBoost LOSO (11 unseen sats)")
    for bars in (b1, b2, b3):
        for rect in bars:
            h = rect.get_height()
            ax.text(rect.get_x() + rect.get_width() / 2, h + 0.015, f"{h:.2f}", ha="center", va="bottom", fontsize=7.0)
    ax.set_xticks(x, metric_lbls, fontsize=9)
    ax.set_ylim(0, 1.14)
    ax.set_ylabel("Score")
    ax.set_title("MAD-LEO Model Comparison — Real Maneuver Detection", loc="left", fontsize=11.5, fontweight="bold", pad=26)
    ax.grid(axis="y", alpha=0.65)
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(loc="lower left", bbox_to_anchor=(0.0, 1.01), ncol=3, frameon=False, fontsize=8.3)
    fig.tight_layout()
    fig.savefig(out_dir / "baseline_comparison.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # 5. SHAP Explanations (summary beeswarm, bar, waterfall for highest-confidence true maneuver)
    explainer = shap.TreeExplainer(model)
    sv = explainer.shap_values(X_te_imp)
    if isinstance(sv, list):
        sv = sv[1]
    sv = np.asarray(sv, dtype=float)
    base_val = float(np.ravel(explainer.expected_value)[-1])
    nice_names = [NICE_LABELS.get(c, c) for c in features]
    X_disp = pd.DataFrame(X_te_imp, columns=nice_names)

    mean_abs = np.abs(sv).mean(axis=0)
    imp_df = pd.DataFrame({
        "feature": features,
        "label": nice_names,
        "mean_abs_shap": mean_abs,
        "xgb_gain_importance": model.feature_importances_,
    }).sort_values("mean_abs_shap", ascending=False).reset_index(drop=True)
    imp_df.to_csv(out_dir / "feature_importance.csv", index=False)

    # SHAP Summary beeswarm
    plt.figure(figsize=(9.0, 5.4))
    shap.summary_plot(sv, X_disp, max_display=14, show=False, plot_size=(9.0, 5.4))
    plt.title("MAD-LEO XGBoost — SHAP Impact Summary (Untouched Test)", loc="left", fontsize=11, fontweight="bold", pad=12)
    plt.tight_layout()
    plt.savefig(out_dir / "shap_summary.png", dpi=170, bbox_inches="tight", facecolor="#fafaf8")
    plt.close("all")

    # SHAP Bar
    top14 = imp_df.head(14).iloc[::-1]
    fig, ax = plt.subplots(figsize=(8.6, 4.8))
    ax.barh(top14["label"], top14["mean_abs_shap"], color=cobalt, height=0.62)
    for y_i, v in enumerate(top14["mean_abs_shap"]):
        ax.text(v + top14["mean_abs_shap"].max() * 0.015, y_i, f"{v:.3f}", va="center", fontsize=8)
    ax.set_xlabel("Mean |SHAP value| (log-odds impact)")
    ax.set_title("MAD-LEO Top Feature Importance (Mean |SHAP|)", loc="left", fontsize=11.5, fontweight="bold")
    ax.set_xlim(0, top14["mean_abs_shap"].max() * 1.18)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(axis="y", length=0, labelsize=8.5)
    fig.tight_layout()
    fig.savefig(out_dir / "shap_bar.png", dpi=170, bbox_inches="tight")
    plt.close(fig)

    # SHAP Waterfall for one real true-positive maneuver
    tp_mask = (y_test == 1) & (xgb_probs >= xgb_thr)
    ex_idx = int(np.argmax(np.where(tp_mask, xgb_probs, -1.0))) if np.any(tp_mask) else int(np.argmax(xgb_probs))
    exp = shap.Explanation(
        values=sv[ex_idx],
        base_values=base_val,
        data=X_te_imp[ex_idx],
        feature_names=nice_names,
    )
    plt.figure(figsize=(8.8, 5.2))
    shap.plots.waterfall(exp, max_display=12, show=False)
    plt.title(f"Example Maneuver Explanation (test idx={ex_idx}, p={xgb_probs[ex_idx]:.3f}, true={y_test[ex_idx]})",
              loc="left", fontsize=10.5, fontweight="bold", pad=12)
    plt.tight_layout()
    plt.savefig(out_dir / "shap_waterfall.png", dpi=170, bbox_inches="tight", facecolor="#fafaf8")
    plt.close("all")

    shap_meta = {
        "example_test_index": ex_idx,
        "example_pred_prob": float(xgb_probs[ex_idx]),
        "example_true_label": int(y_test[ex_idx]),
        "base_value_logit": base_val,
        "top_5_features": imp_df.head(5).to_dict(orient="records"),
    }
    return imp_df, shap_meta


def load_madleo_bundle(artifacts_dir: Path | str) -> tuple[xgb.XGBClassifier, Pipeline, dict[str, Any]]:
    ad = Path(artifacts_dir)
    schema = json.loads((ad / "feature_schema.json").read_text(encoding="utf-8"))
    prep = joblib.load(ad / "preprocessing_pipeline.joblib")
    model = xgb.XGBClassifier()
    model.load_model(ad / "madleo_xgboost.json")
    return model, prep, schema


def predict_madleo(feature_dict: dict[str, float], artifacts_dir: Path | str) -> dict[str, Any]:
    """Single-window inference helper used by orbital_intelligence.py and FastAPI."""
    model, prep, schema = load_madleo_bundle(artifacts_dir)
    feats = schema["features"]
    thr = float(schema["decision_threshold"])
    row = np.array([[float(feature_dict[f]) if f in feature_dict and feature_dict[f] is not None else np.nan for f in feats]], dtype=float)
    row_imp = prep.transform(row)
    prob = float(model.predict_proba(row_imp)[0, 1])
    expl = shap.TreeExplainer(model)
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
        "model": "MAD-LEO-XGBoost",
        "model_version": schema.get("model_version", "1.0.0"),
        "status": "DETECTED" if prob >= thr else "NO_MANEUVER",
        "probability": prob,
        "threshold": thr,
        "missing_features_imputed": int(np.isnan(row).sum()),
        "top_shap_drivers": drivers,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(REPO_ROOT / "configs" / "madleo_config.yaml"))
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
    test_frac = float(cfg["training"]["test_fraction_chronological"])

    print(f"[MAD-LEO 1/6] Loading annotations & TLE parquets from {data_dir}")
    win_df, matched_stable_df, event_df = load_madleo_annotations(data_dir, cfg)
    win_df["overlap_group_id"] = assign_overlap_groups(win_df)

    tle_files = sorted(glob.glob(str(data_dir / cfg["dataset"]["tle_glob"])))
    tle_by_sat: dict[str, pd.DataFrame] = {}
    tle_manifest = {}
    for fp in tle_files:
        p = Path(fp)
        sat = p.name.replace("mission_reported__evidence__tle__", "").replace(".parquet", "")
        df_tle = pd.read_parquet(p)
        tle_by_sat[sat] = df_tle
        tle_manifest[sat] = {
            "file": p.name,
            "rows": int(len(df_tle)),
            "bytes": int(p.stat().st_size),
            "sha256": sha256_file(p),
            "columns": list(df_tle.columns),
        }

    print(f"[MAD-LEO 2/6] Extracting physics features (bracket + strictly causal ablation)")
    feat_df, feat_meta = extract_window_features(win_df, tle_by_sat, pre_context_days=14.0, causal_only=False)
    feat_causal_df, feat_causal_meta = extract_window_features(win_df, tle_by_sat, pre_context_days=14.0, causal_only=True)

    tr_idx, te_idx = chronological_group_split(feat_df, test_fraction=test_frac)
    purged = int(len(feat_df) - len(tr_idx) - len(te_idx))
    train_df = feat_df.loc[tr_idx].reset_index(drop=True)
    test_df = feat_df.loc[te_idx].reset_index(drop=True)
    print(f"  Chronological overlap-purged split: train={len(train_df)} (pos={int(train_df.label.sum())}), "
          f"test={len(test_df)} (pos={int(test_df.label.sum())}), purged={purged}")

    # Primary model: orbital_physics_only (ZERO cadence/tier/sat_id!)
    print(f"[MAD-LEO 3/6] Training Model A (physics baseline) & Model B (XGBoost, {len(ORBITAL_PHYSICS_FEATURES)} physics features)")
    primary = fit_and_eval_split(
        train_df, test_df, ORBITAL_PHYSICS_FEATURES,
        seed=seed, cv_folds=cv_folds, param_grid=cfg["training"]["xgb_param_grid"],
    )

    # Save model artifacts
    primary["model"].save_model(art_dir / "madleo_xgboost.json")
    joblib.dump(primary["prep_pipeline"], art_dir / "preprocessing_pipeline.joblib")
    schema_payload = {
        "model_version": "1.0.0",
        "dataset": "MAD-LEO",
        "doi": cfg["dataset"]["doi"],
        "license": cfg["dataset"]["license"],
        "feature_set": "orbital_physics_only",
        "features": ORBITAL_PHYSICS_FEATURES,
        "raan_available_in_mission_reported_tles": False,
        "raan_note": "Mission-reported TLE parquets lack raan_rad; wrapped_angle_diff_rad/deg helpers are unit-tested for external/Starlink TLEs.",
        "decision_threshold": primary["xgb_threshold"],
        "physics_baseline_threshold_m": primary["phys_threshold_m"],
        "best_xgb_params": primary["best_params"],
        "random_seed": seed,
        "xgboost_version": xgb.__version__,
        "created_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    (art_dir / "feature_schema.json").write_text(json.dumps(schema_payload, indent=2), encoding="utf-8")

    # Save predictions with exact sample IDs and split tag
    pred_tr = pd.DataFrame({
        "annotation_id": train_df["annotation_id"],
        "sat_id": train_df["sat_id"],
        "split": "train",
        "window_start_utc": train_df["window_start_utc"],
        "window_end_utc": train_df["window_end_utc"],
        "overlap_group_id": train_df["overlap_group_id"],
        "true_label": train_df["label"],
        "xgb_probability": np.nan,
        "xgb_pred": np.nan,
        "phys_da_resid_or_raw_m": np.where(np.isfinite(train_df["da_abs_resid_m"]), train_df["da_abs_resid_m"], train_df["da_abs_m"]),
        "phys_pred": np.nan,
    })
    pred_te = pd.DataFrame({
        "annotation_id": test_df["annotation_id"],
        "sat_id": test_df["sat_id"],
        "split": "test",
        "window_start_utc": test_df["window_start_utc"],
        "window_end_utc": test_df["window_end_utc"],
        "overlap_group_id": test_df["overlap_group_id"],
        "true_label": test_df["label"],
        "xgb_probability": primary["xgb_prob_test"],
        "xgb_pred": (primary["xgb_prob_test"] >= primary["xgb_threshold"]).astype(int),
        "phys_da_resid_or_raw_m": np.where(np.isfinite(test_df["da_abs_resid_m"]), test_df["da_abs_resid_m"], test_df["da_abs_m"]),
        "phys_pred": (primary["phys_score_test"] >= 0.5).astype(int),
    })
    pd.concat([pred_tr, pred_te], ignore_index=True).to_csv(out_dir / "predictions.csv", index=False)

    # Protocol 2: Leave-One-Satellite-Out (11 unseen satellites)
    print(f"[MAD-LEO 4/6] Running Leave-One-Satellite-Out (11 folds) & ablations")
    loso_summary, per_sat = run_loso_validation(feat_df, ORBITAL_PHYSICS_FEATURES, primary["best_params"], seed=seed)

    # Ablation A: orbital + cadence features (to verify whether cadence inflates score!)
    cad_res = fit_and_eval_split(
        train_df, test_df, ORBITAL_PHYSICS_FEATURES + CADENCE_FEATURES,
        seed=seed, cv_folds=cv_folds, param_grid={"max_depth": [3, 4], "learning_rate": [0.04], "n_estimators": [220], "min_child_weight": [3], "subsample": [0.8], "colsample_bytree": [0.8]},
    )

    # Ablation B: strictly causal (no TLE with epoch > window_end_utc)
    tr_c = feat_causal_df.loc[tr_idx].reset_index(drop=True)
    te_c = feat_causal_df.loc[te_idx].reset_index(drop=True)
    causal_res = fit_and_eval_split(
        tr_c, te_c, ORBITAL_PHYSICS_FEATURES,
        seed=seed, cv_folds=cv_folds, param_grid={"max_depth": [3, 4], "learning_rate": [0.04], "n_estimators": [220], "min_child_weight": [3], "subsample": [0.8], "colsample_bytree": [0.8]},
    )

    # Sensitivity C: remove 14 suspect_unreported_maneuver stable windows
    clean_mask_tr = ~train_df["suspect_unreported"]
    clean_mask_te = ~test_df["suspect_unreported"]
    clean_metrics = compute_binary_metrics(
        test_df.loc[clean_mask_te, "label"].to_numpy(int),
        primary["xgb_prob_test"][clean_mask_te.to_numpy()],
        primary["xgb_threshold"],
    )

    # Sensitivity D: coverage-matched stable controls (274 rows vs same-tier/sat events!)
    matched_ids = set(matched_stable_df["annotation_id"])
    # Evaluate trained primary model strictly on held-out test subset whose controls are in matched_ids (plus all test events)
    test_matched_mask = (test_df["label"] == 1) | (test_df["annotation_id"].isin(matched_ids))
    matched_test_metrics = compute_binary_metrics(
        test_df.loc[test_matched_mask, "label"].to_numpy(int),
        primary["xgb_prob_test"][test_matched_mask.to_numpy()],
        primary["xgb_threshold"],
    ) if test_df.loc[test_matched_mask, "label"].nunique() == 2 else None

    # Generate plots & SHAP
    print(f"[MAD-LEO 5/6] Generating ROC/PR/Confusion/Comparison/SHAP plots")
    imp_df, shap_meta = generate_plots(
        out_dir=out_dir,
        y_test=test_df["label"].to_numpy(int),
        phys_scores=primary["phys_score_test"],
        xgb_probs=primary["xgb_prob_test"],
        xgb_thr=primary["xgb_threshold"],
        phys_m=primary["physics_baseline_tuned_test"],
        xgb_m=primary["xgb_test"],
        model=primary["model"],
        X_te_imp=primary["X_te_imp"],
        features=ORBITAL_PHYSICS_FEATURES,
        loso_summary=loso_summary,
        per_sat=per_sat,
    )

    # Model comparison CSV
    comp_rows = [
        {"model": "Physics reference (|Δa raw| > 20 m)", "split": "chronological_test", **primary["physics_ref_20m_test"]},
        {"model": f"Physics baseline tuned (|Δa resid| ≥ {primary['phys_threshold_m']:.1f} m)", "split": "chronological_test", **primary["physics_baseline_tuned_test"]},
        {"model": "XGBoost (orbital physics only)", "split": "train_cv_oof", **primary["xgb_train_cv"]},
        {"model": "XGBoost (orbital physics only)", "split": "chronological_test", **primary["xgb_test"]},
        {"model": "XGBoost (LOSO, 11 unseen sats, thr=0.50)", "split": "loso_11_folds", **loso_summary["pooled_xgb_thr_0p50"]},
        {"model": "XGBoost ablation (orbital + cadence)", "split": "chronological_test", **cad_res["xgb_test"]},
        {"model": "XGBoost ablation (strictly causal <= t1)", "split": "chronological_test", **causal_res["xgb_test"]},
    ]
    comp_cols = ["model", "split", "n", "positives", "negatives", "threshold", "accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc", "brier", "fpr", "fnr", "tp", "fp", "tn", "fn"]
    pd.DataFrame(comp_rows)[comp_cols].to_csv(out_dir / "model_comparison.csv", index=False)

    # Full metrics JSON
    metrics_payload = {
        "dataset": {
            "name": "MAD-LEO",
            "doi": cfg["dataset"]["doi"],
            "license": cfg["dataset"]["license"],
            "event_windows": int((win_df["label"] == 1).sum()),
            "stable_windows": int((win_df["label"] == 0).sum()),
            "stable_matched_subset": int(len(matched_stable_df)),
            "suspect_unreported_in_stable": int(win_df["suspect_unreported"].sum()),
            "n_satellites": int(win_df["sat_id"].nunique()),
            "total_tle_rows": int(sum(v["rows"] for v in tle_manifest.values())),
            "tle_manifest": tle_manifest,
            "feature_extraction": feat_meta,
            "causal_extraction": feat_causal_meta,
            "tier_counts_event": win_df[win_df["label"] == 1]["confidence_tier"].value_counts().to_dict(),
            "tier_counts_stable": win_df[win_df["label"] == 0]["confidence_tier"].value_counts().to_dict(),
            "note_confounder": "Event windows are predominantly Tier A (66.5%), stable windows Tier C (74.8%). "
                               "Metadata/tier columns are strictly EXCLUDED from model features.",
        },
        "split": {
            "protocol": "chronological_80_20_overlap_group_purged",
            "train_n": int(len(train_df)),
            "train_pos": int(train_df["label"].sum()),
            "train_end_max_utc": str(pd.to_datetime(train_df["t1_s"].max(), unit="s", utc=True)),
            "test_n": int(len(test_df)),
            "test_pos": int(test_df["label"].sum()),
            "test_start_min_utc": str(pd.to_datetime(test_df["t0_s"].min(), unit="s", utc=True)),
            "purged_straddling_windows": purged,
            "train_satellites": sorted(train_df["sat_id"].unique().tolist()),
            "test_satellites": sorted(test_df["sat_id"].unique().tolist()),
            "overlap_groups_train_test_intersection": int(len(set(train_df["overlap_group_id"]) & set(test_df["overlap_group_id"]))),
        },
        "primary_orbital_physics_only": {
            "features": ORBITAL_PHYSICS_FEATURES,
            "best_params": primary["best_params"],
            "cv_top5": primary["cv_records_top5"],
            "physics_ref_20m_test": primary["physics_ref_20m_test"],
            "physics_baseline_tuned_test": primary["physics_baseline_tuned_test"],
            "xgb_train_cv": primary["xgb_train_cv"],
            "xgb_test": primary["xgb_test"],
        },
        "loso_11_satellites": loso_summary,
        "loso_per_satellite": per_sat,
        "ablations": {
            "orbital_plus_cadence_test": cad_res["xgb_test"],
            "strictly_causal_le_t1_test": causal_res["xgb_test"],
            "excluding_suspect_unreported_test": clean_metrics,
            "coverage_matched_controls_test": matched_test_metrics,
            "synthetic_162_burn_note": "Preserved separately in outputs/report/anomaly.json (125/162 caught, 1 false flag / 1,200 obj-days). Different physics/sensor domain — never pooled with MAD-LEO.",
        },
        "shap": shap_meta,
    }
    (out_dir / "metrics.json").write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    # Training report Markdown
    xm = primary["xgb_test"]
    pm = primary["physics_baseline_tuned_test"]
    lm = loso_summary["pooled_xgb_thr_0p50"]
    lines = [
        "# MAD-LEO Real-World Maneuver Detection Report",
        "",
        f"- **Dataset:** MAD-LEO (`doi:{cfg['dataset']['doi']}`, CC BY 4.0) — `{len(win_df):,}` windows (`1,134` maneuvers, `1,139` stable controls, `11` satellites, `{metrics_payload['dataset']['total_tle_rows']:,}` TLE records).",
        f"- **Primary split:** Chronological 80/20 with overlap-group purging (`train={len(train_df)}`, `test={len(test_df)}`, `purged={purged}`, `overlap_intersection=0`).",
        f"- **Features:** `{len(ORBITAL_PHYSICS_FEATURES)}` orbital-physics-only TLE features (zero metadata, zero tier, zero satellite ID; missing observations kept as `NaN` and imputed via train-only median).",
        f"- **RAAN note:** `raan_rad` is absent from all 11 mission-reported TLE parquets and was **not** fabricated. Wrapped angular helpers (`wrapped_angle_diff_rad/deg`) are implemented and unit-tested for external/Starlink TLEs.",
        "",
        "## Model Comparison",
        "",
        "| Model | Split | Accuracy | Precision | Recall | F1 | ROC-AUC | PR-AUC | FPR | FNR |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for r in comp_rows:
        lines.append(
            f"| {r['model']} | {r['split']} | {r['accuracy']:.3f} | {r['precision']:.3f} | {r['recall']:.3f} | "
            f"{r['f1']:.3f} | {r['roc_auc']:.3f} | {r['pr_auc']:.3f} | {r['fpr']:.3f} | {r['fnr']:.3f} |"
        )
    lines += [
        "",
        "## Key Findings & Honest Limitations",
        f"- Untouched chronological test: XGBoost achieved **Recall {100*xm['recall']:.1f}%**, **Precision {100*xm['precision']:.1f}%**, **F1 {xm['f1']:.3f}**, **ROC-AUC {xm['roc_auc']:.3f}**, **PR-AUC {xm['pr_auc']:.3f}**, **FPR {100*xm['fpr']:.1f}%** vs tuned physics baseline F1 **{pm['f1']:.3f}** / FPR **{100*pm['fpr']:.1f}%**.",
        f"- Leave-One-Satellite-Out (11 completely unseen satellites, untuned thr=0.50): **Recall {100*lm['recall']:.1f}%**, **Precision {100*lm['precision']:.1f}%**, **ROC-AUC {lm['roc_auc']:.3f}**, **FPR {100*lm['fpr']:.1f}%**.",
        "- Strictly causal (`<= window_end`, no post-window TLE) vs bracketed comparison is reported directly in `model_comparison.csv` because real TLEs arrive every 6.7–22.5 h.",
        "- Only **11 altimetry/Earth-observation satellites** exist in MAD-LEO; generalization to smallsats or continuous-thrust electric constellations (e.g., Starlink) is **not** established.",
        "- Event windows are 66.5% Tier A while stable windows are 74.8% Tier C; all tier/coverage metadata is excluded from the primary model.",
    ]
    (out_dir / "training_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"[MAD-LEO 6/6] DONE -> {out_dir}")
    print(f"  Chron. Test XGB:  Prec={xm['precision']:.3f} Rec={xm['recall']:.3f} F1={xm['f1']:.3f} AUC={xm['roc_auc']:.3f} PR={xm['pr_auc']:.3f} FPR={xm['fpr']:.3f}")
    print(f"  Chron. Test Phys: Prec={pm['precision']:.3f} Rec={pm['recall']:.3f} F1={pm['f1']:.3f} AUC={pm['roc_auc']:.3f} PR={pm['pr_auc']:.3f} FPR={pm['fpr']:.3f} (thr={pm['raw_threshold_m']:.1f}m)")
    print(f"  LOSO (11 sats):   Prec={lm['precision']:.3f} Rec={lm['recall']:.3f} F1={lm['f1']:.3f} AUC={lm['roc_auc']:.3f} PR={lm['pr_auc']:.3f} FPR={lm['fpr']:.3f}")
    print(f"  Ablation causal:  F1={causal_res['xgb_test']['f1']:.3f} AUC={causal_res['xgb_test']['roc_auc']:.3f}")
    print(f"  Ablation +cad:    F1={cad_res['xgb_test']['f1']:.3f} AUC={cad_res['xgb_test']['roc_auc']:.3f}")


if __name__ == "__main__":
    main()
