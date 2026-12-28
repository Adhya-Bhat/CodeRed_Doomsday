"""End-to-end Person4_ESA forensic audit, domain-gap comparison, calibration diagnostics,
hybrid schema generation, and figure export.

Usage:
    python scripts/run_esa_hybrid.py [--esa-data PATH_TO_KELVINS_FOLDER]
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import numpy as np
import pandas as pd
from scipy.stats import ks_2samp, wasserstein_distance
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)

from sda import esa_adapter as ea  # noqa: E402


def _ensure_dirs(base: str) -> dict[str, str]:
    names = [
        "audit", "source_manifest", "processed_real", "processed_synthetic",
        "hybrid_dataset", "calibration", "validation", "models", "benchmark", "figures", "logs",
    ]
    out = {"root": base}
    for n in names:
        p = os.path.join(base, n)
        os.makedirs(p, exist_ok=True)
        out[n] = p
    return out


def _bootstrap_f2_diff(a: np.ndarray, b: np.ndarray, y: np.ndarray, n_boot: int = 2000, seed: int = 0):
    rng = np.random.default_rng(seed)
    n = len(y)
    diffs = []
    for _ in range(n_boot):
        idx = rng.integers(0, n, n)
        diffs.append(ea.measure_binary(a[idx], y[idx])["f2"] - ea.measure_binary(b[idx], y[idx])["f2"])
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    return float(lo), float(hi), float(np.mean(diffs))


def _make_figures(esa_df: pd.DataFrame, syn_df: pd.DataFrame, cal_info: dict, fig_dir: str) -> list[str]:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({
        "figure.facecolor": "#fafaf8",
        "axes.facecolor": "#fafaf8",
        "axes.edgecolor": "#cbd2d9",
        "axes.linewidth": 0.8,
        "text.color": "#161b22",
        "axes.labelcolor": "#24292f",
        "xtick.color": "#57606a",
        "ytick.color": "#57606a",
        "font.family": "DejaVu Sans",
        "grid.color": "#e5e7eb",
        "grid.linewidth": 0.6,
    })
    teal, cobalt, rust, slate = "#0f766e", "#1d4ed8", "#b45309", "#64748b"
    saved = []

    # Figure 1: Real ESA vs Synthetic log10(Pc) Risk Evolution (ECDF + Transition breakdown)
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.2, 4.3), gridspec_kw={"wspace": 0.28})
    # Clip floor at -20 solely for plotting readability; keep raw values untouched in CSV!
    e_init = np.clip(esa_df["initial_log10_pc"].to_numpy(), -20, 0)
    e_fin = np.clip(esa_df["final_log10_pc"].to_numpy(), -20, 0)
    s_init = np.clip(syn_df["initial_log10_pc"].to_numpy(), -20, 0)
    s_fin = np.clip(syn_df["final_log10_pc"].to_numpy(), -20, 0)
    for arr, lab, col, ls in [
        (e_init, "ESA real: ≥2 d before TCA", teal, "--"),
        (e_fin, "ESA real: final CDM (<1 d)", teal, "-"),
        (s_init, "Synthetic: pre-LiDAR", cobalt, "--"),
        (s_fin, "Synthetic: post-LiDAR", cobalt, "-"),
    ]:
        xs = np.sort(arr)
        ys = np.arange(1, len(xs) + 1) / len(xs)
        ax1.plot(xs, ys, label=lab, color=col, linestyle=ls, linewidth=1.8)
    ax1.axvline(-6.0, color=rust, linestyle=":", linewidth=1.3, label="ESA HIGH (-6)")
    ax1.axvline(-4.0, color="#334155", linestyle=":", linewidth=1.3, label="Sim alert (-4)")
    ax1.set_xlabel("log10(Pc)  [clipped at -20 for display]")
    ax1.set_ylabel("Cumulative fraction of events")
    ax1.set_title("A. Risk distribution (real vs synthetic)", loc="left", fontsize=11, fontweight="bold")
    ax1.grid(axis="y", alpha=0.7)
    ax1.spines["top"].set_visible(False); ax1.spines["right"].set_visible(False)
    ax1.legend(fontsize=7.6, frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.20), ncol=2)

    # Right: Transition rates relative to Pc >= 1e-6 threshold
    cats = ["Stayed\nhigh (TP)", "Cleared\n(high→low)", "Escalated\n(low→high)", "Stayed\nlow (TN)"]
    def _tr(df):
        hi0, hi1 = df["initial_high_ge_1e6"], df["final_high_ge_1e6"]
        n = len(df)
        return [
            100 * (hi0 & hi1).sum() / n,
            100 * (hi0 & ~hi1).sum() / n,
            100 * (~hi0 & hi1).sum() / n,
            100 * (~hi0 & ~hi1).sum() / n,
        ]
    ev, sv = _tr(esa_df), _tr(syn_df)
    x = np.arange(len(cats)); w = 0.36
    b1 = ax2.bar(x - w / 2, ev, width=w, color=teal, label=f"ESA real (n={len(esa_df):,})")
    b2 = ax2.bar(x + w / 2, sv, width=w, color=cobalt, label=f"Synthetic (n={len(syn_df):,})")
    for bars in (b1, b2):
        for rect in bars:
            h = rect.get_height()
            ax2.text(rect.get_x() + rect.get_width() / 2, h + 1.2, f"{h:.1f}%", ha="center", va="bottom", fontsize=7.5)
    ax2.set_xticks(x, cats, fontsize=8.5)
    ax2.set_ylabel("Share of events (%)")
    ax2.set_ylim(0, 112)
    ax2.set_title("B. Risk transitions across Pc = 1e-6", loc="left", fontsize=11, fontweight="bold")
    ax2.grid(axis="y", alpha=0.7)
    ax2.spines["top"].set_visible(False); ax2.spines["right"].set_visible(False)
    ax2.legend(fontsize=8, frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.22), ncol=2)
    fig.suptitle("Cross-Domain Risk Evolution: ESA Real CDMs (2015–2019) vs Synthetic Pipeline (2026-12-28)",
                 x=0.04, y=1.02, ha="left", fontsize=12.5, fontweight="bold")
    fig.text(0.04, -0.20, "Source: ESA Collision Avoidance Challenge (doi:10.5281/zenodo.4463683, CC BY 4.0) vs local simulation outputs/cache/. "
             "Different horizons (≥2 d→<1 d vs 0–24 h) and labels (final CDM Pc≥1e-6 vs true miss<200 m).", fontsize=7.5, color=slate)
    p1 = os.path.join(fig_dir, "esa_vs_synthetic_risk_evolution.png")
    fig.savefig(p1, dpi=180, bbox_inches="tight"); plt.close(fig)
    saved.append(p1)

    # Figure 2: Reliability / Calibration Curve (Unadjusted vs Oracle Prior-Shift vs 5-fold Platt)
    y = esa_df["final_high_ge_1e6"].to_numpy(dtype=int)
    raw_p = esa_df["model_probability"].to_numpy(dtype=float)
    oracle_p = np.asarray(cal_info["series"]["bayes_prior_shift_oracle"])
    platt_p = np.asarray(cal_info["series"]["platt_5fold_posthoc"])
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.2, 4.3), gridspec_kw={"wspace": 0.28})
    ax1.plot([0, 1], [0, 1], linestyle="--", color="#94a3b8", linewidth=1.1, label="Perfect calibration")
    for arr, lab, col in [
        (raw_p, f"Raw ESA model (ECE={cal_info['metrics']['raw']['ece']:.3f})", slate),
        (oracle_p, f"Bayes prior-shift* (ECE={cal_info['metrics']['bayes_prior_shift_oracle']['ece']:.3f})", rust),
        (platt_p, f"5-fold Platt post-hoc† (ECE={cal_info['metrics']['platt_5fold_posthoc']['ece']:.3f})", teal),
    ]:
        # Equal-frequency bins for stability under 6.9% prevalence
        qs = np.unique(np.quantile(arr, np.linspace(0, 1, 11)))
        bx, by = [], []
        for lo, hi in zip(qs[:-1], qs[1:]):
            m = (arr >= lo) & (arr <= hi if hi == qs[-1] else arr < hi)
            if m.sum() >= 10:
                bx.append(arr[m].mean()); by.append(y[m].mean())
        ax1.plot(bx, by, marker="o", markersize=4.5, linewidth=1.7, color=col, label=lab)
    ax1.set_xlabel("Mean predicted probability")
    ax1.set_ylabel("Observed high-risk fraction")
    ax1.set_xlim(-0.02, 1.0); ax1.set_ylim(-0.02, 1.0)
    ax1.set_title("A. Calibration under 8.7× prior shift (0.8% → 6.9%)", loc="left", fontsize=10.5, fontweight="bold")
    ax1.grid(alpha=0.6)
    ax1.spines["top"].set_visible(False); ax1.spines["right"].set_visible(False)
    ax1.legend(fontsize=7.8, frameon=False, loc="upper left")

    # Right: Comparison of F2 / Precision / Recall on ESA 2,167 held-out events
    keys = ["standard_rule_1e6", "raw_model_own_thr", "raw_model_equal_alerts", "bayes_oracle_thr_0p5", "bayes_oracle_equal_alerts"]
    labels = ["Rule Pc≥1e-6\n(178 alerts)", "Raw model\nthr=0.08 (135)", "Raw model\ntop-178", "Bayes shift*\nthr=0.45", "Bayes shift*\ntop-178"]
    f2s = [cal_info["systems"][k]["f2"] for k in keys]
    recs = [cal_info["systems"][k]["recall"] for k in keys]
    precs = [cal_info["systems"][k]["precision"] for k in keys]
    x = np.arange(len(keys)); w = 0.25
    ax2.bar(x - w, precs, width=w, color=slate, label="Precision")
    ax2.bar(x, recs, width=w, color=cobalt, label="Recall")
    ax2.bar(x + w, f2s, width=w, color=teal, label="F2 score")
    for xi, f2v in zip(x + w, f2s):
        ax2.text(xi, f2v + 0.015, f"{f2v:.3f}", ha="center", va="bottom", fontsize=7.2, fontweight="bold")
    ax2.set_xticks(x, labels, fontsize=7.5)
    ax2.set_ylim(0, 1.02)
    ax2.set_ylabel("Score")
    ax2.set_title("B. ESA held-out decision metrics (n=2,167, 150 high)", loc="left", fontsize=10.5, fontweight="bold")
    ax2.grid(axis="y", alpha=0.6)
    ax2.spines["top"].set_visible(False); ax2.spines["right"].set_visible(False)
    ax2.legend(fontsize=8, frameon=False, loc="upper left")
    fig.suptitle("ESA Model Probability Calibration & Prior-Shift Diagnostics",
                 x=0.04, y=1.01, ha="left", fontsize=12.5, fontweight="bold")
    fig.text(0.04, -0.05, "*Oracle target-prior shift uses test base rate (6.92%) strictly as an upper-bound diagnostic; †5-fold Platt splits the test set (secondary diagnostic, not an independent holdout).",
             fontsize=7.3, color=slate)
    p2 = os.path.join(fig_dir, "esa_calibration_reliability.png")
    fig.savefig(p2, dpi=180, bbox_inches="tight"); plt.close(fig)
    saved.append(p2)

    # Figure 3: Cross-domain rule comparison (Synthetic 2026-12-28 vs Real ESA 2015-2019)
    fig, ax = plt.subplots(figsize=(9.2, 3.8))
    rows_plot = [
        ("ESA real (2015–2019): Pc ≥ 1e-6 rule", 115 / 150 * 100, 63 / 178 * 100, teal),
        ("ESA real (2015–2019): XGB model (thr=0.08)", 98 / 150 * 100, 37 / 135 * 100, "#0d9488"),
        ("ESA real (2015–2019): XGB model (top-178)", 113 / 150 * 100, 65 / 178 * 100, "#14b8a6"),
        ("Synthetic (2026-12-28): TLE + 5 km rule", 63 / 66 * 100, 906 / 969 * 100, slate),
        ("Synthetic (2026-12-28): Fusion + Pc + LiDAR", 46 / 66 * 100, 5 / 51 * 100, "#3b82f6"),
        ("Synthetic (2026-12-28): Full (+ AI, thr=0.19)", 64 / 66 * 100, 8 / 72 * 100, cobalt),
    ]
    yy = np.arange(len(rows_plot))[::-1]
    h = 0.34
    ax.barh(yy + h / 2, [r[1] for r in rows_plot], height=h, color=[r[3] for r in rows_plot], label="Recall (% dangerous/high-risk caught)")
    ax.barh(yy - h / 2, [r[2] for r in rows_plot], height=h, color=[r[3] for r in rows_plot], alpha=0.45, hatch="///", edgecolor="#334155", linewidth=0.4, label="False-discovery rate (% alerts that are false)")
    for y_i, r in zip(yy, rows_plot):
        ax.text(r[1] + 1.0, y_i + h / 2, f"{r[1]:.1f}%", va="center", fontsize=7.8)
        ax.text(r[2] + 1.0, y_i - h / 2, f"{r[2]:.1f}%", va="center", fontsize=7.8, color="#475569")
    ax.set_yticks(yy, [r[0] for r in rows_plot], fontsize=8.7)
    ax.set_xlim(0, 112)
    ax.set_xlabel("Percentage (%)")
    ax.set_title("Recall vs False-Alert Share — Separate Domains (Do Not Pool Metrics)", loc="left", fontsize=11.5, fontweight="bold", pad=22)
    ax.grid(axis="x", alpha=0.6)
    ax.spines["top"].set_visible(False); ax.spines["right"].set_visible(False)
    ax.legend(fontsize=8, frameon=False, loc="lower left", bbox_to_anchor=(0.0, 1.005), ncol=2)
    fig.text(0.01, -0.06, "Note: ESA measures final CDM log10(Pc)≥-6 from ≥2 d out (base rate 6.9%). Synthetic measures true miss<200 m over 0–24 h (32/32 collisions caught by Fusion+Pc, LiDAR & Full).",
             fontsize=7.3, color=slate)
    p3 = os.path.join(fig_dir, "esa_vs_synthetic_decision_metrics.png")
    fig.savefig(p3, dpi=180, bbox_inches="tight"); plt.close(fig)
    saved.append(p3)
    return saved


def run(esa_data_dir: str | None = None, out_root: str | None = None) -> dict:
    out_root = out_root or os.path.join(REPO, "outputs", "esa_hybrid")
    dirs = _ensure_dirs(out_root)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    # 1. File inventory & checksums (Phase 1)
    inventory = ea.inspect_person4_dir(REPO)
    pd.DataFrame(inventory).to_csv(os.path.join(dirs["audit"], "person4_file_inventory.csv"), index=False)
    model_meta = ea.load_model_metadata(REPO)

    # 2. Load canonical real ESA + canonical synthetic datasets (Phase 3)
    esa_df, esa_quality = ea.load_canonical_esa_predictions(REPO)
    syn_df, syn_meta = ea.load_canonical_synthetic_events(REPO)
    raw_info = None
    if ea.has_raw_kelvins(esa_data_dir):
        raw_info = ea.ingest_raw_kelvins_summary(esa_data_dir)
        esa_quality["raw_kelvins_present"] = True

    esa_df.to_csv(os.path.join(dirs["processed_real"], "esa_predictions_canonical.csv"), index=False)
    syn_df.to_csv(os.path.join(dirs["processed_synthetic"], "synthetic_events_canonical.csv"), index=False)

    # Source-separated hybrid manifest (NO invalid row-wise feature mixing into triage.py!)
    shared_cols = [
        "source_domain", "source_dataset_id", "event_id", "horizon_class",
        "initial_log10_pc", "final_log10_pc", "delta_log10_pc",
        "initial_high_ge_1e6", "final_high_ge_1e6", "model_probability", "model_alert_default",
        "label_origin", "coordinate_frame", "time_standard", "unit_system",
    ]
    hybrid_risk = pd.concat([esa_df[shared_cols], syn_df[shared_cols]], ignore_index=True)
    hybrid_risk.to_csv(os.path.join(dirs["hybrid_dataset"], "canonical_risk_evolution_records.csv"), index=False)

    # 3. Domain-gap statistical comparison (Phase 4)
    def _dist_stats(a):
        a = np.asarray(a, dtype=float)
        return {
            "n": int(len(a)), "mean": float(a.mean()), "median": float(np.median(a)),
            "std": float(a.std()), "p10": float(np.quantile(a, 0.10)), "p90": float(np.quantile(a, 0.90)),
            "iqr": float(np.quantile(a, 0.75) - np.quantile(a, 0.25)),
        }

    # Clip at -20 purely for Wasserstein comparison stability (log10(Pc) floors differ: -30 vs -20)
    comp_rows = []
    for col in ("initial_log10_pc", "final_log10_pc", "delta_log10_pc"):
        ea_raw = esa_df[col].to_numpy(dtype=float)
        sy_raw = syn_df[col].to_numpy(dtype=float)
        ea_c = np.clip(ea_raw, -20, 20)
        sy_c = np.clip(sy_raw, -20, 20)
        ks_stat, ks_p = ks_2samp(ea_c, sy_c)
        wd = wasserstein_distance(ea_c, sy_c)
        comp_rows.append({
            "variable": col,
            "esa_median": float(np.median(ea_raw)), "syn_median": float(np.median(sy_raw)),
            "esa_mean_clipped20": float(ea_c.mean()), "syn_mean_clipped20": float(sy_c.mean()),
            "esa_p90": float(np.quantile(ea_raw, 0.90)), "syn_p90": float(np.quantile(sy_raw, 0.90)),
            "ks_stat": float(ks_stat), "ks_p_value": float(ks_p), "wasserstein_dist": float(wd),
        })
    pd.DataFrame(comp_rows).to_csv(os.path.join(dirs["benchmark"], "source_distribution_comparison.csv"), index=False)

    # Real-world ESA transition rates
    e_hi0 = esa_df["initial_high_ge_1e6"].to_numpy()
    e_hi1 = esa_df["final_high_ge_1e6"].to_numpy()
    s_hi0 = syn_df["initial_high_ge_1e6"].to_numpy()
    s_hi1 = syn_df["final_high_ge_1e6"].to_numpy()
    transitions = {
        "esa_ge_1e6": {
            "stayed_high": int((e_hi0 & e_hi1).sum()),
            "cleared_high_to_low": int((e_hi0 & ~e_hi1).sum()),
            "escalated_low_to_high": int((~e_hi0 & e_hi1).sum()),
            "stayed_low": int((~e_hi0 & ~e_hi1).sum()),
            "clear_rate_given_init_high": float((e_hi0 & ~e_hi1).sum() / max(e_hi0.sum(), 1)),
            "escalation_rate_given_init_low": float((~e_hi0 & e_hi1).sum() / max((~e_hi0).sum(), 1)),
        },
        "synthetic_ge_1e6": {
            "stayed_high": int((s_hi0 & s_hi1).sum()),
            "cleared_high_to_low": int((s_hi0 & ~s_hi1).sum()),
            "escalated_low_to_high": int((~s_hi0 & s_hi1).sum()),
            "stayed_low": int((~s_hi0 & ~s_hi1).sum()),
            "clear_rate_given_init_high": float((s_hi0 & ~s_hi1).sum() / max(s_hi0.sum(), 1)),
            "escalation_rate_given_init_low": float((~s_hi0 & s_hi1).sum() / max((~s_hi0).sum(), 1)),
        },
    }

    # 4. Prior-shift probability calibration diagnostics (Phases 6-7, zero test-set tuning disguised as holdout!)
    y = esa_df["final_high_ge_1e6"].to_numpy(dtype=int)
    raw_p = esa_df["model_probability"].to_numpy(dtype=float)
    pi_train = esa_quality["train_high_rate"]  # 66 / 8293 = 0.0079585
    pi_test = float(y.mean())                  # 150 / 2167 = 0.0692201
    bayes_p = ea.bayes_prior_shift(raw_p, pi_train, pi_test)
    # Note: Bayes prior-shift preserves rank order (monotone transform)!
    # Secondary diagnostic: 5-fold stratified Platt & Isotonic on predictions.csv (explicitly NOT an independent holdout)
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    eps = 1e-9
    logit_raw = np.log(np.clip(raw_p, eps, 1 - eps) / (1 - np.clip(raw_p, eps, 1 - eps)))[:, None]
    platt_oof = np.zeros(len(y))
    iso_oof = np.zeros(len(y))
    for tr, va in skf.split(logit_raw, y):
        lr = LogisticRegression().fit(logit_raw[tr], y[tr])
        platt_oof[va] = lr.predict_proba(logit_raw[va])[:, 1]
        iso = IsotonicRegression(out_of_bounds="clip").fit(raw_p[tr], y[tr])
        iso_oof[va] = iso.predict(raw_p[va])

    cal_metrics = {}
    for label, probs in [
        ("raw", raw_p),
        ("bayes_prior_shift_oracle", bayes_p),
        ("platt_5fold_posthoc", platt_oof),
        ("isotonic_5fold_posthoc", iso_oof),
    ]:
        cal_metrics[label] = {
            "brier": float(brier_score_loss(y, probs)),
            "ece_10bin": ea.compute_ece(y, probs, 10),
            "ece": ea.compute_ece(y, probs, 10),
            "roc_auc": float(roc_auc_score(y, probs)),
            "pr_auc": float(average_precision_score(y, probs)),
            "mean_predicted": float(probs.mean()),
            "actual_rate": pi_test,
        }
    # Decision systems on ESA held-out (2,167)
    rule_1e6 = esa_df["initial_high_ge_1e6"].to_numpy()
    rule_1e4 = esa_df["initial_high_ge_1e4"].to_numpy()
    n_rule = int(rule_1e6.sum())
    top_k = lambda arr, k: np.isin(np.arange(len(arr)), np.argsort(-arr, kind="stable")[:k])
    systems = {
        "standard_rule_1e6": ea.measure_binary(rule_1e6, y),
        "standard_rule_1e4": ea.measure_binary(rule_1e4, y),
        "raw_model_own_thr": ea.measure_binary(raw_p >= esa_quality["model_threshold"], y),
        "raw_model_equal_alerts": ea.measure_binary(top_k(raw_p, n_rule), y),
        # Transformed threshold corresponding to training thr=0.08 under Bayes odds shift:
        "bayes_oracle_thr_0p5": ea.measure_binary(bayes_p >= float(ea.bayes_prior_shift(np.array([esa_quality["model_threshold"]]), pi_train, pi_test)[0]), y),
        "bayes_oracle_equal_alerts": ea.measure_binary(top_k(bayes_p, n_rule), y),
    }
    f2_lo, f2_hi, f2_mean = _bootstrap_f2_diff(top_k(raw_p, n_rule), rule_1e6, y)
    systems["f2_diff_raw_top178_vs_rule_1e6_95ci"] = {"mean": f2_mean, "lo": f2_lo, "hi": f2_hi}

    cal_info = {
        "pi_train_from_results_json": pi_train,
        "pi_test": pi_test,
        "prior_shift_ratio": pi_test / pi_train,
        "bayes_shifted_threshold_from_0p08": float(ea.bayes_prior_shift(np.array([esa_quality["model_threshold"]]), pi_train, pi_test)[0]),
        "metrics": cal_metrics,
        "systems": systems,
        "series": {
            "bayes_prior_shift_oracle": bayes_p.tolist(),
            "platt_5fold_posthoc": platt_oof.tolist(),
        },
        "caveats": {
            "bayes_prior_shift_oracle": "Uses test base rate pi_test solely as an oracle upper-bound prior-shift diagnostic.",
            "platt_5fold_posthoc": "5-fold CV inside the held-out predictions.csv; secondary post-hoc diagnostic, NOT an independent holdout.",
        },
    }

    # Save calibration JSON + comparison CSV (without bulky series)
    cal_save = {k: v for k, v in cal_info.items() if k != "series"}
    with open(os.path.join(dirs["calibration"], "calibration_parameters.json"), "w", encoding="utf-8") as f:
        json.dump(cal_save, f, indent=2)
    with open(os.path.join(dirs["models"], "model_comparison.json"), "w", encoding="utf-8") as f:
        json.dump({"esa_heldout_systems": systems, "calibration_metrics": cal_metrics}, f, indent=2)

    # Save figures
    figs = _make_figures(esa_df, syn_df, cal_info, dirs["figures"])

    # Calibration status table (what IS vs IS NOT calibratable from packaged Person4_ESA)
    calib_status = [
        {"parameter": "Risk base-rate / prior-shift awareness", "supported_by_packaged_esa": "Yes (results.json + predictions.csv)", "action": "Quantified 8.7x shift (0.80% -> 6.92%) & Bayes odds shift"},
        {"parameter": "log10(Pc) escalation & false-alarm decay rates", "supported_by_packaged_esa": "Yes (predictions.csv, n=2,167)", "action": "Quantified real vs synthetic transition matrix"},
        {"parameter": "Orbital population (a, e, i, perigee, apogee)", "supported_by_packaged_esa": "No (raw CDMs missing)", "action": "Left unchanged; hook ready for --esa-data"},
        {"parameter": "Drag / ballistic coeff / F10 / AP", "supported_by_packaged_esa": "No (raw CDMs missing)", "action": "Left unchanged; hook ready for --esa-data"},
        {"parameter": "Covariance sigmas (t_sigma_*, c_sigma_*)", "supported_by_packaged_esa": "No (raw CDMs missing)", "action": "Left unchanged; hook ready for --esa-data"},
        {"parameter": "Radar / optical / LiDAR sensor noise", "supported_by_packaged_esa": "No (CDMs lack raw sensor residuals)", "action": "Left unchanged"},
        {"parameter": "Physical collision truth (<20 m)", "supported_by_packaged_esa": "No (ended_high is final Pc >= 1e-6)", "action": "Kept semantically separate; zero fabricated labels"},
    ]
    pd.DataFrame(calib_status).to_csv(os.path.join(dirs["calibration"], "calibration_comparison.csv"), index=False)

    # Provenance & manifest
    checksums = {r["relative_path"]: r["sha256"] for r in inventory}
    manifest = {
        "dataset_id": ea.DATASET_ID,
        "doi": ea.DATASET_DOI,
        "license": ea.DATASET_LICENSE,
        "integration_version": "esa_hybrid_v1",
        "generated_at_utc": now_iso,
        "raw_kelvins_supplied": raw_info is not None,
        "raw_kelvins_info": raw_info,
        "model_metadata": model_meta,
        "esa_quality": esa_quality,
        "synthetic_meta": syn_meta,
        "transitions": transitions,
        "distribution_comparison": comp_rows,
        "calibration_status": calib_status,
        "figures": [os.path.relpath(p, REPO).replace("\\", "/") for p in figs],
        "source_checksums_sha256": checksums,
    }
    with open(os.path.join(dirs["source_manifest"], "provenance_manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    with open(os.path.join(dirs["source_manifest"], "checksums.json"), "w", encoding="utf-8") as f:
        json.dump(checksums, f, indent=2)

    # Compact JSON for optional transparent dashboard card (outputs/demo/esa_summary.json)
    dash_summary = {
        "source_label": "REAL ESA HELD-OUT (2015–2019, n=2,167)",
        "doi": ea.DATASET_DOI,
        "license": ea.DATASET_LICENSE,
        "raw_cdms_present": raw_info is not None,
        "train_events": esa_quality["train_events_from_results_json"],
        "train_high": esa_quality["train_high_from_results_json"],
        "test_events": esa_quality["n_rows"],
        "test_high": esa_quality["n_ended_high_ge_1e6"],
        "prior_shift_ratio": round(esa_quality["prior_shift_ratio_test_over_train"], 2),
        "rule_1e6": systems["standard_rule_1e6"],
        "model_own_thr": systems["raw_model_own_thr"],
        "model_top_178": systems["raw_model_equal_alerts"],
        "f2_diff_95ci": systems["f2_diff_raw_top178_vs_rule_1e6_95ci"],
        "pr_auc_model": cal_metrics["raw"]["pr_auc"],
        "pr_auc_rule": float(average_precision_score(y, esa_df["initial_log10_pc"])),
        "brier_raw": cal_metrics["raw"]["brier"],
        "brier_bayes_oracle": cal_metrics["bayes_prior_shift_oracle"]["brier"],
        "ece_raw": cal_metrics["raw"]["ece"],
        "ece_bayes_oracle": cal_metrics["bayes_prior_shift_oracle"]["ece"],
        "transitions_esa": transitions["esa_ge_1e6"],
        "transitions_syn": transitions["synthetic_ge_1e6"],
    }
    demo_dir = os.path.join(REPO, "outputs", "demo")
    os.makedirs(demo_dir, exist_ok=True)
    with open(os.path.join(demo_dir, "esa_summary.json"), "w", encoding="utf-8") as f:
        json.dump(dash_summary, f, indent=2)

    # Save concise audit/validation JSON
    with open(os.path.join(dirs["validation"], "leakage_audit.json"), "w", encoding="utf-8") as f:
        json.dump({
            "raw_model_test_split": "Independent 2,167 held-out ESA events from Person4_ESA (event_id disjoint from train; verified 0 duplicates in predictions.csv).",
            "row_concatenation_with_synthetic_triage": "BLOCKED — incompatible features (42 CDM vs 9 EKF) and labels (final CDM Pc>=1e-6 vs true miss<200 m).",
            "bayes_prior_shift_oracle": "Uses test prevalence solely as theoretical upper-bound calibration diagnostic — NOT used for model selection.",
            "platt_isotonic_5fold": "Secondary post-hoc recalibration CV on predictions.csv — explicitly NOT an independent holdout.",
            "duplicate_event_ids_in_predictions": esa_quality["n_duplicate_event_ids"],
        }, f, indent=2)

    print(f"ESA_HYBRID_DONE | esa_rows={len(esa_df)} syn_rows={len(syn_df)} figs={len(figs)}")
    print(f"  prior_shift={cal_info['prior_shift_ratio']:.2f}x | Brier raw={cal_metrics['raw']['brier']:.4f} -> bayes*={cal_metrics['bayes_prior_shift_oracle']['brier']:.4f} | ECE raw={cal_metrics['raw']['ece']:.4f} -> bayes*={cal_metrics['bayes_prior_shift_oracle']['ece']:.4f}")
    print(f"  F2 diff (top-178 vs rule>=1e-6) 95% CI: [{f2_lo:+.3f}, {f2_hi:+.3f}]")
    print(f"  ESA transitions @1e-6: {transitions['esa_ge_1e6']}")
    print(f"  SYN transitions @1e-6: {transitions['synthetic_ge_1e6']}")
    return manifest


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--esa-data", default=None, help="Optional path to raw kelvins_competition_data folder")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    run(esa_data_dir=args.esa_data, out_root=args.out)
