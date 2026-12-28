"""Real-data check for the SDA project: predict, two days ahead, which real conjunctions end up high risk.

    pip install pandas numpy scikit-learn xgboost shap matplotlib
    python esa_model.py --data "path/to/kelvins_competition_data"

--data is the folder holding train_data.zip (or train_data.csv), test_data.csv and test_data_private.csv.
Writes esa_results/: results.json, results.md, comparison.png, shap.png, predictions.csv, model.json

Data: ESA Collision Avoidance Challenge, doi.org/10.5281/zenodo.4463683, CC BY 4.0.
Each row is one Conjunction Data Message (CDM); one event_id has many. `risk` is log10(collision probability).
Rules kept here:
  * inputs use only CDMs received 2 or more days before closest approach (what an operator would have)
  * the target is the risk in the last CDM; HIGH means log10 risk >= -6, the competition's threshold
  * every choice (threshold, settings) is made by cross-validation on the training events
  * the test set is scored once, at the end
"""
import argparse, json, os
import numpy as np
import pandas as pd

HIGH, CLIP = -6.0, -6.001
LAST = ["risk", "max_risk_estimate", "max_risk_scaling", "miss_distance", "relative_speed", "mahalanobis_distance",
        "relative_position_r", "relative_position_t", "relative_position_n", "time_to_tca",
        "t_sigma_r", "t_sigma_t", "t_sigma_n", "c_sigma_r", "c_sigma_t", "c_sigma_n",
        "c_obs_used", "c_obs_available", "c_actual_od_span", "c_weighted_rms", "c_time_lastob_end", "c_time_lastob_start",
        "c_cd_area_over_mass", "c_sedr", "c_span", "c_h_apo", "c_h_per", "c_j2k_inc", "t_h_per", "F10", "AP"]
NICE = {"risk": "Latest risk", "risk_max": "Highest risk so far", "risk_mean": "Average risk so far", "risk_trend": "Risk change since first message",
        "risk_std": "Spread of risk so far", "miss_distance": "Miss distance", "mahalanobis_distance": "Miss distance in sigmas",
        "max_risk_estimate": "Worst-case risk estimate", "max_risk_scaling": "Worst-case scaling", "c_sigma_t": "Debris along-track uncertainty",
        "c_sigma_r": "Debris radial uncertainty", "c_obs_used": "Debris observations used", "n_cdm": "Number of messages",
        "time_to_tca": "Days to closest approach", "relative_speed": "Relative speed", "c_sigma_n": "Debris cross-track uncertainty", "c_actual_od_span": "Debris tracking span", "t_h_per": "Satellite perigee height", "c_sigma_trend": "Change in debris uncertainty"}


def features(cdm):
    """One row per event, from the CDMs at least 2 days before closest approach."""
    d = cdm[cdm.time_to_tca >= 2].sort_values(["event_id", "time_to_tca"], ascending=[True, False])
    g = d.groupby("event_id")
    last, first = g.last(), g.first()
    X = last[LAST].copy()
    X["n_cdm"] = g.size()
    X["risk_max"], X["risk_mean"], X["risk_std"] = g.risk.max(), g.risk.mean(), g.risk.std().fillna(0)
    X["risk_trend"] = last.risk - first.risk
    X["miss_trend"] = last.miss_distance - first.miss_distance
    X["c_sigma_trend"] = np.log10(last.c_sigma_t.clip(lower=1e-3)) - np.log10(first.c_sigma_t.clip(lower=1e-3))
    for t in ("DEBRIS", "PAYLOAD", "ROCKET BODY", "UNKNOWN"):
        X["type_" + t.replace(" ", "_").lower()] = (last.c_object_type == t).astype(int)
    return X.astype(float)


