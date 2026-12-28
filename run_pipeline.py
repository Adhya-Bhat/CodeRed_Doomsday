"""End-to-end pipeline: simulate -> fuse -> screen -> Pc -> LiDAR tasking -> train AI triage -> benchmark
-> export dashboard data.

    python run_pipeline.py              # full run (~10-15 min on a laptop)
    python run_pipeline.py --quick      # small run (~2-3 min) to check everything works
    python run_pipeline.py --tle data/active.tle   # use a real TLE catalogue instead of synthetic

Results land in outputs/:  report/ (benchmark table + charts), model/ (trained triage model),
demo/ (data the dashboard reads), cache/ (per-scenario results so reruns are fast).
"""
import argparse
import hashlib
import json
import os
import pickle
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sda.config import Config                     # noqa: E402
from sda import simulate, triage, metrics, export  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "outputs")


def cfg_key(cfg):
    return hashlib.md5(json.dumps(cfg.to_dict(), sort_keys=True).encode()).hexdigest()[:10]


def run_cached(cfg, model=None, thr=0.5, keep_demo=False, use_cache=True):
    os.makedirs(os.path.join(OUT, "cache"), exist_ok=True)
    tag = "model" if model is not None else "nomodel"
    path = os.path.join(OUT, "cache", f"seed{cfg.seed}_{cfg_key(cfg)}_{tag}{'_demo' if keep_demo else ''}.pkl")
    if use_cache and os.path.exists(path):
        print(f"  seed {cfg.seed}: loaded from cache")
        return pickle.load(open(path, "rb"))
    res = simulate.run_scenario(cfg, model=model, threshold=thr, keep_demo=keep_demo)
    pickle.dump(res, open(path, "wb"))
    return res


def make_charts(agg, out_dir):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    names = dict(metrics.SYSTEMS)
    keys = [k for k, _ in metrics.SYSTEMS if k in agg]
    labels = [names[k] for k in keys]
    fa = [agg[k]["false_alerts_per_day"] for k in keys]
    rec = [100 * (agg[k]["collision_recall"] or 0) for k in keys]
    grey, blue, ink, ink2 = "#9c9c9c", "#257de0", "#191919", "#666666"
    colors = [grey] + [blue] * (len(keys) - 1)

    fig, axes = plt.subplots(1, 2, figsize=(12, 4.2), gridspec_kw=dict(wspace=0.9))
    rec_lab = [f"{r:.0f}% ({agg[k]['collisions_caught']}/{agg[k]['collisions']})" for r, k in zip(rec, keys)]
    for ax, vals, title, labs in [(axes[0], fa, "False alerts per day", [f"{v:.1f}" for v in fa]),
                                  (axes[1], rec, "Collisions caught", rec_lab)]:
        y = np.arange(len(keys))[::-1]
        ax.barh(y, vals, color=colors, height=0.55)
        for yy, v, lab in zip(y, vals, labs):
            ax.text(v + max(vals) * 0.015, yy, lab, va="center", fontsize=10, color=ink)
        ax.set_yticks(y, labels, fontsize=10, color=ink)
        ax.set_title(title, loc="left", fontsize=12, color=ink, fontweight="bold")
        for s in ("top", "right", "left"):
            ax.spines[s].set_visible(False)
        ax.spines["bottom"].set_color("#cccccc")
        ax.tick_params(axis="x", colors=ink2, labelsize=9)
        ax.tick_params(axis="y", length=0)
        ax.set_xlim(0, max(vals) * 1.3 if max(vals) > 0 else 1)
    n = agg[keys[0]]["n_scenarios"]
    fig.suptitle(f"Simulated benchmark: {n} held-out 24-hour scenarios", x=0.01, y=1.07, ha="left",
                 fontsize=13, color=ink, fontweight="bold")
    fig.text(0.01, -0.02, "All numbers come from simulation with known ground truth. "
             "False alert = alert on a pass that truly missed by more than 200 m.", fontsize=9, color=ink2)
    fig.savefig(os.path.join(out_dir, "benchmark.png"), dpi=160, bbox_inches="tight")
    plt.close(fig)


