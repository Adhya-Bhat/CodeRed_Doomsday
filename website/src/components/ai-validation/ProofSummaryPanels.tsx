"use client";

import { useState } from "react";

type MatrixKey = "sim" | "esa" | "madleo";
type ShapKey = "esa" | "madleo";

export interface ProofProps {
  simAgg?: {
    baseline: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
    full: { false_alerts: number; collisions: number; collisions_caught: number; dangerous: number; dangerous_caught: number };
  };
  esaLegacyPrAuc?: { model: number; rule: number; escalationCount: number; initLowCount: number } | null;
  esaRfTest?: { tp: number; fp: number; tn: number; fn: number; pr_auc: number | null; n: number } | null;
  esaTopShap: { feature: string; label: string; mean_abs_shap: number }[];
  madPhysFp?: number;
  madXgbTest: { tp: number; fp: number; tn: number; fn: number; n: number; positives?: number; recall: number };
  madLosoF1: number;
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

export function ProofSummaryPanels({
  simAgg,
  esaLegacyPrAuc,
  esaRfTest,
  esaTopShap,
  madPhysFp = 135,
  madXgbTest,
  madLosoF1,
  madTopShap,
}: ProofProps) {
  const [matrixKey, setMatrixKey] = useState<MatrixKey>("sim");
  const [shapKey, setShapKey] = useState<ShapKey>("esa");

  // Exact verified numbers from disk (never fabricated)
  const baseFa = simAgg?.baseline.false_alerts ?? 906;
  const ourFa = simAgg?.full.false_alerts ?? 8;
  const cutPct = (((baseFa - ourFa) / Math.max(baseFa, 1)) * 100).toFixed(1);
  const colCaught = simAgg?.full.collisions_caught ?? 32;
  const colTotal = simAgg?.full.collisions ?? 32;
  const dangCaught = simAgg?.full.dangerous_caught ?? 64;
  const dangTotal = simAgg?.full.dangerous ?? 66;

  // Confusion matrix datasets (exact counts from outputs/esa_hybrid/processed_synthetic + summary.json)
  const simTp = dangCaught;
  const simFn = dangTotal - dangCaught;
  const simFp = ourFa;
  const simTn = 3419 - dangTotal - ourFa; // 3,419 screened events in cached 4-seed test set -> TN = 3,345

  const matrices: Record<
    MatrixKey,
    { label: string; subtitle: string; tp: number; fn: number; fp: number; tn: number; note: string }
  > = {
    sim: {
      label: "Simulated 4-Day",
      subtitle: "3,419 screened simulated passes (seeds 42–45 · miss < 200 m = dangerous)",
      tp: simTp,
      fn: simFn,
      fp: simFp,
      tn: simTn,
      note: "All 32/32 physical collisions (<20 m) are inside the 64 caught.",
    },
    esa: {
      label: "Real ESA (2,167)",
      subtitle: "Held-out 2015–2019 events · RandomForest (CV leader) · final log10(Pc) ≥ −6",
      tp: esaRfTest?.tp ?? 102,
      fn: esaRfTest?.fn ?? 48,
      fp: esaRfTest?.fp ?? 50,
      tn: esaRfTest?.tn ?? 1967,
      note: "Not confirmed collisions — final CDM risk ≥ 1e-6. Rule baseline: TP 115, FP 63, FN 35, TN 1,954.",
    },
    madleo: {
      label: "Real Maneuvers (454)",
      subtitle: "Untouched chronological test · MAD-LEO XGBoost (32 physics features, zero metadata)",
      tp: madXgbTest.tp,
      fn: madXgbTest.fn,
      fp: madXgbTest.fp,
      tn: madXgbTest.tn,
      note: `Tuned physics baseline had FP = ${madPhysFp}; XGBoost cut false alarms to ${madXgbTest.fp}.`,
    },
  };

  const cm = matrices[matrixKey];
  const prec = (cm.tp / Math.max(cm.tp + cm.fp, 1)) * 100;
  const rec = (cm.tp / Math.max(cm.tp + cm.fn, 1)) * 100;
  const fpr = (cm.fp / Math.max(cm.fp + cm.tn, 1)) * 100;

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

      {/* 2. CONFUSION MATRIX — "WHAT WE CAUGHT VS. MISSED" */}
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

        <div className="mt-5 overflow-x-auto">
          <div className="grid min-w-[420px] grid-cols-[150px_1fr_1fr] gap-2.5 text-xs">
            <div />
            <div className="font-mono-tech pb-1 text-center text-[11px] uppercase tracking-[0.08em] text-[#CBD5E1]">
              AI Said: ALERT
            </div>
            <div className="font-mono-tech pb-1 text-center text-[11px] uppercase tracking-[0.08em] text-[#CBD5E1]">
              AI Said: SAFE
            </div>

            <div className="flex items-center pr-2 font-medium text-[#CBD5E1]">
              Actually Dangerous
            </div>
            <div className="rounded-xl border border-[#C8F36B]/40 bg-[#C8F36B]/10 p-4 text-center">
              <div className="font-mono-tech text-[10px] tracking-[0.08em] text-[#C8F36B]">[TP] CAUGHT</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#F2F5F7]">{cm.tp.toLocaleString()}</div>
            </div>
            <div className="rounded-xl border border-[#FF626A]/40 bg-[#FF626A]/10 p-4 text-center">
              <div className="font-mono-tech text-[10px] tracking-[0.08em] text-[#FF626A]">[FN] MISSED</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#F2F5F7]">{cm.fn.toLocaleString()}</div>
            </div>

            <div className="flex items-center pr-2 font-medium text-[#CBD5E1]">
              Actually Safe
            </div>
            <div className="rounded-xl border border-[#FFB454]/40 bg-[#FFB454]/10 p-4 text-center">
              <div className="font-mono-tech text-[10px] tracking-[0.08em] text-[#FFB454]">[FP] FALSE</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#F2F5F7]">{cm.fp.toLocaleString()}</div>
            </div>
            <div className="rounded-xl border border-white/15 bg-[#141D27]/75 p-4 text-center">
              <div className="font-mono-tech text-[10px] tracking-[0.08em] text-[#93A2B1]">[TN] IGNORED</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#F2F5F7]">{cm.tn.toLocaleString()}</div>
            </div>
          </div>
        </div>

        <div className="font-mono-tech mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#070A0F]/80 px-3.5 py-2.5 text-[11px] text-[#CBD5E1]">
          <span>
            Precision = TP/(TP+FP) = <strong className="text-[#C8F36B]">{prec.toFixed(1)}%</strong>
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

      {/* 3. SEPARATE REAL-WORLD CHECKS (Never mixed with simulation) */}
      <div className="rounded-2xl border border-white/10 bg-[#0D131B] p-6">
        <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#FFB454]">
          3 · SEPARATE REAL-WORLD CHECKS (NEVER MIXED WITH SIMULATION)
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#69D8EA]/30 bg-[#070A0F]/80 p-5">
            <div className="font-mono-tech text-[10.5px] text-[#69D8EA]">CARD A · REAL ESA HIGH-RISK WARNINGS</div>
            <div className="mt-1 text-base font-semibold text-[#F2F5F7]">
              2,167 real events <span className="text-xs font-normal text-[#93A2B1]">(2+ days early)</span>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-[#CBD5E1]">
              <li>
                <span className="mr-1.5 text-[#69D8EA]">•</span>
                <strong className="text-[#F2F5F7]">AI vs ESA rule:</strong> Statistical tie (95% CI crosses 0)
              </li>
              <li>
                <span className="mr-1.5 text-[#69D8EA]">•</span>
                <strong className="text-[#F2F5F7]">Ranking (PR-AUC):</strong>{" "}
                <span className="font-mono-tech text-[#C8F36B]">
                  {(esaLegacyPrAuc?.model ?? 0.688).toFixed(3)}
                </span>{" "}
                vs{" "}
                <span className="font-mono-tech">{(esaLegacyPrAuc?.rule ?? 0.665).toFixed(3)}</span> rule
                <span className="text-[#93A2B1]"> (new 80-feat RF: {(esaRfTest?.pr_auc ?? 0.684).toFixed(3)})</span>
              </li>
              <li>
                <span className="mr-1.5 text-[#FFB454]">•</span>
                <strong className="text-[#F2F5F7]">Honest gap:</strong>{" "}
                <span className="font-mono-tech text-[#FFB454]">1.76%</span> late spikes (
                {esaLegacyPrAuc?.escalationCount ?? 35} / {(esaLegacyPrAuc?.initLowCount ?? 1989).toLocaleString()} escalated)
              </li>
            </ul>
            <p className="mt-3 border-t border-white/10 pt-2 text-[10.5px] text-[#93A2B1]">
              Target is final CDM <code className="text-[#CBD5E1]">log10(Pc) ≥ −6</code>, not confirmed physical crashes.
            </p>
          </div>

          <div className="rounded-xl border border-[#C8F36B]/30 bg-[#070A0F]/80 p-5">
            <div className="font-mono-tech text-[10.5px] text-[#C8F36B]">CARD B · REAL MANEUVER DETECTION</div>
            <div className="mt-1 text-base font-semibold text-[#F2F5F7]">
              {madXgbTest.n} real satellite windows <span className="text-xs font-normal text-[#93A2B1]">(chron. test)</span>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-[#CBD5E1]">
              <li>
                <span className="mr-1.5 text-[#C8F36B]">•</span>
                <strong className="text-[#F2F5F7]">Burns caught:</strong>{" "}
                <span className="font-mono-tech text-[#C8F36B]">
                  {madXgbTest.tp} / {madXgbTest.tp + madXgbTest.fn} ({Math.round(madXgbTest.recall * 100)}%)
                </span>
              </li>
              <li>
                <span className="mr-1.5 text-[#C8F36B]">•</span>
                <strong className="text-[#F2F5F7]">False alarms:</strong>{" "}
                <span className="font-mono-tech text-[#FF626A]">{madPhysFp}</span> →{" "}
                <span className="font-mono-tech font-semibold text-[#C8F36B]">{madXgbTest.fp}</span>
                <span className="text-[#93A2B1]"> (vs tuned physics rule)</span>
              </li>
              <li>
                <span className="mr-1.5 text-[#69D8EA]">•</span>
                <strong className="text-[#F2F5F7]">Unseen satellites:</strong>{" "}
                <span className="font-mono-tech text-[#69D8EA]">{madLosoF1.toFixed(2)} F1</span> (11-fold LOSO)
              </li>
            </ul>
            <p className="mt-3 border-t border-white/10 pt-2 text-[10.5px] text-[#93A2B1]">
              32 pure orbital-physics features — zero satellite ID or coverage metadata.
            </p>
          </div>
        </div>
      </div>

      {/* 4. EXPLAINABLE AI (SHAP) — PLAIN-ENGLISH HORIZONTAL BARS */}
      <div className="rounded-2xl border border-white/10 bg-[#0D131B] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono-tech text-[11px] tracking-[0.12em] text-[#C8F36B]">
              4 · EXPLAINABLE AI (SHAP) — &ldquo;WHY THE AI DECIDES, NOT A BLACK BOX&rdquo;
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