def load(folder):
    p = lambda n: os.path.join(folder, n)
    tr = pd.read_csv(p("train_data.csv") if os.path.exists(p("train_data.csv")) else p("train_data.zip"))
    te = pd.read_csv(p("test_data.csv"))
    ans = pd.read_csv(p("test_data_private.csv")).set_index("event_id")
    # training events that look like the test set: a message 2+ days out, and a last message within 1 day
    end = tr.sort_values("time_to_tca").groupby("event_id").first()
    early = tr[tr.time_to_tca >= 2].event_id.unique()
    keep = end.index[(end.time_to_tca < 1) & end.index.isin(early)]
    X = features(tr[tr.event_id.isin(keep)])
    Xt = features(te)
    return X, end.loc[X.index].risk.values, Xt, ans.loc[Xt.index].true_risk.values


def measure(alert, high):
    tp, fp, fn = int((alert & high).sum()), int((alert & ~high).sum()), int((~alert & high).sum())
    p, r = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    return dict(alerts=tp + fp, caught=tp, missed=fn, false_alerts=fp, precision=p, recall=r,
                f2=5 * p * r / max(4 * p + r, 1e-9))


def make_model(y, seed=0):
    import xgboost as xgb
    return xgb.XGBClassifier(n_estimators=250, max_depth=3, learning_rate=0.04, subsample=0.8, colsample_bytree=0.6,
                             min_child_weight=5, reg_lambda=5, random_state=seed, n_jobs=2, eval_metric="logloss")


