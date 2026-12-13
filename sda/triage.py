"""Explainable AI triage: an XGBoost classifier on physics features + SHAP explanations.

Physics (fusion + Pc) does the heavy lifting; the model learns which combinations of
"how close / how sure / how fresh is the data" actually end up being real threats,
and SHAP tells the operator *why* each alert was raised.
"""
import json
import numpy as np

FEATURES = ["log10_pc", "miss_km", "mahalanobis", "sigma_major_km", "sigma_minor_km",
            "rel_speed_kms", "hours_to_tca", "max_data_age_h", "min_obs_count"]
LABELS = {
    "log10_pc": "Collision probability",
    "miss_km": "Predicted miss distance",
    "mahalanobis": "Miss distance in sigmas",
    "sigma_major_km": "Position uncertainty (major)",
    "sigma_minor_km": "Position uncertainty (minor)",
    "rel_speed_kms": "Relative speed",
    "hours_to_tca": "Time to closest approach",
    "max_data_age_h": "Age of tracking data",
    "min_obs_count": "Number of observations",
}


def to_matrix(feat):
    return np.column_stack([np.asarray(feat[f], float) for f in FEATURES])


def train(X, y, seed=0):
    import xgboost as xgb
    from sklearn.model_selection import StratifiedKFold
    pos = max(int(y.sum()), 1)
    params = dict(n_estimators=300, max_depth=3, learning_rate=0.05, subsample=0.9,
                  colsample_bytree=0.9, min_child_weight=1, reg_lambda=1.0,
                  scale_pos_weight=(len(y) - pos) / pos, eval_metric="logloss",
                  random_state=seed, n_jobs=2)
    # out-of-fold probabilities to choose an honest threshold
    oof = np.zeros(len(y))
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    for tr, te in skf.split(X, y):
        m = xgb.XGBClassifier(**params).fit(X[tr], y[tr])
        oof[te] = m.predict_proba(X[te])[:, 1]
    # highest threshold that still catches >= 98 % of real threats out-of-fold
    thr = 0.5
    for t in np.linspace(0.95, 0.01, 95):
        if (oof[y == 1] >= t).mean() >= 0.98:
            thr = float(t)
            break
    model = xgb.XGBClassifier(**params).fit(X, y)
    return model, thr, oof


def explain(model, X):
    import shap
    expl = shap.TreeExplainer(model)
    sv = expl.shap_values(X)
    if isinstance(sv, list):
        sv = sv[1]
    return np.asarray(sv), float(np.ravel(expl.expected_value)[-1])


def save(model, thr, path_prefix):
    model.save_model(path_prefix + ".json")
    json.dump(dict(threshold=thr, features=FEATURES), open(path_prefix + "_meta.json", "w"), indent=2)


def load(path_prefix):
    import xgboost as xgb
    m = xgb.XGBClassifier()
    m.load_model(path_prefix + ".json")
    meta = json.load(open(path_prefix + "_meta.json"))
    return m, meta["threshold"]
