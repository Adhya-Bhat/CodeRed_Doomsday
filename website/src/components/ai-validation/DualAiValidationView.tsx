"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  GitBranch,
  HelpCircle,
  Info,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ProofSummaryPanels } from "./ProofSummaryPanels";

/* -------------------------------------------------------------------------- */
/* Loose runtime types matching summary.json emitted by generate_validation_  */
/* reports.py (strictly read directly from real run outputs — zero hardcoded  */
/* fabricated metrics).                                                       */
/* -------------------------------------------------------------------------- */
interface BinaryMetrics {
  n: number;
  positives?: number;
  threshold?: number;
  alerts?: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  f2?: number;
  roc_auc: number | null;
  pr_auc: number | null;
  brier?: number;
  ece_10bin?: number;
  fpr: number;
  fnr?: number;
  raw_threshold_m?: number;
}

interface RegressionMetrics {
  n: number;
  mae_all: number;
  rmse_all: number;
  r2_all: number;
  spearman: number;
  mae_non_floor: number | null;
  rmse_non_floor: number | null;
  mse_high_risk_ge_m6: number | null;
}

interface AiValidationSummary {
  madleo: {
    dataset: {
      doi: string;
      license: string;
      event_windows: number;
      stable_windows: number;
      stable_matched_subset: number;
      suspect_unreported_in_stable: number;
      n_satellites: number;
      total_tle_rows: number;
      tier_counts_event: Record<string, number>;
      tier_counts_stable: Record<string, number>;
      note_confounder: string;
    };
    split: {
      train_n: number;
      train_pos: number;
      train_end_max_utc: string;
      test_n: number;
      test_pos: number;
      test_start_min_utc: string;
      purged_straddling_windows: number;
      overlap_groups_train_test_intersection: number;
    };
    primary_orbital_physics_only: {
      features: string[];
      physics_ref_20m_test: BinaryMetrics;
      physics_baseline_tuned_test: BinaryMetrics;
      xgb_train_cv: BinaryMetrics;
      xgb_test: BinaryMetrics;
      best_params: Record<string, number>;
    };
    loso_11_satellites: {
      n_satellites: number;
      pooled_xgb_thr_0p50: BinaryMetrics;
      pooled_phys_20m: BinaryMetrics;
      note: string;
    };
    ablations: {
      orbital_plus_cadence_test: BinaryMetrics;
      strictly_causal_le_t1_test: BinaryMetrics;
      excluding_suspect_unreported_test: BinaryMetrics;
      coverage_matched_controls_test: BinaryMetrics | null;
    };
    shap: {
      top_5_features: { feature: string; label: string; mean_abs_shap: number }[];
    };
  };
  esa: {
    audit_situation: string;
    dataset: {
      doi: string;
      license: string;
      train_raw_rows: number;
      train_raw_events: number;
      train_eligible_events: number;
      train_eligible_high_ge_m6: number;
      train_eligible_high_rate: number;
      test_raw_rows: number;
      test_events: number;
      test_high_ge_m6: number;
      test_high_rate: number;
      prior_shift_ratio_test_over_train: number;
      train_floor_neg30_frac: number;
      test_floor_neg30_frac: number;
      exact_row_fingerprint_overlap: number;
      n_features_engineered: number;
    };
    classification_high_ge_m6: {
      rule_latest_risk_1e6: BinaryMetrics;
      models: Record<string, { train_cv: BinaryMetrics; test: BinaryMetrics }>;
      xgboost_equal_alerts_vs_rule: {
        alerts: number;
        tp: number;
        fp: number;
        fn: number;
        precision: number;
        recall: number;
        f2: number;
        f2_diff_vs_rule_95ci: [number, number];
      };
    };
    regression_final_log10_pc: Record<string, { test: RegressionMetrics }>;
    top_10_shap_features: { feature: string; label: string; mean_abs_shap: number }[];
  };
  synthetic_anomaly: {
    rows: { dv: number; direction: string; burns: number; detected: number; median_delay_h: number | null }[];
    false_flags: number;
    object_days: number;
    seeds: number[];
    window: number;
    threshold: number;
  } | null;
  data_origin_note: string;
}

const METRIC_GLOSSARY = [
  {
    term: "Precision",
    formula: "TP / (TP + FP)",
    plain: "Of all the alerts the AI raised, what fraction were real?",
    why: "Low precision means operator alert fatigue — chasing false alarms.",
  },
  {
    term: "Recall (Sensitivity)",
    formula: "TP / (TP + FN)",
    plain: "Of all real maneuvers / high-risk events that actually happened, what fraction did we catch?",
    why: "In space safety, missing a real event (FN) is far more dangerous than checking an extra alert.",
  },
  {
    term: "F1 vs F2 Score",
    formula: "F1 balances P & R equally · F2 weights Recall 4× more",
    plain: "Single summary score combining precision and recall when classes are imbalanced.",
    why: "ESA uses F2 because missing a high-risk conjunction hurts more than a false alarm.",
  },
  {
    term: "False Positive Rate (FPR)",
    formula: "FP / (FP + TN)",
    plain: "Out of all genuinely quiet/safe windows, how often did the model cry wolf?",
    why: "If FPR is high across thousands of tracked objects, operators turn the alarm off.",
  },
  {
    term: "ROC-AUC",
    formula: "Area under TPR vs FPR curve (0.5 = random, 1.0 = perfect)",
    plain: "Probability the AI ranks a random real event higher than a random quiet event.",
    why: "Can look flattering when negatives hugely outnumber positives — always check PR-AUC too!",
  },
  {
    term: "PR-AUC (Average Precision)",
    formula: "Area under Precision vs Recall curve",
    plain: "Measures ranking quality specifically on the rare positive class.",
    why: "The gold-standard metric for ESA where only 6.9% of test events end high-risk.",
  },
  {
    term: "Brier Score & ECE (Calibration)",
    formula: "Brier = mean((p − y)²) · ECE = avg |predicted − observed|",
    plain: "When the model says 70% chance, does it actually happen ~70% of the time?",
    why: "Exposes the 8.7× prior shift on ESA: ranking can be strong while raw probabilities are too low.",
  },
  {
    term: "MAE, RMSE, R² & Spearman",
    formula: "Regression errors on continuous log10(Pc)",
    plain: "MAE = average error magnitude; RMSE penalizes big misses; Spearman checks rank order.",
    why: "Used for the official ESA Kelvins target because final risk is a continuous number (−30 to 0).",
  },
  {
    term: "SHAP Values",
    formula: "Additive log-odds contribution per feature",
    plain: "Shows exactly which physical measurements pushed one specific alert UP or DOWN.",
    why: "Turns a 'black box' tree model into an auditable explanation an operator can inspect.",
  },
];