def main():
    from sklearn.model_selection import StratifiedKFold
    from sklearn.metrics import average_precision_score, brier_score_loss
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    ap = argparse.ArgumentParser(); ap.add_argument("--data", required=True); ap.add_argument("--out", default="esa_results")
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    X, r, Xt, rt = load(a.data)
    y, yt = r >= HIGH, rt >= HIGH
    print(f"train {len(y)} events ({y.sum()} high risk) | test {len(yt)} events ({yt.sum()} high risk)")

    # out-of-fold probabilities, repeated with 5 different splits to steady the threshold
    oof = np.zeros(len(y))
    for seed in range(5):
        for tr, va in StratifiedKFold(5, shuffle=True, random_state=seed).split(X, y):
            oof[va] += make_model(y, seed).fit(X.iloc[tr], y[tr]).predict_proba(X.iloc[va])[:, 1] / 5
    grid = np.linspace(.01, .9, 90)
    thr = float(grid[int(np.argmax([measure(oof >= t, y)["f2"] for t in grid]))])
    base_grid = np.linspace(-8, -4, 81)
    base_thr = float(base_grid[int(np.argmax([measure(X.risk.values >= t, y)["f2"] for t in base_grid]))])
    print(f"thresholds chosen on training data: model {thr:.2f}, latest-risk rule {base_thr:.2f}")

    models = [make_model(y, s).fit(X, y) for s in range(5)]
    pt = np.mean([m.predict_proba(Xt)[:, 1] for m in models], axis=0)
    systems = {"Latest risk >= 1e-6 (standard rule)": (X.risk.values >= HIGH, Xt.risk.values >= HIGH),
               f"Latest risk, tuned cut-off": (X.risk.values >= base_thr, Xt.risk.values >= base_thr),
               "Model, own cut-off": (oof >= thr, pt >= thr)}
    # fair comparison: the model may raise exactly as many alerts as the standard rule, on its top-ranked events
    top = lambda p, n: np.isin(np.arange(len(p)), np.argsort(-p, kind="stable")[:n])
    systems["Model, same alert count as the rule"] = (top(oof, int((X.risk.values >= HIGH).sum())), top(pt, int((Xt.risk.values >= HIGH).sum())))
    res = {k: dict(train_cv=measure(v[0], y), test=measure(v[1], yt)) for k, v in systems.items()}

    # is the F2 difference on the test set bigger than chance? resample events 2000 times
    rng = np.random.default_rng(0); A, B = systems["Model, same alert count as the rule"][1], systems["Latest risk >= 1e-6 (standard rule)"][1]
    diff = []
    for _ in range(2000):
        i = rng.integers(0, len(yt), len(yt)); diff.append(measure(A[i], yt[i])["f2"] - measure(B[i], yt[i])["f2"])
    lo, hi = np.percentile(diff, [2.5, 97.5])
    info = dict(train_events=len(y), train_high=int(y.sum()), test_events=len(yt), test_high=int(yt.sum()), model_threshold=thr,
                rule_threshold=base_thr, systems=res, f2_gain_95ci=[float(lo), float(hi)],
                ranking_ap=dict(model=float(average_precision_score(yt, pt)), latest_risk=float(average_precision_score(yt, Xt.risk))),
                brier=float(brier_score_loss(yt, pt)), mean_predicted=float(pt.mean()), actual_rate=float(yt.mean()))
    json.dump(info, open(f"{a.out}/results.json", "w"), indent=1)
    L = ["# Real-data check: ESA conjunction messages, 2015-2019", "",
         f"Test set: {len(yt)} real events, {yt.sum()} ended high risk. Predictions use only messages 2+ days before closest approach.", "",
         "| System | Alerts | High-risk caught | Missed | False alerts | Precision | F2 |", "|---|---:|---:|---:|---:|---:|---:|"]
    for k, v in res.items():
        m = v["test"]; L.append(f"| {k} | {m['alerts']} | {m['caught']}/{yt.sum()} | {m['missed']} | {m['false_alerts']} | {100*m['precision']:.0f}% | {m['f2']:.3f} |")
    L += ["", f"F2 gain of the model over the standard rule at the same alert count: 95% range {lo:+.3f} to {hi:+.3f} (a range that includes 0 means no proven gain).",
          f"Ranking quality (average precision): model {info['ranking_ap']['model']:.3f}, latest risk alone {info['ranking_ap']['latest_risk']:.3f}.",
          f"Average predicted probability {100*pt.mean():.1f}% against an actual rate of {100*yt.mean():.1f}%.",
          "", "Data: ESA Collision Avoidance Challenge, doi.org/10.5281/zenodo.4463683, CC BY 4.0."]
    open(f"{a.out}/results.md", "w").write("\n".join(L) + "\n"); print("\n".join(L))
    pd.DataFrame(dict(event_id=Xt.index, latest_log10_risk=Xt.risk.values, model_probability=pt, model_alert=pt >= thr,
                      final_log10_risk=rt, ended_high=yt)).sort_values("model_probability", ascending=False).to_csv(f"{a.out}/predictions.csv", index=False)
    models[0].save_model(f"{a.out}/model.json")

    names = list(res); fig, ax = plt.subplots(1, 2, figsize=(12, 3.4), sharey=True)
    for x, key, title in ((ax[0], "caught", f"High-risk events caught (of {yt.sum()})"), (ax[1], "false_alerts", "False alerts")):
        v = [res[n]["test"][key] for n in names]; x.barh(names, v, color=["#9c9c9c", "#9c9c9c", "#257de0", "#257de0"], height=.55)
        for i, q in enumerate(v): x.text(q + max(v) * .015, i, str(q), va="center")
        x.set_title(title, loc="left", fontweight="bold"); x.set_xlim(0, max(v) * 1.15); x.spines[["top", "right", "left"]].set_visible(False); x.tick_params(axis="y", length=0)
    ax[0].invert_yaxis()
    fig.tight_layout(); fig.savefig(f"{a.out}/comparison.png", dpi=160); plt.close(fig)
    import shap
    sv = np.asarray(shap.TreeExplainer(models[0]).shap_values(Xt)); imp = np.abs(sv).mean(0); o = np.argsort(imp)[-10:]
    fig, x = plt.subplots(figsize=(8, 4)); x.barh([NICE.get(X.columns[i], X.columns[i]) for i in o], imp[o], color="#257de0", height=.55)
    x.set_title("What the model relies on (mean |SHAP|)", loc="left", fontweight="bold"); x.spines[["top", "right", "left"]].set_visible(False)
    fig.tight_layout(); fig.savefig(f"{a.out}/shap.png", dpi=160)


if __name__ == "__main__":
    main()
