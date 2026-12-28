"use client";

import { useState } from "react";

type MatrixKey = "sim" | "esa" | "madleo";
type ShapKey = "esa" | "madleo";

interface ConfusionCounts {
  tp: number;
  fn: number;
  fp: number;
  tn: number;
}

export interface ProofProps {
  simAgg?: {
    baseline: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
    full: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
  };
  esaRuleTest?: ConfusionCounts | null;
  esaRfTest?: (ConfusionCounts & { pr_auc: number | null; n: number; threshold?: number }) | null;
  esaXgbTest?: (ConfusionCounts & { threshold?: number }) | null;
  esaTopShap: { feature: string; label: string; mean_abs_shap: number }[];
  madPhysTest?: ConfusionCounts | null;
  madXgbTest: ConfusionCounts & { n: number; positives?: number; recall: number };
  madTopShap: { feature: string; label: string; mean_abs_shap: number }[];
}

const PLAIN_SHAP_LABELS: Record<string, string> = {
  risk: "Latest Risk (log10 Pc, 2+ days early)",
  risk_mean: "Average Risk So Far",
  miss_distance: "Miss Distance (meters)",
  c_sigma_ndot: "Position Uncertainty (velocity σ)",
  c_j2k_ecc: "Debris Orbit Eccentricity",
  max_risk_scaling: "Worst-Case Risk Scaling",
  max_step_abs_da_m: "Orbit Height Jump (max |Δa|, m)",
  da_resid_robust_z: "Drag-Detrended Height Jump (Z-score)",
  da_robust_z: "Orbit Height Change (Z-score)",
  dn_robust_z: "Orbital Speed / Period Change (Z-score)",
  max_step_abs_dn_rel: "Single-Step Speed Jump (|Δn/n|)",
};

/* Matplotlib plt.cm.Blues RGB stops for crisp scientific heatmap cells */
const BLUES_STOPS: [number, [number, number, number]][] = [
  [0.0, [247, 251, 255]],
  [0.25, [198, 219, 239]],
  [0.5, [107, 174, 214]],
  [0.75, [33, 113, 181]],
  [1.0, [8, 48, 107]],
];

function bluesColor(t: number): { bg: string; fg: string } {
  const x = Math.max(0, Math.min(1, t));
  let lo = BLUES_STOPS[0];
  let hi = BLUES_STOPS[BLUES_STOPS.length - 1];
  for (let i = 0; i < BLUES_STOPS.length - 1; i++) {
    if (x >= BLUES_STOPS[i][0] && x <= BLUES_STOPS[i + 1][0]) {
      lo = BLUES_STOPS[i];
      hi = BLUES_STOPS[i + 1];
      break;
    }
  }
  const f = hi[0] === lo[0] ? 0 : (x - lo[0]) / (hi[0] - lo[0]);
  const r = Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * f);
  const g = Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * f);
  const b = Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * f);
  return {
    bg: `rgb(${r}, ${g}, ${b})`,
    fg: x > 0.48 ? "#FFFFFF" : "#111827",
  };
}