def make_shap_chart(model, X, out_dir):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    sv, _ = triage.explain(model, X)
    imp = np.abs(sv).mean(0)
    order = np.argsort(imp)
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.barh(np.arange(len(order)), imp[order], color="#257de0", height=0.55)
    ax.set_yticks(np.arange(len(order)), [triage.LABELS[triage.FEATURES[k]] for k in order], fontsize=10)
    ax.set_title("What drives the AI triage (mean |SHAP|)", loc="left", fontsize=12, fontweight="bold")
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="y", length=0)
    fig.savefig(os.path.join(out_dir, "shap_importance.png"), dpi=160, bbox_inches="tight")
    plt.close(fig)


def fmt_pct(x):
    return "-" if x is None else f"{100 * x:.0f}%"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true", help="small, fast run")
    ap.add_argument("--tle", default=None, help="real TLE file to use instead of the synthetic catalogue")
    ap.add_argument("--n-objects", type=int, default=None)
    ap.add_argument("--train-seeds", type=int, nargs="*", default=None)
    ap.add_argument("--test-seeds", type=int, nargs="*", default=None)
    ap.add_argument("--no-cache", action="store_true")
    ap.add_argument("--data-mode", choices=["synthetic", "esa", "hybrid"], default="synthetic",
                    help="synthetic (default, unchanged), esa (Person4_ESA audit/calibration), or hybrid (both)")
    ap.add_argument("--esa-data", default=None,
                    help="Optional path to raw kelvins_competition_data folder (not bundled)")
    args = ap.parse_args()

    if args.data_mode == "esa":
        from scripts import run_esa_hybrid
        run_esa_hybrid.run(esa_data_dir=args.esa_data)
        return

    n_obj = args.n_objects or (500 if args.quick else 1200)
    train_seeds = args.train_seeds or ([1, 2, 3] if args.quick else [1, 2, 3, 4, 5, 6])
    test_seeds = args.test_seeds or ([42] if args.quick else [42, 43, 44, 45])
    base = dict(n_objects=n_obj, tle_file=args.tle)
    t_start = time.time()

    # 1. training scenarios ---------------------------------------------------------------
    print(f"[1/4] Simulating {len(train_seeds)} training scenarios ({n_obj} objects each)")
    Xs, ys = [], []
    for s in train_seeds:
        r = run_cached(Config(seed=s, **base), use_cache=not args.no_cache)
        if len(r["fused_events"]):
            Xs.append(triage.to_matrix(r["features"]))
            ys.append(r["labels"])
    X, y = np.vstack(Xs), np.concatenate(ys)
    print(f"      {len(y)} screened events, {int(y.sum())} dangerous (<200 m)")

    # 2. train AI triage -------------------------------------------------------------------
    print("[2/4] Training XGBoost triage model")
    model, thr, oof = triage.train(X, y)
    os.makedirs(os.path.join(OUT, "model"), exist_ok=True)
    triage.save(model, thr, os.path.join(OUT, "model", "triage"))
    print(f"      alert threshold {thr:.2f} (catches {100 * (oof[y == 1] >= thr).mean():.0f}% of dangerous "
          f"events out-of-fold)")

    # 3. held-out test scenarios ------------------------------------------------------------
    print(f"[3/4] Evaluating on {len(test_seeds)} held-out scenarios")
    scores, demo_res = [], None
    for k, s in enumerate(test_seeds):
        r = run_cached(Config(seed=s, **base), model=model, thr=thr, keep_demo=(k == 0),
                       use_cache=not args.no_cache)
        scores.append(metrics.score(r))
        if k == 0:
            demo_res = r
    agg = metrics.aggregate(scores)

    # 4. report + dashboard data -------------------------------------------------------------
    print("[4/4] Writing report and dashboard data")
    rep = os.path.join(OUT, "report")
    os.makedirs(rep, exist_ok=True)
    names = dict(metrics.SYSTEMS)
    acc = demo_res["accuracy"]
    bench = dict(test_seeds=test_seeds, train_seeds=train_seeds, n_objects=demo_res["n_objects"],
                 aggregate=agg, per_scenario=scores, threshold=thr,
                 accuracy_demo=acc, screen_stats_demo=demo_res["screen_stats"])
    json.dump(bench, open(os.path.join(rep, "benchmark.json"), "w"), indent=1, default=float)

    b = agg["baseline"]
    f = agg.get("full", agg["fusion_pc_lidar"])
    lines = [
        "# Simulated benchmark",
        "",
        f"{len(test_seeds)} held-out 24-hour scenarios, ~{demo_res['n_objects']} LEO objects each "
        f"(trained on {len(train_seeds)} other scenarios). All numbers come from simulation with known ground truth.",
        "",
        "| System | Alerts / day | False alerts / day | Collisions caught | Dangerous passes caught | Precision |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for k, _ in metrics.SYSTEMS:
        if k not in agg:
            continue
        a = agg[k]
        lines.append(f"| {names[k]} | {a['alerts_per_day']:.1f} | {a['false_alerts_per_day']:.1f} | "
                     f"{a['collisions_caught']}/{a['collisions']} | {a['dangerous_caught']}/{a['dangerous']} | "
                     f"{fmt_pct(a['precision'])} |")
    red = 100 * (1 - f["false_alerts_per_day"] / b["false_alerts_per_day"]) if b["false_alerts_per_day"] else 0
    ss = demo_res["screen_stats"]
    lines += [
        "",
        f"**Headline:** false alerts cut by {red:.0f}% ({b['false_alerts_per_day']:.0f} -> "
        f"{f['false_alerts_per_day']:.1f} per day) while catching {f['collisions_caught']}/{f['collisions']} collisions "
        f"(baseline: {b['collisions_caught']}/{b['collisions']}).",
        "",
        "## Definitions",
        "- **Collision**: true miss distance under 20 m (the combined hard-body radius). Must be alerted.",
        "- **Dangerous pass**: true miss under 200 m. An alert here is fair, so it never counts as false.",
        "- **False alert**: an alert on a pass whose true miss distance was 200 m or more.",
        "- **Baseline**: catalogue (TLE-quality) orbits propagated with no new observations; alert if predicted miss < 5 km.",
        "- **Fusion + Pc**: radar + optical fused by EKF, alert if probability of collision >= 1e-4.",
        "- **+ LiDAR tasking**: uncertain events trigger laser ranging passes before TCA, then Pc is recomputed.",
        "- **Full system**: Pc >= 1e-4 OR AI triage probability >= threshold.",
        "",
        "## Orbit accuracy (demo scenario)",
        f"- Position error at t_now: fused {1000 * (acc['median_err_now_fused_km'] or 0):.0f} m vs catalogue "
        f"{1000 * acc['median_err_now_catalog_km']:.0f} m (median)",
        f"- Position error 24 h ahead: fused {1000 * acc['median_err_24h_fused_km']:.0f} m vs catalogue "
        f"{1000 * acc['median_err_24h_catalog_km']:.0f} m (median)",
        f"- Filter honesty: {100 * acc['frac_within_3sigma_now']:.1f}% of objects are within their 3-sigma bound",
        "",
        "## Screening speed (demo scenario)",
        f"- Brute force would test {ss['brute_force_pairs']:,} object pairs over the window; the KD-tree "
        f"pre-filter tested {ss['kdtree_pairs']:,} ({100 * ss['kdtree_pairs'] / ss['brute_force_pairs']:.3f}%).",
    ]
    open(os.path.join(rep, "benchmark.md"), "w").write("\n".join(lines) + "\n")
    make_charts(agg, rep)
    make_shap_chart(model, X, rep)

    info = export.export_demo(demo_res, os.path.join(OUT, "demo"), benchmark=bench)
    print(f"      dashboard: {info['n_events']} events, {info['n_baseline']} baseline alerts")
    print("\n" + "\n".join(lines[4:4 + 2 + len(agg)]))
    print(f"\nDone in {(time.time() - t_start) / 60:.1f} min. "
          f"Report: outputs/report/benchmark.md  |  Dashboard: python server.py")
    if args.data_mode == "hybrid":
        from scripts import run_esa_hybrid
        print("\n[hybrid] Running ESA cross-domain adapter & calibration diagnostics...")
        run_esa_hybrid.run(esa_data_dir=args.esa_data)


if __name__ == "__main__":
    main()