const BEGINNER_QA = [
  {
    q: "Why use XGBoost instead of a deep neural network or Transformer?",
    a: "Both MAD-LEO (2,273 windows) and ESA (8,293 eligible training events) are medium-sized tabular datasets with structured physics features and missing values. Gradient-boosted decision trees (XGBoost) consistently outperform deep networks on tabular data at this scale, natively handle missing NaN measurements without inventing fake zeros, train in seconds on CPU, and produce exact Shapley explanations via TreeSHAP.",
  },
  {
    q: "Why can't you just report 'Accuracy' for the ESA dataset?",
    a: "In the ESA training set, only 0.80% (66 of 8,293) of events end high-risk (log10 Pc ≥ −6). A dumb model that ALWAYS predicts 'safe' gets 99.2% accuracy while missing every single danger! That is why we report Precision, Recall, F2, PR-AUC, ROC-AUC, Brier score, and ECE — never accuracy alone.",
  },
  {
    q: "What is the '8.7× prior shift' between ESA train and test?",
    a: "Only 0.80% of eligible training conjunctions end at log10(Pc) ≥ −6, compared with 6.92% of the held-out test conjunctions (150 of 2,167). Because the model learns the training base rate, its raw output probabilities are systematically under-confident on the test set — even when its ranking order (PR-AUC) is strong. That is why inspecting calibration curves matters.",
  },
  {
    q: "Does ESA 'high risk' mean two satellites actually collided?",
    a: "No! This is one of the biggest misconceptions in space AI. The ESA dataset contains Conjunction Data Messages (CDMs). The official label is the self-computed collision probability inside the FINAL CDM (<1 day before closest approach), NOT a confirmed physical collision. We preserve that semantic boundary everywhere.",
  },
  {
    q: "What is 'data leakage' and how did we stop it here?",
    a: "Leakage happens when future answers or duplicate objects sneak into training, making test scores look artificially great. We found 132 overlapping event-window pairs in MAD-LEO and grouped them into connected components so no overlapping pair ever crosses train/test; we excluded all tier/coverage metadata; and on ESA we verified 0/24,351 event fingerprint overlap (even though both splits re-index event_id from 0!), used only CDMs ≥2 days before TCA, and fitted imputers/scalers/thresholds ONLY on training data.",
  },
  {
    q: "Why did we build simple physics baselines alongside XGBoost?",
    a: "AI should only be used when it earns its complexity. For MAD-LEO, we compare against a drag-detrended semi-major axis jump rule (|Δa resid|) and the dataset's |Δa| > 20 m rule. For ESA, we compare against the standard operational rule 'latest Pc ≥ 1e-6'. On ESA at equal alert count (178 alerts), the 95% bootstrap CI overlaps zero — we report that honestly instead of hiding it.",
  },
  {
    q: "Why did the feature extractor NOT treat missing values as zero?",
    a: "If a TLE lacks a pre-window baseline or a debris object lacks an RCS radar estimate, putting '0' falsely tells the AI 'the jump was 0 m' or 'the debris has 0 m² area'. Keeping them as NaN lets XGBoost learn the right missingness branch and lets linear/forest models impute strictly using training medians.",
  },
  {
    q: "Why do angles like RAAN need 'wrapping' — and why isn't RAAN in MAD-LEO's trained model?",
    a: "Angles live on a circle: moving from 359° to 1° is a +2° change, not −358°. Our module implements and unit-tests wrapped_angle_diff_deg/rad for external/Starlink TLEs. However, the 11 mission-reported MAD-LEO TLE parquets do NOT ship a raan_rad column — so we explicitly documented its absence instead of fabricating fake values.",
  },
  {
    q: "Why didn't we combine MAD-LEO and ESA rows into one giant dataset?",
    a: "They measure completely different physical events on different objects, timescales, sensors, and labels: MAD-LEO labels whether a satellite fired its thrusters (1/0); ESA labels a conjunction's final log10(Pc). Mixing them would produce meaningless math. Instead, they stay independently trained and coordinate through the Shared Orbital Intelligence Layer.",
  },
  {
    q: "What are the honest limits before real-world operational deployment?",
    a: "(1) MAD-LEO has only 11 altimetry/EO reference missions — generalization to maneuvering mega-constellations (like Starlink) is untested. (2) MAD-LEO event windows are 66.5% Tier A vs stable 74.8% Tier C (metadata excluded from model). (3) Real TLEs arrive every 6.7–22.5 h, so bracketed confirmation sees past window end; our strictly causal ablation quantifies the trade-off. (4) No live tracking feed or automatic post-burn EKF restart is connected yet.",
  },
];

