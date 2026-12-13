"""Export a scenario for the 3-D command dashboard (CZML scene + JSON tables)."""
import datetime as dt
import json
import os
import numpy as np

from . import dynamics as dyn, metrics, sensors, triage

COLORS = {"PAYLOAD": [90, 170, 255, 230], "DEBRIS": [170, 170, 170, 170],
          "ROCKET BODY": [200, 160, 120, 200], "PROTECTED": [255, 153, 51, 255]}


def _iso(jd):
    return (dt.datetime(2000, 1, 1, 12) + dt.timedelta(days=jd - 2451545.0)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _category(true_miss_km, cfg):
    if true_miss_km < cfg["collision_km"]:
        return "COLLISION"
    if true_miss_km < cfg["threat_km"]:
        return "NEAR-MISS"
    return "SAFE"


def _status(pc, ai, thr, miss_km, cfg):
    if pc >= cfg["pc_alert"] or (ai is not None and ai >= thr):
        return "ALERT"
    if pc >= 1e-7 or (ai is not None and ai >= 0.05) or miss_km < 1.0:
        return "WATCH"
    return "CLEAR"


def build_czml(res, event_objs, start_iso, stop_iso):
    fpos = res["fpos"]
    dt_s = res["cfg"]["dt"]
    K = fpos.shape[0]
    theta = dyn.gmst(res["jd_now"] + np.arange(K) * dt_s / 86400)
    packets = [{"id": "document", "name": "Indigenous SDA - LEO scene", "version": "1.0",
                "clock": {"interval": f"{start_iso}/{stop_iso}", "currentTime": start_iso,
                          "multiplier": 60, "range": "LOOP_STOP", "step": "SYSTEM_CLOCK_MULTIPLIER"}}]
    for i in range(fpos.shape[1]):
        dense = i in event_objs
        stride = 2 if dense else 20
        ks = np.arange(0, K, stride)
        if ks[-1] != K - 1:
            ks = np.r_[ks, K - 1]
        ecef = dyn.eci_to_ecef(fpos[ks, i].astype(float), theta[ks]) * 1000.0
        cart = np.c_[ks * dt_s, np.round(ecef)].ravel()
        prot = res["protected"][i]
        color = COLORS["PROTECTED"] if prot else COLORS.get(res["types"][i], COLORS["DEBRIS"])
        pk = {"id": f"obj-{i}", "name": res["names"][i],
              "availability": f"{start_iso}/{stop_iso}",
              "position": {"epoch": start_iso, "referenceFrame": "FIXED",
                           "interpolationAlgorithm": "LAGRANGE", "interpolationDegree": 5,
                           "cartesian": [round(float(c), 1) if n % 4 == 0 else int(c) for n, c in enumerate(cart)]},
              "point": {"pixelSize": 7 if prot else (5 if dense else 3), "color": {"rgba": color},
                        "outlineColor": {"rgba": [0, 0, 0, 200]}, "outlineWidth": 1 if (prot or dense) else 0},
              "properties": {"type": res["types"][i], "protected": bool(prot), "norad": int(res["norad"][i])}}
        if prot:
            pk["label"] = {"text": res["names"][i], "font": "11px sans-serif", "pixelOffset": {"cartesian2": [10, -6]},
                           "fillColor": {"rgba": [255, 190, 120, 255]}, "showBackground": False,
                           "distanceDisplayCondition": {"distanceDisplayCondition": [0, 2.5e7]}}
        packets.append(pk)
    # ground sensors
    for s in sensors.SITES:
        ecef = (s["ecef"] * 1000).tolist()
        col = {"radar": [80, 220, 120, 255], "optical": [200, 120, 255, 255], "lidar": [255, 80, 80, 255]}[s["kind"]]
        packets.append({"id": f"site-{s['name']}", "name": s["name"],
                        "position": {"cartesian": ecef},
                        "point": {"pixelSize": 8, "color": {"rgba": col}, "outlineColor": {"rgba": [255, 255, 255, 255]},
                                  "outlineWidth": 1},
                        "label": {"text": s["name"], "font": "10px sans-serif",
                                  "pixelOffset": {"cartesian2": {"radar": [10, 0], "optical": [10, -12], "lidar": [10, 12]}[s["kind"]]},
                                  "horizontalOrigin": "LEFT", "fillColor": {"rgba": col},
                                  "distanceDisplayCondition": {"distanceDisplayCondition": [0, 9.0e6]}}})
    return packets


def export_demo(res, out_dir, benchmark=None):
    os.makedirs(out_dir, exist_ok=True)
    cfg = res["cfg"]
    dt_s = cfg["dt"]
    jd_now = res["jd_now"]
    start_iso = _iso(jd_now)
    stop_iso = _iso(jd_now + res["k_window"] * dt_s / 86400)
    fev = res["fused_events"]
    ft = res["fused_true_miss"]
    thr = res["threshold"]
    ai = res["ai_prob"]

    # baseline alerts that match each fused event (same pair, within 10 min)
    bev, bt = res["baseline_events"], res["baseline_true_miss"]
    b_alert = bev["miss_km"] < cfg["baseline_alert_km"]
    b_lookup = {}
    for e, a in zip(bev, b_alert):
        if a:
            b_lookup.setdefault((int(e["i"]), int(e["j"])), []).append(e["step"] * dt_s + e["tau"])

    events, event_objs = [], set()
    for e in range(len(fev)):
        b, a = res["before"][e], res["after"][e]
        p_ai = None if ai is None else float(ai[e])
        st = _status(a["pc"], p_ai, thr, a["miss_km"], cfg)
        i, j = int(fev["i"][e]), int(fev["j"][e])
        info_i, info_j = res["task_info"].get(i), res["task_info"].get(j)
        tasked = any(x and x.get("status") == "tasked" for x in (info_i, info_j)) and \
            any(k < fev["step"][e] for o in (i, j) for k in res["lidar_meas_steps"].get(o, []))
        keep = st != "CLEAR" or tasked or b["pc"] >= 1e-8
        if not keep:
            continue
        tca_s = a["tca_s"]
        shap_list = []
        if res.get("shap") is not None:
            sv = res["shap"][e]
            for k in np.argsort(-np.abs(sv))[:6]:
                f = triage.FEATURES[k]
                shap_list.append(dict(feature=f, label=triage.LABELS[f],
                                      value=float(res["features"][f][e]), shap=float(sv[k])))
        lidar = []
        for o, info in ((i, info_i), (j, info_j)):
            if info:
                d = dict(object=res["names"][o], status=info["status"])
                if info["status"] == "tasked":
                    d.update(site=info["site"], time=_iso(jd_now + info["first_step"] * dt_s / 86400), n=info["n"])
                lidar.append(d)
        in_base = any(abs(t - tca_s) < 600 for t in b_lookup.get((i, j), []))
        events.append(dict(
            id=int(e), i=i, j=j, name_i=res["names"][i], name_j=res["names"][j],
            type_i=res["types"][i], type_j=res["types"][j],
            protected=bool(res["protected"][i] or res["protected"][j]),
            tca=_iso(jd_now + tca_s / 86400), hours_to_tca=tca_s / 3600,
            rel_speed_kms=a["rel_speed"], status=st, ai_prob=p_ai, shap=shap_list,
            before=dict(pc=b["pc"], miss_m=b["miss_km"] * 1000, sig_major_m=b["sig_major"] * 1000,
                        sig_minor_m=b["sig_minor"] * 1000, m2=[x * 1000 for x in b["m2"]],
                        C2=[[c * 1e6 for c in r] for r in b["C2"]], mahalanobis=b["mahalanobis"]),
            after=dict(pc=a["pc"], miss_m=a["miss_km"] * 1000, sig_major_m=a["sig_major"] * 1000,
                       sig_minor_m=a["sig_minor"] * 1000, m2=[x * 1000 for x in a["m2"]],
                       C2=[[c * 1e6 for c in r] for r in a["C2"]], mahalanobis=a["mahalanobis"]),
            tasked=bool(tasked), lidar=lidar, in_baseline_alerts=bool(in_base),
            truth=dict(miss_m=float(ft[e] * 1000), category=_category(ft[e], cfg)),
        ))
        if st != "CLEAR" or tasked:
            event_objs.update([i, j])
    rank = {"ALERT": 0, "WATCH": 1, "CLEAR": 2}
    events.sort(key=lambda d: (rank[d["status"]], -max(d["after"]["pc"], 1e-30), -(d["ai_prob"] or 0)))

    baseline = []
    for e, a, t in zip(bev, b_alert, bt):
        if not a:
            continue
        i, j = int(e["i"]), int(e["j"])
        baseline.append(dict(name_i=res["names"][i], name_j=res["names"][j],
                             protected=bool(res["protected"][i] or res["protected"][j]),
                             tca=_iso(jd_now + (e["step"] * dt_s + e["tau"]) / 86400),
                             miss_km=float(e["miss_km"]), truth=dict(miss_m=float(t * 1000), category=_category(t, cfg))))
    baseline.sort(key=lambda d: d["miss_km"])

    sc = metrics.score(res)
    meta = dict(
        epoch=_iso(res["jd0"]), t_now=start_iso, window_end=stop_iso, seed=res["seed"],
        n_objects=res["n_objects"], n_protected=int(np.sum(res["protected"])),
        n_by_type={t: int(sum(1 for x in res["types"] if x == t)) for t in set(res["types"])},
        source=res["source"], sensor_counts=res["sensor_counts"], n_observed=res["n_observed"],
        sites=[dict(name=s["name"], kind=s["kind"], lat=s["lat"], lon=s["lon"]) for s in sensors.SITES],
        accuracy=res["accuracy"], screen_stats=res["screen_stats"],
        n_screened_fused=int(len(fev)), n_uncertain=len(res["uncertain"]),
        n_tasked=sum(1 for v in res["task_info"].values() if v["status"] == "tasked"),
        n_task_no_pass=sum(1 for v in res["task_info"].values() if v["status"] != "tasked"),
        threshold=thr, cfg=cfg, scores=sc,
    )
    with open(os.path.join(out_dir, "scene.czml"), "w") as f:
        json.dump(build_czml(res, event_objs, start_iso, stop_iso), f, separators=(",", ":"))
    json.dump(events, open(os.path.join(out_dir, "events.json"), "w"), separators=(",", ":"))
    json.dump(baseline, open(os.path.join(out_dir, "baseline.json"), "w"), separators=(",", ":"))
    json.dump(meta, open(os.path.join(out_dir, "meta.json"), "w"), indent=1, default=float)
    if benchmark is not None:
        json.dump(benchmark, open(os.path.join(out_dir, "benchmark.json"), "w"), indent=1, default=float)
    return dict(n_events=len(events), n_baseline=len(baseline))