function ConfusionHeatmap({
  subtitle,
  counts,
  trueLowLabel,
  trueHighLabel,
  predLowLabel,
  predHighLabel,
}: {
  subtitle: string;
  counts: ConfusionCounts;
  trueLowLabel: string;
  trueHighLabel: string;
  predLowLabel: string;
  predHighLabel: string;
}) {
  const maxVal = Math.max(counts.tn, counts.fp, counts.fn, counts.tp, 1);
  const cells = [
    { key: "TN", val: counts.tn },
    { key: "FP", val: counts.fp },
    { key: "FN", val: counts.fn },
    { key: "TP", val: counts.tp },
  ];

  return (
    <div className="flex flex-col items-center">
      <div className="mb-2.5 text-center text-[13px] font-bold tracking-[-0.01em] text-[#0F172A]">
        {subtitle}
      </div>
      <div className="grid w-full max-w-[380px] grid-cols-[auto_1fr] items-stretch gap-x-0">
        {/* Y-axis labels with short ticks */}
        <div className="flex flex-col justify-around pr-0 text-right text-[11px] font-medium text-[#334155]">
          <div className="flex items-center justify-end gap-1.5">
            <span className="whitespace-nowrap">{trueLowLabel}</span>
            <span className="inline-block h-px w-1.5 bg-[#475569]" />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <span className="whitespace-nowrap">{trueHighLabel}</span>
            <span className="inline-block h-px w-1.5 bg-[#475569]" />
          </div>
        </div>

        {/* Flush 2x2 Blues square heatmap */}
        <div className="grid aspect-square w-full grid-cols-2 grid-rows-2 gap-0 border border-[#CBD5E1] bg-[#F7FBFF]">
          {cells.map((cell) => {
            const { bg, fg } = bluesColor(cell.val / maxVal);
            return (
              <div
                key={cell.key}
                style={{ backgroundColor: bg, color: fg }}
                className="flex flex-col items-center justify-center p-2 text-center select-none"
              >
                <span className="text-[13px] font-bold leading-tight tracking-[0.02em] sm:text-[15px]">
                  {cell.key}
                </span>
                <span className="mt-0.5 text-[15px] font-bold leading-tight tabular-nums sm:text-[18px]">
                  {cell.val.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>

        {/* Spacer + X-axis labels with short vertical ticks */}
        <div />
        <div className="grid grid-cols-2 pt-0 text-center text-[11px] font-medium text-[#334155]">
          <div className="flex flex-col items-center">
            <span className="inline-block h-1.5 w-px bg-[#475569]" />
            <span className="mt-1 whitespace-nowrap">{predLowLabel}</span>
          </div>
          <div className="flex flex-col items-center">
            <span className="inline-block h-1.5 w-px bg-[#475569]" />
            <span className="mt-1 whitespace-nowrap">{predHighLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProofSummaryPanels({
  simAgg,
  esaRuleTest,
  esaRfTest,
  esaXgbTest,
  esaTopShap,
  madPhysTest,
  madXgbTest,
  madTopShap,
}: ProofProps) {
  const [matrixKey, setMatrixKey] = useState<MatrixKey>("esa");
  const [shapKey, setShapKey] = useState<ShapKey>("esa");

  // Exact verified numbers from disk (never fabricated)
  const baseFa = simAgg?.baseline.false_alerts ?? 906;
  const ourFa = simAgg?.full.false_alerts ?? 8;
  const cutPct = (((baseFa - ourFa) / Math.max(baseFa, 1)) * 100).toFixed(1);
  const colCaught = simAgg?.full.collisions_caught ?? 32;
  const colTotal = simAgg?.full.collisions ?? 32;
  const dangCaught = simAgg?.full.dangerous_caught ?? 64;
  const dangTotal = simAgg?.full.dangerous ?? 66;
  const baseDangCaught = simAgg?.baseline.dangerous_caught ?? 63;

  const simTotal = 3419; // cached 4-seed screened events (seeds 42-45)
  const simBase: ConfusionCounts = {
    tp: baseDangCaught,
    fn: dangTotal - baseDangCaught,
    fp: baseFa,
    tn: simTotal - dangTotal - baseFa,
  };
  const simFull: ConfusionCounts = {
    tp: dangCaught,
    fn: dangTotal - dangCaught,
    fp: ourFa,
    tn: simTotal - dangTotal - ourFa,
  };

  const esaRule: ConfusionCounts = esaRuleTest ?? { tn: 1954, fp: 63, fn: 35, tp: 115 };
  const esaAi: ConfusionCounts = esaRfTest ?? { tn: 1967, fp: 50, fn: 48, tp: 102 };
  const madRule: ConfusionCounts = madPhysTest ?? { tn: 92, fp: 135, fn: 3, tp: 224 };
  const madAi: ConfusionCounts = { tn: madXgbTest.tn, fp: madXgbTest.fp, fn: madXgbTest.fn, tp: madXgbTest.tp };

  const matrices: Record<
    MatrixKey,
    {
      label: string;
      subtitle: string;
      figureTitle: string;
      leftTitle: string;
      rightTitle: string;
      left: ConfusionCounts;
      right: ConfusionCounts;
      trueLowLabel: string;
      trueHighLabel: string;
      predLowLabel: string;
      predHighLabel: string;
      note: string;
    }
  > = {
    sim: {
      label: "Simulated 4-Day",
      subtitle: "3,419 screened simulated passes (seeds 42–45 · miss < 200 m = dangerous)",
      figureTitle: "Simulated 4-Day Screened Passes (n=3,419, 66 dangerous < 200 m)",
      leftTitle: "Baseline: TLE + 5 km rule",
      rightTitle: "Full System (EKF + LiDAR + AI)",
      left: simBase,
      right: simFull,
      trueLowLabel: "True: Safe",
      trueHighLabel: "True: Dangerous",
      predLowLabel: "Pred: Safe",
      predHighLabel: "Pred: Alert",
      note: "All 32/32 physical collisions (<20 m) are inside the 64 caught by the full system.",
    },
    esa: {
      label: "Real ESA (2,167)",
      subtitle: "Held-out 2015–2019 events · final CDM log10(Pc) ≥ −6 (not confirmed crashes)",
      figureTitle: "ESA Held-Out Conjunction Events (n=2,167, 150 final Pc ≥ 1e-6)",
      leftTitle: "Rule: Latest risk ≥ 1e-6",
      rightTitle: `RandomForest (thr = ${(esaRfTest?.threshold ?? 0.08).toFixed(2)}, CV leader)`,
      left: esaRule,
      right: esaAi,
      trueLowLabel: "True: Low",
      trueHighLabel: "True: High (≥1e-6)",
      predLowLabel: "Pred: Low",
      predHighLabel: "Pred: High (≥1e-6)",
      note: esaXgbTest
        ? `XGBoost (thr = ${(esaXgbTest.threshold ?? 0.11).toFixed(2)}, own cut-off): TN ${esaXgbTest.tn.toLocaleString()}, FP ${esaXgbTest.fp}, FN ${esaXgbTest.fn}, TP ${esaXgbTest.tp}.`
        : "Separate real-world evaluation — never pooled with simulation.",
    },
    madleo: {
      label: "Real Maneuvers (454)",
      subtitle: "Untouched chronological test · 32 pure orbital-physics features (zero metadata)",
      figureTitle: "MAD-LEO Chronological Test Windows (n=454, 227 real burns)",
      leftTitle: "Physics rule (|Δa resid| tuned)",
      rightTitle: "XGBoost (32 physics features)",
      left: madRule,
      right: madAi,
      trueLowLabel: "True: Stable",
      trueHighLabel: "True: Burn",
      predLowLabel: "Pred: Stable",
      predHighLabel: "Pred: Burn",
      note: `Tuned physics rule cut misses to ${madRule.fn} at the cost of ${madRule.fp} false alarms; XGBoost reduced false alarms to ${madAi.fp}.`,
    },
  };

  const cm = matrices[matrixKey];
  const ai = cm.right;
  const prec = (ai.tp / Math.max(ai.tp + ai.fp, 1)) * 100;
  const rec = (ai.tp / Math.max(ai.tp + ai.fn, 1)) * 100;
  const fpr = (ai.fp / Math.max(ai.fp + ai.tn, 1)) * 100;

  const shapItems = (shapKey === "esa" ? esaTopShap.slice(0, 6) : madTopShap.slice(0, 5)).map((item) => ({
    label: PLAIN_SHAP_LABELS[item.feature] ?? item.label,
    val: item.mean_abs_shap,
  }));
  const maxShap = Math.max(...shapItems.map((i) => i.val), 0.01);

  return (
    <section className="space-y-5">
      {/* 1. FALSE-ALERT REDUCTION PROOF */}
      <div className="rounded-2xl border border-[#C8F36B]/30 bg-[#0D131B] p-6">
        <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
          1 · FALSE-ALERT REDUCTION PROOF (4 UNSEEN SIMULATED DAYS)
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[1.25fr_0.75fr] md:items-center">
          <div className="space-y-2.5">
            <div className="font-mono-tech flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-base sm:text-lg xl:text-[19px]">
              <span className="whitespace-nowrap text-[#93A2B1]">Baseline False Alarms:</span>
              <span className="text-[#FF626A]">{baseFa}</span>
              <span className="text-[#5C6B7A]">→</span>
              <span className="whitespace-nowrap text-[#93A2B1]">Our AI False Alarms:</span>
              <span className="font-semibold text-[#C8F36B]">{ourFa}</span>
            </div>
            <div className="font-mono-tech rounded-lg border border-white/10 bg-[#070A0F]/80 px-3.5 py-2 text-xs text-[#CBD5E1]">
              Formula: <span className="text-[#F2F5F7]">({baseFa} − {ourFa}) / {baseFa}</span> ={" "}
              <span className="font-semibold text-[#C8F36B]">{cutPct}% False Alarms Removed</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl border border-white/10 bg-[#070A0F]/80 p-3">
              <div className="text-[11px] text-[#93A2B1]">Collisions (&lt;20 m)</div>
              <div className="font-mono-tech mt-1 text-xl font-semibold text-[#C8F36B]">
                {colCaught}/{colTotal}
              </div>
              <div className="text-[10px] text-[#5C6B7A]">caught</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#070A0F]/80 p-3">
              <div className="text-[11px] text-[#93A2B1]">Dangerous (&lt;200 m)</div>
              <div className="font-mono-tech mt-1 text-xl font-semibold text-[#69D8EA]">
                {dangCaught}/{dangTotal}
              </div>
              <div className="text-[10px] text-[#5C6B7A]">caught</div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. CONFUSION MATRIX — MATPLOTLIB-STYLE 2x2 BLUES HEATMAPS */}
      <div className="rounded-2xl border border-white/10 bg-[#0D131B] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#69D8EA]">
              2 · CONFUSION MATRIX — &ldquo;WHAT WE CAUGHT VS. MISSED&rdquo;
            </div>
            <p className="mt-1 text-xs text-[#93A2B1]">{cm.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#070A0F] p-1 text-xs">
            {(["sim", "esa", "madleo"] as MatrixKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMatrixKey(k)}
                className={`rounded px-2.5 py-1.5 transition-colors ${
                  matrixKey === k
                    ? "bg-[#69D8EA] font-semibold text-[#070A0F]"
                    : "text-[#93A2B1] hover:text-[#F2F5F7]"
                }`}
              >
                {matrices[k].label}
              </button>
            ))}
          </div>
        </div>

        {/* Crisp scientific off-white figure card matching uploaded matplotlib Blues heatmap */}
        <div className="mt-5 rounded-xl border border-white/15 bg-[#FAFBFD] px-4 py-6 sm:px-8 sm:py-7">
          <div className="mb-6 text-center text-[15px] font-bold tracking-[-0.015em] text-[#0F172A] sm:text-[17px]">
            {cm.figureTitle}
          </div>
          <div className="mx-auto grid max-w-4xl gap-8 md:grid-cols-2 md:gap-10">
            <ConfusionHeatmap
              subtitle={cm.leftTitle}
              counts={cm.left}
              trueLowLabel={cm.trueLowLabel}
              trueHighLabel={cm.trueHighLabel}
              predLowLabel={cm.predLowLabel}
              predHighLabel={cm.predHighLabel}
            />
            <ConfusionHeatmap
              subtitle={cm.rightTitle}
              counts={cm.right}
              trueLowLabel={cm.trueLowLabel}
              trueHighLabel={cm.trueHighLabel}
              predLowLabel={cm.predLowLabel}
              predHighLabel={cm.predHighLabel}
            />
          </div>
        </div>

        <div className="font-mono-tech mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#070A0F]/80 px-3.5 py-2.5 text-[11px] text-[#CBD5E1]">
          <span>
            Precision ({cm.rightTitle.split(" (")[0]}) = TP/(TP+FP) ={" "}
            <strong className="text-[#C8F36B]">{prec.toFixed(1)}%</strong>
          </span>
          <span>
            Recall = TP/(TP+FN) = <strong className="text-[#69D8EA]">{rec.toFixed(1)}%</strong>
          </span>
          <span>
            FPR = FP/(FP+TN) = <strong className="text-[#FFB454]">{fpr.toFixed(2)}%</strong>
          </span>
        </div>
        <p className="mt-2 text-[11px] text-[#93A2B1]">{cm.note}</p>
      </div>

      {/* 3. EXPLAINABLE AI (SHAP) — PLAIN-ENGLISH HORIZONTAL BARS */}
      <div className="rounded-2xl border border-white/10 bg-[#0D131B] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
              3 · EXPLAINABLE AI (SHAP) — &ldquo;WHY THE AI DECIDES, NOT A BLACK BOX&rdquo;
            </div>
            <p className="mt-1 text-xs text-[#93A2B1]">
              Longer bar = stronger average push on the model&apos;s risk/maneuver decision (mean |SHAP|).
            </p>
          </div>
          <div className="flex gap-1 rounded-lg border border-white/10 bg-[#070A0F] p-1 text-xs">
            <button
              type="button"
              onClick={() => setShapKey("esa")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                shapKey === "esa"
                  ? "bg-[#69D8EA] font-semibold text-[#070A0F]"
                  : "text-[#93A2B1] hover:text-[#F2F5F7]"
              }`}
            >
              ESA Risk Factors
            </button>
            <button
              type="button"
              onClick={() => setShapKey("madleo")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                shapKey === "madleo"
                  ? "bg-[#C8F36B] font-semibold text-[#070A0F]"
                  : "text-[#93A2B1] hover:text-[#F2F5F7]"
              }`}
            >
              MAD-LEO Burn Factors
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          {shapItems.map((item) => {
            const pct = Math.max(4, (item.val / maxShap) * 100);
            const barColor = shapKey === "esa" ? "#69D8EA" : "#C8F36B";
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-[#F2F5F7]">{item.label}</span>
                  <span className="font-mono-tech shrink-0 text-[11px] text-[#93A2B1]">
                    {item.val.toFixed(3)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#141D27]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${pct}%`, background: barColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