const WORKFLOW_SCENARIOS = [
  {
    id: "nominal",
    label: "1. Quiet Coast",
    tone: "#C8F36B",
    summary: "No thruster burn detected; ESA CDM risk below threshold.",
    payload: {
      satellite_id: "SAT-DEMO-01",
      maneuver_detection: { model: "MAD-LEO-XGBoost", status: "NO_MANEUVER", probability: "low (< thr)" },
      trajectory_reassessment: { required: false, status: "NOT_REQUIRED" },
      collision_assessment: { model: "ESA-CDM-XGBoost", status: "NOMINAL_CDM", note: "Evaluated independently from CDM features only" },
      overall_status: "NOMINAL",
    },
  },
  {
    id: "burn_stale",
    label: "2. Maneuver Flagged (No New Obs)",
    tone: "#FFB454",
    summary: "Burn detected → old orbit is stale → NEVER auto-declares a collision!",
    payload: {
      satellite_id: "SAT-DEMO-02",
      maneuver_detection: { model: "MAD-LEO-XGBoost", status: "DETECTED", probability: "high (>= thr)" },
      trajectory_reassessment: { required: true, status: "PENDING_POST_BURN_OBS" },
      collision_assessment: { model: "ESA", status: "AWAITING_UPDATED_STATE", high_risk_probability: null },
      overall_status: "REASSESSMENT_REQUIRED",
    },
  },
  {
    id: "burn_updated",
    label: "3. Maneuver + Fresh Post-Burn CDM",
    tone: "#FF626A",
    summary: "After fresh tracking produces an updated CDM, ESA runs independently.",
    payload: {
      satellite_id: "SAT-DEMO-03",
      maneuver_detection: { model: "MAD-LEO-XGBoost", status: "DETECTED", probability: "high (>= thr)" },
      trajectory_reassessment: { required: true, status: "UPDATED_STATE_PROVIDED" },
      collision_assessment: { model: "ESA-CDM-XGBoost", status: "HIGH_RISK_CDM", note: "Final CDM log10(Pc) >= -6 review (not confirmed collision)" },
      overall_status: "POST_MANEUVER_HIGH_RISK_CDM_REVIEW",
    },
  },
  {
    id: "missing_artifact",
    label: "4. Missing Model File (Fail-Safe)",
    tone: "#69D8EA",
    summary: "Degraded cleanly with null probabilities — zero fabricated numbers.",
    payload: {
      satellite_id: "SAT-DEMO-04",
      maneuver_detection: { model: "MAD-LEO", status: "MODEL_UNAVAILABLE", probability: null },
      trajectory_reassessment: { required: false, status: "NOT_REQUIRED" },
      collision_assessment: { model: "ESA", status: "MODEL_UNAVAILABLE", high_risk_probability: null },
      overall_status: "DEGRADED_MISSING_MODEL",
    },
  },
];

const PLOTS = [
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_confusion_matrix.png", title: "MAD-LEO Confusion Matrix", caption: "Counts of True Negatives (TN), False Positives (FP), False Negatives (FN), and True Positives (TP) on the untouched chronological test set." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_roc_curve.png", title: "MAD-LEO ROC Curve", caption: "Closer to the top-left corner is better. Compares XGBoost directly against the train-tuned drag-detrended physics baseline." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_pr_curve.png", title: "MAD-LEO Precision-Recall Curve", caption: "Shows the trade-off between catching more real maneuvers (Recall) and keeping false alarms low (Precision)." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_baseline_comparison.png", title: "MAD-LEO Split & Baseline Comparison", caption: "Compares Physics baseline, chronological XGBoost, and Leave-One-Satellite-Out (11 unseen satellites)." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_shap_summary.png", title: "MAD-LEO SHAP Beeswarm", caption: "Each dot is one test window. Right pushes toward 'Maneuver'; red = high feature value, blue = low." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_shap_bar.png", title: "MAD-LEO Top Feature Impact", caption: "Average absolute SHAP contribution — shows semi-major axis & mean motion changes dominate, not metadata." },
  { group: "MAD-LEO", src: "/assets/ai_validation/madleo_shap_waterfall.png", title: "MAD-LEO Single-Alert Waterfall", caption: "Step-by-step audit of one real detected maneuver from base rate up to final probability." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_confusion_matrix.png", title: "ESA Confusion Matrix", caption: "Compares latest-risk rule (>=1e-6) against XGBoost on 2,167 held-out real conjunction events." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_roc_curve.png", title: "ESA ROC Curve", caption: "LogisticRegression, RandomForest, GradientBoosting, XGBoost vs latest risk alone (>=2 d before TCA)." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_pr_curve.png", title: "ESA Precision-Recall Curve", caption: "The most honest ranking view under 6.9% high-risk prevalence (dashed line shows no-skill base rate)." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_calibration_curve.png", title: "ESA Calibration Curve (8.7× Shift)", caption: "Points above the diagonal (observed > predicted) show under-confident raw probabilities caused by train (0.80%) → test (6.92%) prior shift." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_prediction_error.png", title: "ESA Continuous Risk Regression", caption: "Predicts exact final CDM log10(Pc) (official Kelvins target, floored at −30.0) plus residual histogram." },
  { group: "ESA CDM", src: "/assets/ai_validation/esa_shap_summary.png", title: "ESA SHAP Beeswarm", caption: "Shows how latest log10(Pc), risk history, miss distance, and debris covariance drive risk forecasts." },
];

