"""Benchmark: score each system's alerts against simulation ground truth."""
import numpy as np

SYSTEMS = [
    ("baseline", "Baseline: catalogue TLE + 5 km rule"),
    ("fusion_pc", "Sensor fusion + Pc"),
    ("fusion_pc_lidar", "Fusion + Pc + LiDAR tasking"),
    ("full", "Full system (+ AI triage)"),
]


def decisions(res):
    """Boolean alert arrays per system, aligned with that system's event list, plus true misses."""
    cfg = res["cfg"]
    out = {}
    bev = res["baseline_events"]
    out["baseline"] = (bev["miss_km"] < cfg["baseline_alert_km"], res["baseline_true_miss"])
    pcb = np.array([a["pc"] for a in res["before"]]) if res["before"] else np.zeros(0)
    pca = np.array([a["pc"] for a in res["after"]]) if res["after"] else np.zeros(0)
    ft = res["fused_true_miss"]
    out["fusion_pc"] = (pcb >= cfg["pc_alert"], ft)
    out["fusion_pc_lidar"] = (pca >= cfg["pc_alert"], ft)
    if res.get("ai_prob") is not None:
        out["full"] = ((pca >= cfg["pc_alert"]) | (res["ai_prob"] >= res["threshold"]), ft)
    return out


def score(res):
    cfg = res["cfg"]
    tev = res["truth_events"]
    n_col = int((tev["miss_km"] < cfg["collision_km"]).sum())
    n_dng = int((tev["miss_km"] < cfg["threat_km"]).sum())
    days = cfg["window_hours"] / 24
    rows = {}
    for key, (alert, true_miss) in decisions(res).items():
        a = alert.astype(bool)
        caught_col = int((a & (true_miss < cfg["collision_km"])).sum())
        caught_dng = int((a & (true_miss < cfg["threat_km"])).sum())
        false = int((a & (true_miss >= cfg["threat_km"])).sum())
        rows[key] = dict(alerts=int(a.sum()), false_alerts=false, false_alerts_per_day=false / days,
                         collisions=n_col, collisions_caught=caught_col,
                         dangerous=n_dng, dangerous_caught=caught_dng,
                         collision_recall=caught_col / n_col if n_col else None,
                         precision=caught_dng / a.sum() if a.sum() else None)
    return rows


def aggregate(scores):
    """Sum counts over several scenarios."""
    keys = set().union(*[s.keys() for s in scores])
    out = {}
    for k in keys:
        rs = [s[k] for s in scores if k in s]
        tot = {f: sum(r[f] for r in rs) for f in ("alerts", "false_alerts", "collisions",
                                                   "collisions_caught", "dangerous", "dangerous_caught")}
        tot["n_scenarios"] = len(rs)
        tot["alerts_per_day"] = tot["alerts"] / len(rs)
        tot["false_alerts_per_day"] = tot["false_alerts"] / len(rs)
        tot["collision_recall"] = tot["collisions_caught"] / tot["collisions"] if tot["collisions"] else None
        tot["precision"] = tot["dangerous_caught"] / tot["alerts"] if tot["alerts"] else None
        out[k] = tot
    return out