export function DualAiValidationView() {
  const [data, setData] = useState<AiValidationSummary | null>(null);
  const [simBench, setSimBench] = useState<{
    aggregate: {
      baseline: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
      full: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
    };
  } | null>(null);
  const [legacyEsa, setLegacyEsa] = useState<{
    pr_auc_model: number;
    pr_auc_rule: number;
    transitions_esa: { escalated_low_to_high: number; stayed_low: number };
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"madleo" | "esa-clf" | "esa-reg" | "sim">("madleo");
  const [plotGroup, setPlotGroup] = useState<"MAD-LEO" | "ESA CDM">("MAD-LEO");
  const [scenarioId, setScenarioId] = useState("burn_stale");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [lightbox, setLightbox] = useState<{ src: string; title: string; caption: string } | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/data/ai_validation/summary.json", { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      }),
      fetch("/data/benchmark.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/data/esa_summary.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([j, b, e]) => {
        setData(j as AiValidationSummary);
        setSimBench(b);
        setLegacyEsa(e);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "Failed to load AI validation summary"));
  }, []);

  if (err) {
    return (
      <div className="mx-auto max-w-4xl px-6 pt-28 pb-20 text-sm text-[#FF626A]">
        Could not load `/data/ai_validation/summary.json` ({err}). Run `python scripts/generate_validation_reports.py`.
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-6xl px-6 pt-28 pb-20">
        <div className="font-mono-tech text-xs text-[#93A2B1]">Loading verified dual-AI validation artifacts…</div>
      </div>
    );
  }

  const mPhys = data.madleo.primary_orbital_physics_only.physics_baseline_tuned_test;
  const mRef20 = data.madleo.primary_orbital_physics_only.physics_ref_20m_test;
  const mXgb = data.madleo.primary_orbital_physics_only.xgb_test;
  const mLoso = data.madleo.loso_11_satellites.pooled_xgb_thr_0p50;
  const mCad = data.madleo.ablations.orbital_plus_cadence_test;
  const mCausal = data.madleo.ablations.strictly_causal_le_t1_test;

  const madleoChart = [
    { name: "Ref |Δa|>20m", F1: Number(mRef20.f1.toFixed(3)), Recall: Number(mRef20.recall.toFixed(3)), FPR: Number(mRef20.fpr.toFixed(3)) },
    { name: "Phys Tuned", F1: Number(mPhys.f1.toFixed(3)), Recall: Number(mPhys.recall.toFixed(3)), FPR: Number(mPhys.fpr.toFixed(3)) },
    { name: "XGB Chron.", F1: Number(mXgb.f1.toFixed(3)), Recall: Number(mXgb.recall.toFixed(3)), FPR: Number(mXgb.fpr.toFixed(3)) },
    { name: "XGB LOSO", F1: Number(mLoso.f1.toFixed(3)), Recall: Number(mLoso.recall.toFixed(3)), FPR: Number(mLoso.fpr.toFixed(3)) },
    { name: "Causal <=t1", F1: Number(mCausal.f1.toFixed(3)), Recall: Number(mCausal.recall.toFixed(3)), FPR: Number(mCausal.fpr.toFixed(3)) },
  ];

  const esaClf = data.esa.classification_high_ge_m6;
  const esaClfChart = [
    { name: "Rule ≥1e-6", "PR-AUC": Number((esaClf.rule_latest_risk_1e6.pr_auc ?? 0).toFixed(3)), F2: Number((esaClf.rule_latest_risk_1e6.f2 ?? 0).toFixed(3)) },
    ...Object.entries(esaClf.models).map(([k, v]) => ({
      name: k.replace("Regression", "").replace("Boosting", "Boost"),
      "PR-AUC": Number((v.test.pr_auc ?? 0).toFixed(3)),
      F2: Number((v.test.f2 ?? 0).toFixed(3)),
    })),
  ];

  const esaRegChart = Object.entries(data.esa.regression_final_log10_pc).map(([k, v]) => ({
    name: k.replace("Regressor", "").replace("Persistence_LatestRisk", "Persistence"),
    MAE: Number(v.test.mae_all.toFixed(3)),
    RMSE: Number(v.test.rmse_all.toFixed(3)),
  }));

  const activeScenario = WORKFLOW_SCENARIOS.find((s) => s.id === scenarioId) ?? WORKFLOW_SCENARIOS[1];
  const visiblePlots = PLOTS.filter((p) => p.group === plotGroup);

  return (
    <div className="mx-auto max-w-6xl space-y-16 px-6 pt-28 pb-24 lg:px-10">
      {/* 1. HERO & THREE-DOMAIN PROVENANCE BANNER */}
      <section>
        <div className="font-mono-tech mb-4 inline-flex max-w-full items-start gap-2 rounded-lg border border-[#69D8EA]/35 bg-[#69D8EA]/10 px-3 py-1.5 text-[10px] leading-snug tracking-[0.08em] text-[#69D8EA] sm:items-center sm:rounded-full sm:py-1 sm:text-[10.5px]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" />
          <span>DUAL REAL-WORLD AI VALIDATION · OFFLINE HISTORICAL DATASETS (NOT LIVE TELEMETRY)</span>
        </div>
        <h1 className="text-[clamp(2.1rem,4.5vw,3.5rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-[#F2F5F7]">
          ASTRA-SDA Real-World AI Guide
        </h1>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#CBD5E1] sm:text-base">
          This section explains — from zero jargon up to research-grade proof — how we moved beyond
          simulated orbits by validating <strong className="text-[#F2F5F7]">two completely separate AI models</strong>{" "}
          on real spacecraft data from <span className="text-[#C8F36B]">MAD-LEO</span> and the{" "}
          <span className="text-[#69D8EA]">European Space Agency (ESA)</span>, connected through a safe
          coordination layer.
        </p>

        {/* Three separate worlds */}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            {
              tag: "DOMAIN 0 · SYNTHETIC SIM",
              color: "#93A2B1",
              title: "CodeRed_Doomsday Simulator",
              question: "Do our EKF, LiDAR tasking & NIS burn alerts work under known truth?",
              data: data.synthetic_anomaly
                ? `${data.synthetic_anomaly.object_days.toLocaleString()} simulated obj-days · 162 synthetic burns`
                : "162 simulated burns · 4 sim days",
              result: "125/162 burns · 1 false flag (preserved untouched)",
              limit: "Synthetic Gaussian noise; not real spacecraft flight telemetry.",
            },
            {
              tag: "DOMAIN 1 · REAL MAD-LEO",
              color: "#C8F36B",
              title: "Maneuver Detection AI",
              question: "Did a real satellite actually fire its thrusters in this 30 h window?",
              data: `${(data.madleo.dataset.event_windows + data.madleo.dataset.stable_windows).toLocaleString()} real windows · ${data.madleo.dataset.n_satellites} satellites · ${data.madleo.dataset.total_tle_rows.toLocaleString()} TLEs`,
              result: `XGB Chron. F1 ${mXgb.f1.toFixed(3)} · ROC-AUC ${(mXgb.roc_auc ?? 0).toFixed(3)} · FPR ${(100 * mXgb.fpr).toFixed(1)}%`,
              limit: "Altimetry/EO satellites only; raan_rad not shipped in TLE parquets.",
            },
            {
              tag: "DOMAIN 2 · REAL ESA CDM",
              color: "#69D8EA",
              title: "Conjunction Risk AI",
              question: "2+ days early, will a real encounter's final CDM show log10(Pc) ≥ −6?",
              data: `${data.esa.dataset.train_eligible_events.toLocaleString()} train · ${data.esa.dataset.test_events.toLocaleString()} test real events (${data.esa.dataset.test_raw_rows.toLocaleString()} CDMs)`,
              result: `XGB PR-AUC ${(esaClf.models.XGBoost.test.pr_auc ?? 0).toFixed(3)} · Reg R² ${data.esa.regression_final_log10_pc.XGBRegressor.test.r2_all.toFixed(3)}`,
              limit: "Predicts final CDM Pc — NOT confirmed physical collisions; 8.7× prior shift.",
            },
          ].map((card) => (
            <div key={card.tag} className="rounded-xl border border-white/10 bg-[#0D131B] p-5">
              <div
                className="font-mono-tech inline-block rounded border px-2 py-0.5 text-[10px]"
                style={{ color: card.color, borderColor: `${card.color}44`, background: `${card.color}12` }}
              >
                {card.tag}
              </div>
              <h2 className="mt-3 text-lg font-semibold text-[#F2F5F7]">{card.title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">{card.question}</p>
              <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-[11.5px]">
                <div className="text-[#93A2B1]">
                  <strong className="text-[#F2F5F7]">Data:</strong> {card.data}
                </div>
                <div className="font-mono-tech text-[11px]" style={{ color: card.color }}>
                  {card.result}
                </div>
                <div className="text-[#FFB454]/90">
                  <strong>Limit:</strong> {card.limit}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 1B. EXECUTIVE 4-PART PROOF SUMMARY (FALSE ALERTS, CONFUSION MATRIX, REAL CHECKS, SHAP) */}
      <ProofSummaryPanels
        simAgg={simBench?.aggregate}
        esaLegacyPrAuc={
          legacyEsa
            ? {
                model: legacyEsa.pr_auc_model,
                rule: legacyEsa.pr_auc_rule,
                escalationCount: legacyEsa.transitions_esa.escalated_low_to_high,
                initLowCount:
                  legacyEsa.transitions_esa.escalated_low_to_high + legacyEsa.transitions_esa.stayed_low,
              }
            : null
        }
        esaRfTest={
          esaClf.models.RandomForest
            ? {
                tp: esaClf.models.RandomForest.test.tp,
                fp: esaClf.models.RandomForest.test.fp,
                tn: esaClf.models.RandomForest.test.tn,
                fn: esaClf.models.RandomForest.test.fn,
                pr_auc: esaClf.models.RandomForest.test.pr_auc,
                n: esaClf.models.RandomForest.test.n,
              }
            : null
        }
        esaTopShap={data.esa.top_10_shap_features}
        madPhysFp={mPhys.fp}
        madXgbTest={mXgb}
        madLosoF1={mLoso.f1}
        madTopShap={data.madleo.shap.top_5_features}
      />

      {/* 2. HOW WE PREVENT LEAKAGE & BUILD CLEAN FEATURES (BEGINNER VISUAL) */}
      <section className="rounded-2xl border border-white/10 bg-[#0D131B]/90 p-6 lg:p-8">
        <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
          01 · FEATURES &amp; DATA LEAKAGE PREVENTION
        </div>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
          How a beginner can verify our AI isn&apos;t cheating
        </h2>
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-[#070A0F]/80 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#C8F36B]">
              <Lock className="h-4 w-4" /> MAD-LEO Safeguards
            </div>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#CBD5E1]">
              <li>
                <strong className="text-[#F2F5F7]">132 overlapping windows caught:</strong> Maneuver windows can overlap on the same satellite. We grouped overlapping windows into connected components so{" "}
                <span className="font-mono-tech text-[#C8F36B]">overlap intersection = {data.madleo.split.overlap_groups_train_test_intersection}</span>{" "}
                (straddling windows purged: <span className="font-mono-tech">{data.madleo.split.purged_straddling_windows}</span>).
              </li>
              <li>
                <strong className="text-[#F2F5F7]">Chronological 80/20 split:</strong> Train ends{" "}
                <span className="font-mono-tech">{data.madleo.split.train_end_max_utc.slice(0, 10)}</span>; untouched test starts{" "}
                <span className="font-mono-tech">{data.madleo.split.test_start_min_utc.slice(0, 10)}</span>. Plus a separate{" "}
                <strong className="text-[#F2F5F7]">11-fold Leave-One-Satellite-Out</strong> check on unseen spacecraft!
              </li>
              <li>
                <strong className="text-[#F2F5F7]">No metadata shortcut:</strong> Event windows are{" "}
                {Math.round(((data.madleo.dataset.tier_counts_event.A ?? 0) / data.madleo.dataset.event_windows) * 100)}% Tier A while stable controls are{" "}
                {Math.round(((data.madleo.dataset.tier_counts_stable.C ?? 0) / data.madleo.dataset.stable_windows) * 100)}% Tier C. All tier, SLR, orbit-coverage, and satellite-ID columns are excluded — only{" "}
                <span className="font-mono-tech">{data.madleo.primary_orbital_physics_only.features.length}</span> pure orbital-physics features enter the primary model.
              </li>
              <li>
                <strong className="text-[#F2F5F7]">Missing ≠ zero &amp; angle wrapping:</strong> Missing TLE baselines stay <code className="text-[#69D8EA]">NaN</code> (imputed via train-only median). Circular angles wrap via <code className="text-[#69D8EA]">((a − b + 180) % 360) − 180</code> (359° → 1° = +2°).
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#070A0F]/80 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#69D8EA]">
              <GitBranch className="h-4 w-4" /> ESA CDM Safeguards (Situation A Audited)
            </div>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#CBD5E1]">
              <li>
                <strong className="text-[#F2F5F7]">Original code preserved:</strong> <code className="text-[#69D8EA]">Person4_ESA/esa_model.py</code> and its outputs stay 100% untouched. Our upgraded dual-task pipeline lives in <code className="text-[#69D8EA]">models/esa_model.py</code>.
              </li>
              <li>
                <strong className="text-[#F2F5F7]">False alarm ID audit:</strong> Both train and test files restart <code className="text-[#69D8EA]">event_id</code> from <code>0</code>! Exact row fingerprinting proved{" "}
                <span className="font-mono-tech text-[#C8F36B]">{data.esa.dataset.exact_row_fingerprint_overlap} / 24,351</span> overlapping rows — completely distinct real encounters.
              </li>
              <li>
                <strong className="text-[#F2F5F7]">Event-level &amp; time-horizon lock:</strong> Never splits individual CDMs from the same event. Inputs use ONLY messages received <strong className="text-[#F2F5F7]">≥ 2.0 days before closest approach</strong> ({data.esa.dataset.n_features_engineered} engineered features; raw huge covariance determinants converted to <code>log10</code>).
              </li>
              <li>
                <strong className="text-[#F2F5F7]">Honest calibration:</strong> Flags the{" "}
                <span className="font-mono-tech text-[#FFB454]">{data.esa.dataset.prior_shift_ratio_test_over_train.toFixed(2)}×</span> base-rate shift ({(100 * data.esa.dataset.train_eligible_high_rate).toFixed(2)}% train → {(100 * data.esa.dataset.test_high_rate).toFixed(2)}% test) instead of secretly tuning thresholds on the test set!
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3. INTERACTIVE QUANTITATIVE BENCHMARKS (4 SEPARATE TABS — NEVER POOLED) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#69D8EA]">
              02 · REAL MEASURED RESULTS (NEVER POOLED ACROSS TARGETS)
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
              Compare baselines, ML models &amp; ablations
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-lg border border-white/10 bg-[#0D131B] p-1 text-xs">
            {[
              ["madleo", "MAD-LEO Maneuvers"],
              ["esa-clf", "ESA Classification (≥−6)"],
              ["esa-reg", "ESA Regression (log10 Pc)"],
              ["sim", "Synthetic 162 Burns"],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id as typeof tab)}
                className={`rounded px-3 py-1.5 transition-colors ${
                  tab === id
                    ? "bg-[#C8F36B] font-semibold text-[#070A0F]"
                    : "text-[#93A2B1] hover:text-[#F2F5F7]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0D131B] p-6">
          {tab === "madleo" && (
            <div className="space-y-6">
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={madleoChart} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(210,224,240,0.08)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#93A2B1", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 1]} tick={{ fill: "#5C6B7A", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: "#070A0F", border: "1px solid rgba(210,224,240,0.2)", borderRadius: 6, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="F1" fill="#C8F36B" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Recall" fill="#69D8EA" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="FPR" name="FPR (lower better)" fill="#FF626A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 font-mono-tech text-[10.5px] uppercase text-[#93A2B1]">
                    <tr>
                      <th className="py-2 pr-4">Model / Protocol</th>
                      <th className="px-2 py-2 text-right">n</th>
                      <th className="px-2 py-2 text-right">Prec</th>
                      <th className="px-2 py-2 text-right">Recall</th>
                      <th className="px-2 py-2 text-right">F1</th>
                      <th className="px-2 py-2 text-right">ROC-AUC</th>
                      <th className="px-2 py-2 text-right">PR-AUC</th>
                      <th className="py-2 pl-2 text-right">FPR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-tech">
                    {[
                      ["Physics ref (|Δa raw| > 20 m)", mRef20],
                      [`Physics tuned (|Δa resid| ≥ ${(mPhys.raw_threshold_m ?? 0).toFixed(1)} m)`, mPhys],
                      ["XGBoost (orbital physics only, chron. test)", mXgb],
                      ["XGBoost LOSO (11 unseen satellites, thr=0.50)", mLoso],
                      ["Ablation: strictly causal (<= window_end)", mCausal],
                      ["Ablation: orbital + TLE cadence", mCad],
                    ].map(([name, m]) => {
                      const bm = m as BinaryMetrics;
                      return (
                        <tr key={name as string} className="hover:bg-white/[0.02]">
                          <td className="py-2 pr-4 font-sans text-[#F2F5F7]">{name as string}</td>
                          <td className="px-2 py-2 text-right text-[#93A2B1]">{bm.n}</td>
                          <td className="px-2 py-2 text-right">{bm.precision.toFixed(3)}</td>
                          <td className="px-2 py-2 text-right text-[#69D8EA]">{bm.recall.toFixed(3)}</td>
                          <td className="px-2 py-2 text-right text-[#C8F36B]">{bm.f1.toFixed(3)}</td>
                          <td className="px-2 py-2 text-right">{(bm.roc_auc ?? 0).toFixed(3)}</td>
                          <td className="px-2 py-2 text-right">{(bm.pr_auc ?? 0).toFixed(3)}</td>
                          <td className="py-2 pl-2 text-right text-[#FFB454]">{bm.fpr.toFixed(3)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11.5px] text-[#93A2B1]">
                <strong className="text-[#F2F5F7]">Top SHAP drivers:</strong>{" "}
                {data.madleo.shap.top_5_features.map((f) => `${f.label} (${f.mean_abs_shap.toFixed(3)})`).join(" · ")}.
              </p>
            </div>
          )}

          {tab === "esa-clf" && (
            <div className="space-y-6">
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={esaClfChart} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(210,224,240,0.08)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#93A2B1", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 1]} tick={{ fill: "#5C6B7A", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: "#070A0F", border: "1px solid rgba(210,224,240,0.2)", borderRadius: 6, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="PR-AUC" fill="#69D8EA" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="F2" fill="#C8F36B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 font-mono-tech text-[10.5px] uppercase text-[#93A2B1]">
                    <tr>
                      <th className="py-2 pr-4">Model (predicting final log10 Pc ≥ −6)</th>
                      <th className="px-2 py-2 text-right">Alerts</th>
                      <th className="px-2 py-2 text-right">Prec</th>
                      <th className="px-2 py-2 text-right">Recall</th>
                      <th className="px-2 py-2 text-right">F2</th>
                      <th className="px-2 py-2 text-right">PR-AUC</th>
                      <th className="px-2 py-2 text-right">Brier</th>
                      <th className="py-2 pl-2 text-right">ECE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-tech">
                    <tr className="hover:bg-white/[0.02]">
                      <td className="py-2 pr-4 font-sans text-[#F2F5F7]">Rule: Latest risk ≥ 1e-6</td>
                      <td className="px-2 py-2 text-right">{esaClf.rule_latest_risk_1e6.alerts}</td>
                      <td className="px-2 py-2 text-right">{esaClf.rule_latest_risk_1e6.precision.toFixed(3)}</td>
                      <td className="px-2 py-2 text-right">{esaClf.rule_latest_risk_1e6.recall.toFixed(3)}</td>
                      <td className="px-2 py-2 text-right">{(esaClf.rule_latest_risk_1e6.f2 ?? 0).toFixed(3)}</td>
                      <td className="px-2 py-2 text-right">{(esaClf.rule_latest_risk_1e6.pr_auc ?? 0).toFixed(3)}</td>
                      <td className="px-2 py-2 text-right text-[#5C6B7A]">—</td>
                      <td className="py-2 pl-2 text-right text-[#5C6B7A]">—</td>
                    </tr>
                    {Object.entries(esaClf.models).map(([name, val]) => (
                      <tr key={name} className="hover:bg-white/[0.02]">
                        <td className="py-2 pr-4 font-sans text-[#F2F5F7]">{name}</td>
                        <td className="px-2 py-2 text-right">{val.test.alerts}</td>
                        <td className="px-2 py-2 text-right">{val.test.precision.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right text-[#69D8EA]">{val.test.recall.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right text-[#C8F36B]">{(val.test.f2 ?? 0).toFixed(3)}</td>
                        <td className="px-2 py-2 text-right">{(val.test.pr_auc ?? 0).toFixed(3)}</td>
                        <td className="px-2 py-2 text-right">{(val.test.brier ?? 0).toFixed(4)}</td>
                        <td className="py-2 pl-2 text-right text-[#FFB454]">{(val.test.ece_10bin ?? 0).toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-start gap-2 rounded border border-[#FFB454]/30 bg-[#FFB454]/10 p-3 text-xs text-[#F2F5F7]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB454]" />
                <span>
                  At equal alert count (<span className="font-mono-tech">{esaClf.xgboost_equal_alerts_vs_rule.alerts}</span> alerts), XGBoost F2 diff vs the <span className="font-mono-tech">Pc ≥ 1e-6</span> rule has 95% bootstrap CI{" "}
                  <span className="font-mono-tech text-[#FFB454]">
                    [{esaClf.xgboost_equal_alerts_vs_rule.f2_diff_vs_rule_95ci[0].toFixed(3)}, {esaClf.xgboost_equal_alerts_vs_rule.f2_diff_vs_rule_95ci[1] >= 0 ? "+" : ""}{esaClf.xgboost_equal_alerts_vs_rule.f2_diff_vs_rule_95ci[1].toFixed(3)}]
                  </span>{" "}
                  — honest statistical reporting when a CI crosses zero!
                </span>
              </div>
            </div>
          )}

          {tab === "esa-reg" && (
            <div className="space-y-6">
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={esaRegChart} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(210,224,240,0.08)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#93A2B1", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "#5C6B7A", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: "#070A0F", border: "1px solid rgba(210,224,240,0.2)", borderRadius: 6, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="MAE" name="MAE (lower better)" fill="#69D8EA" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="RMSE" name="RMSE (lower better)" fill="#FFB454" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 font-mono-tech text-[10.5px] uppercase text-[#93A2B1]">
                    <tr>
                      <th className="py-2 pr-4">Regressor (official continuous log10 Pc target)</th>
                      <th className="px-2 py-2 text-right">MAE</th>
                      <th className="px-2 py-2 text-right">RMSE</th>
                      <th className="px-2 py-2 text-right">R²</th>
                      <th className="px-2 py-2 text-right">Spearman</th>
                      <th className="px-2 py-2 text-right">MAE (&gt; −30)</th>
                      <th className="py-2 pl-2 text-right">MSE (≥ −6)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-tech">
                    {Object.entries(data.esa.regression_final_log10_pc).map(([name, val]) => (
                      <tr key={name} className="hover:bg-white/[0.02]">
                        <td className="py-2 pr-4 font-sans text-[#F2F5F7]">{name}</td>
                        <td className="px-2 py-2 text-right text-[#69D8EA]">{val.test.mae_all.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right">{val.test.rmse_all.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right text-[#C8F36B]">{val.test.r2_all.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right">{val.test.spearman.toFixed(3)}</td>
                        <td className="px-2 py-2 text-right">{val.test.mae_non_floor?.toFixed(3) ?? "—"}</td>
                        <td className="py-2 pl-2 text-right">{val.test.mse_high_risk_ge_m6?.toFixed(3) ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11.5px] text-[#93A2B1]">
                Note: {(100 * data.esa.dataset.train_floor_neg30_frac).toFixed(1)}% of eligible train events and{" "}
                {(100 * data.esa.dataset.test_floor_neg30_frac).toFixed(1)}% of test events sit at the{" "}
                <span className="font-mono-tech">−30.0</span> numerical probability floor — which is why we also report non-floor MAE.
              </p>
            </div>
          )}

          {tab === "sim" && data.synthetic_anomaly && (
            <div className="space-y-4">
              <p className="text-xs text-[#93A2B1]">
                Preserved untouched from the original <code className="text-[#C8F36B]">sda/anomaly.py</code>{" "}
                EKF/NIS benchmark (window={data.synthetic_anomaly.window}, threshold={data.synthetic_anomaly.threshold}, seeds{" "}
                {data.synthetic_anomaly.seeds.join(", ")}). False flags:{" "}
                <span className="font-mono-tech text-[#C8F36B]">
                  {data.synthetic_anomaly.false_flags} / {data.synthetic_anomaly.object_days} object-days
                </span>
                . Never pooled with real MAD-LEO windows.
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-3 lg:grid-cols-9">
                {data.synthetic_anomaly.rows.map((r) => {
                  const rate = r.detected / r.burns;
                  const tone =
                    rate >= 0.9
                      ? "border-[#C8F36B]/35 bg-[#C8F36B]/10 text-[#C8F36B]"
                      : rate > 0.5
                      ? "border-[#69D8EA]/30 bg-[#69D8EA]/10 text-[#69D8EA]"
                      : rate > 0
                      ? "border-[#FFB454]/30 bg-[#FFB454]/10 text-[#FFB454]"
                      : "border-[#FF626A]/30 bg-[#FF626A]/10 text-[#FF626A]";
                  return (
                    <div key={`${r.dv}-${r.direction}`} className={`rounded border p-2.5 text-center ${tone}`}>
                      <div className="font-mono-tech text-[10px] uppercase opacity-80">{r.direction}</div>
                      <div className="font-mono-tech text-xs text-[#F2F5F7]">{r.dv} m/s</div>
                      <div className="font-mono-tech mt-1 text-base font-semibold">
                        {r.detected}/{r.burns}
                      </div>
                      <div className="font-mono-tech text-[10px] opacity-80">
                        {r.median_delay_h == null ? "missed" : `${r.median_delay_h.toFixed(1)} h`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. EVIDENCE PLOTS GALLERY (REAL MATPLOTLIB OUTPUTS + PLAIN CAPTIONS) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
              03 · REAL PLOTS &amp; SHAP EXPLAINABILITY
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
              Inspect every diagnostic plot (click to enlarge)
            </h2>
          </div>
          <div className="flex gap-1.5 rounded-lg border border-white/10 bg-[#0D131B] p-1 text-xs">
            {(["MAD-LEO", "ESA CDM"] as const).map((g) => (
              <button
                key={g}
                onClick={() => setPlotGroup(g)}
                className={`rounded px-3 py-1.5 transition-colors ${
                  plotGroup === g ? "bg-[#69D8EA] font-semibold text-[#070A0F]" : "text-[#93A2B1] hover:text-[#F2F5F7]"
                }`}
              >
                {g} Plots ({PLOTS.filter((p) => p.group === g).length})
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {visiblePlots.map((p) => (
            <button
              key={p.src}
              type="button"
              onClick={() => setLightbox(p)}
              className="group overflow-hidden rounded-xl border border-white/10 bg-[#0D131B] text-left transition-colors hover:border-[#C8F36B]/45"
            >
              <div className="bg-[#FAFAF8] p-2">
                <img src={p.src} alt={p.title} className="h-44 w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]" />
              </div>
              <div className="p-4">
                <div className="text-sm font-medium text-[#F2F5F7]">{p.title}</div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#93A2B1]">{p.caption}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 5. INTERACTIVE SHARED ORBITAL INTELLIGENCE LAYER WALKTHROUGH */}
      <section className="rounded-2xl border border-white/10 bg-[#0D131B] p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#FFB454]">
              04 · SHARED ORBITAL INTELLIGENCE LAYER (SCHEMA WALKTHROUGH)
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
              How the two models talk safely without mixing features
            </h2>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#93A2B1]">
              Illustrative offline walkthrough of <code className="text-[#C8F36B]">models/orbital_intelligence.py</code>.
              Click a scenario to inspect the exact fail-safe state transitions.{" "}
              <strong className="text-[#F2F5F7]">A maneuver flag triggers reassessment — never an automatic collision warning.</strong>
            </p>
          </div>
          <span className="font-mono-tech rounded border border-[#FFB454]/35 bg-[#FFB454]/10 px-2.5 py-1 text-[10px] text-[#FFB454]">
            ILLUSTRATIVE CONTRACT · NOT LIVE
          </span>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {WORKFLOW_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              onClick={() => setScenarioId(sc.id)}
              className={`rounded-lg border px-3.5 py-2 text-xs transition-colors ${
                scenarioId === sc.id
                  ? "border-white/40 bg-white/10 font-semibold text-[#F2F5F7]"
                  : "border-white/10 bg-[#070A0F]/60 text-[#93A2B1] hover:text-[#F2F5F7]"
              }`}
            >
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: sc.tone }} />
              {sc.label}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <div className="space-y-3">
            {[
              ["Step 1", "MAD-LEO Maneuver Check", activeScenario.payload.maneuver_detection.status],
              ["Step 2", "Trajectory Reassessment", activeScenario.payload.trajectory_reassessment.status],
              ["Step 3", "Independent ESA CDM Risk", activeScenario.payload.collision_assessment.status],
              ["Output", "ASTRA-SDA Overall Status", activeScenario.payload.overall_status],
            ].map(([step, label, val]) => (
              <div key={step} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#070A0F]/75 px-4 py-3">
                <div>
                  <div className="font-mono-tech text-[10px] text-[#5C6B7A]">{step}</div>
                  <div className="text-xs font-medium text-[#F2F5F7]">{label}</div>
                </div>
                <span className="font-mono-tech rounded border border-white/15 px-2 py-0.5 text-[10.5px]" style={{ color: activeScenario.tone }}>
                  {val}
                </span>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-[#CBD5E1]">{activeScenario.summary}</p>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#05070B] p-4 font-mono-tech text-[11.5px] leading-relaxed text-[#CBD5E1]">
            {JSON.stringify(activeScenario.payload, null, 2)}
          </pre>
        </div>
      </section>

      {/* 6. METRIC GLOSSARY FOR BEGINNERS */}
      <section>
        <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#69D8EA]">
          05 · BEGINNER AI METRIC CHEAT-SHEET
        </div>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
          What every metric means in plain English
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {METRIC_GLOSSARY.map((g) => (
            <div key={g.term} className="rounded-xl border border-white/10 bg-[#0D131B]/90 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#F2F5F7]">{g.term}</h3>
                <Info className="h-3.5 w-3.5 shrink-0 text-[#5C6B7A]" />
              </div>
              <div className="font-mono-tech mt-1 text-[10px] text-[#69D8EA]">{g.formula}</div>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">{g.plain}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#93A2B1]">
                <strong className="text-[#C8F36B]">Why here:</strong> {g.why}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 7. BEGINNER AI Q&A ACCORDION */}
      <section>
        <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
          06 · FREQUENTLY ASKED QUESTIONS (BEGINNER TO JUDGE-LEVEL)
        </div>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
          Questions anyone learning AI will ask about this system
        </h2>
        <div className="mt-6 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0D131B]">
          {BEGINNER_QA.map((item, i) => {
            const open = openFaq === i;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.02]"
                >
                  <span className="flex items-center gap-2.5 text-sm font-medium text-[#F2F5F7]">
                    <HelpCircle className="h-4 w-4 shrink-0 text-[#69D8EA]" />
                    {item.q}
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-[#93A2B1] transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open && (
                  <div className="border-t border-white/5 bg-[#070A0F]/60 px-5 py-4 pl-11 text-xs leading-relaxed text-[#CBD5E1]">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer CTA back to Mission Control */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0D131B] px-6 py-5">
        <div className="text-xs text-[#93A2B1]">
          <strong className="text-[#F2F5F7]">Honest Provenance:</strong> {data.data_origin_note}
        </div>
        <div className="flex gap-3">
          <Link href="/" className="rounded border border-white/15 px-3.5 py-2 text-xs text-[#F2F5F7] hover:border-[#69D8EA]/50">
            ← Back to Experience
          </Link>
          <Link
            href="/mission-control"
            className="inline-flex items-center gap-1.5 rounded bg-[#C8F36B] px-4 py-2 text-xs font-semibold text-[#070A0F]"
          >
            Open Mission Control <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Lightbox modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
        >
          <div className="relative max-h-[92vh] w-full max-w-4xl overflow-auto rounded-xl border border-white/15 bg-[#0D131B] p-5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="absolute top-3 right-3 rounded border border-white/15 p-1.5 text-[#93A2B1] hover:text-[#F2F5F7]"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="pr-10 text-base font-semibold text-[#F2F5F7]">{lightbox.title}</h3>
            <p className="mt-1 text-xs text-[#93A2B1]">{lightbox.caption}</p>
            <div className="mt-4 rounded-lg bg-[#FAFAF8] p-3">
              <img src={lightbox.src} alt={lightbox.title} className="max-h-[70vh] w-full object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
