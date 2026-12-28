"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnomalyTableData, BenchmarkData, EsaSummaryData } from "@/types/sda";

type BenchCmKey = "sim" | "esa_xgb" | "esa_rule" | "madleo";

interface MadLeoCm {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  n: number;
  physFp: number;
  physF1: number;
}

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
  return { bg: `rgb(${r}, ${g}, ${b})`, fg: x > 0.48 ? "#FFFFFF" : "#111827" };
}

function calcScores(tp: number, fp: number, tn: number, fn: number) {
  const total = Math.max(tp + fp + tn + fn, 1);
  const prec = tp / Math.max(tp + fp, 1);
  const rec = tp / Math.max(tp + fn, 1);
  const f1 = (2 * tp) / Math.max(2 * tp + fp + fn, 1);
  const f2 = (5 * tp) / Math.max(5 * tp + 4 * fn + fp, 1);
  const acc = (tp + tn) / total;
  return { prec, rec, f1, f2, acc };
}

interface Props {
  benchmark: BenchmarkData;
  esa: EsaSummaryData | null;
  anomaly: AnomalyTableData | null;
  compact?: boolean;
}

export function BenchmarkCharts({ benchmark, esa, anomaly, compact = false }: Props) {
  const [cmKey, setCmKey] = useState<BenchCmKey>("sim");
  const [madCm, setMadCm] = useState<MadLeoCm>({
    tp: 220,
    fp: 11,
    tn: 216,
    fn: 7,
    n: 454,
    physFp: 135,
    physF1: 0.765,
  });

  useEffect(() => {
    if (!compact) return;
    fetch("/data/ai_validation/summary.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        const xgb = s?.madleo?.primary_orbital_physics_only?.xgb_test;
        const phys = s?.madleo?.primary_orbital_physics_only?.physics_baseline_tuned_test;
        if (xgb && typeof xgb.tp === "number") {
          setMadCm({
            tp: xgb.tp,
            fp: xgb.fp,
            tn: xgb.tn,
            fn: xgb.fn,
            n: xgb.n,
            physFp: phys?.fp ?? 135,
            physF1: phys?.f1 ?? 0.765,
          });
        }
      })
      .catch(() => {});
  }, [compact]);

  const agg = benchmark.aggregate;
  const full = agg.full ?? agg.fusion_pc_lidar;

  const simTotal = esa?.transitions_syn
    ? esa.transitions_syn.stayed_high +
      esa.transitions_syn.cleared_high_to_low +
      esa.transitions_syn.escalated_low_to_high +
      esa.transitions_syn.stayed_low
    : 3419;

  const cmOptions: Record<
    BenchCmKey,
    {
      tab: string;
      title: string;
      subtitle: string;
      tp: number;
      fp: number;
      tn: number;
      fn: number;
      trueLow: string;
      trueHigh: string;
      predLow: string;
      predHigh: string;
      note: string;
    }
  > = {
    sim: {
      tab: "Sim",
      title: "Full System (4-Day Sim)",
      subtitle: `n=${simTotal.toLocaleString()} screened passes · miss < 200 m = dangerous`,
      tp: full.dangerous_caught,
      fn: full.dangerous - full.dangerous_caught,
      fp: full.false_alerts,
      tn: Math.max(0, simTotal - full.dangerous - full.false_alerts),
      trueLow: "True: Safe",
      trueHigh: "True: Dang.",
      predLow: "Pred: Safe",
      predHigh: "Pred: Alert",
      note: `All ${full.collisions_caught}/${full.collisions} collisions (<20 m) caught. Baseline F1: ${calcScores(
        agg.baseline.dangerous_caught,
        agg.baseline.false_alerts,
        Math.max(0, simTotal - agg.baseline.dangerous - agg.baseline.false_alerts),
        agg.baseline.dangerous - agg.baseline.dangerous_caught
      ).f1.toFixed(3)}.`,
    },
    esa_xgb: {
      tab: "ESA XGB",
      title: "XGBoost (top-178 alerts)",
      subtitle: `Held-out ESA n=${(esa?.test_events ?? 2167).toLocaleString()} · final log10(Pc) ≥ −6`,
      tp: esa?.model_top_178.caught ?? 113,
      fn: esa?.model_top_178.missed ?? 37,
      fp: esa?.model_top_178.false_alerts ?? 65,
      tn: esa?.model_top_178.true_negatives ?? 1952,
      trueLow: "True: Low",
      trueHigh: "True: High",
      predLow: "Pred: Low",
      predHigh: "Pred: High",
      note: "Separate real ESA domain — never pooled with simulation.",
    },
    esa_rule: {
      tab: "ESA Rule",
      title: "Rule: Latest Pc ≥ 1e-6",
      subtitle: `Held-out ESA n=${(esa?.test_events ?? 2167).toLocaleString()} · final log10(Pc) ≥ −6`,
      tp: esa?.rule_1e6.caught ?? 115,
      fn: esa?.rule_1e6.missed ?? 35,
      fp: esa?.rule_1e6.false_alerts ?? 63,
      tn: esa?.rule_1e6.true_negatives ?? 1954,
      trueLow: "True: Low",
      trueHigh: "True: High",
      predLow: "Pred: Low",
      predHigh: "Pred: High",
      note: "Simple threshold rule on latest CDM ≥ 2 days before TCA.",
    },
    madleo: {
      tab: "MAD-LEO",
      title: "XGBoost (32 physics features)",
      subtitle: `Real MAD-LEO chron. test n=${madCm.n} · 227 real burns (zero metadata)`,
      tp: madCm.tp,
      fn: madCm.fn,
      fp: madCm.fp,
      tn: madCm.tn,
      trueLow: "True: Stable",
      trueHigh: "True: Burn",
      predLow: "Pred: Stable",
      predHigh: "Pred: Burn",
      note: `Separate real maneuver dataset. Tuned physics rule had FP=${madCm.physFp}, F1=${madCm.physF1.toFixed(3)}.`,
    },
  };

  const activeCm = cmOptions[cmKey === "madleo" || cmKey === "sim" || esa ? cmKey : "sim"];
  const cmScores = calcScores(activeCm.tp, activeCm.fp, activeCm.tn, activeCm.fn);
  const cmMax = Math.max(activeCm.tn, activeCm.fp, activeCm.fn, activeCm.tp, 1);
  const cmCells = [
    { key: "TN", val: activeCm.tn },
    { key: "FP", val: activeCm.fp },
    { key: "FN", val: activeCm.fn },
    { key: "TP", val: activeCm.tp },
  ];

  const faData = [
    { name: "TLE + 5 km", falsePerDay: Number(agg.baseline.false_alerts_per_day.toFixed(1)), fill: "#FF626A" },
    { name: "Fusion + Pc", falsePerDay: Number(agg.fusion_pc.false_alerts_per_day.toFixed(1)), fill: "#69D8EA" },
    { name: "+ LiDAR", falsePerDay: Number(agg.fusion_pc_lidar.false_alerts_per_day.toFixed(1)), fill: "#8FE8B0" },
    { name: "Full (+ AI)", falsePerDay: Number(full.false_alerts_per_day.toFixed(1)), fill: "#C8F36B" },
  ];

  const esaData = esa
    ? [
        { name: "Pc >= 1e-6", f2: Number(esa.rule_1e6.f2.toFixed(3)), prec: Math.round(esa.rule_1e6.precision * 100), fill: "#93A2B1" },
        { name: "XGB (0.08)", f2: Number(esa.model_own_thr.f2.toFixed(3)), prec: Math.round(esa.model_own_thr.precision * 100), fill: "#69D8EA" },
        { name: "XGB (top-178)", f2: Number(esa.model_top_178.f2.toFixed(3)), prec: Math.round(esa.model_top_178.precision * 100), fill: "#C8F36B" },
      ]
    : [];

  return (
    <div className={compact ? "space-y-4" : "space-y-6"}>
      <div className={compact ? "grid grid-cols-1 gap-4" : "grid gap-5 lg:grid-cols-2"}>
        {/* Simulated false alerts comparison */}
        <div className={compact ? "rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5" : "rounded-lg border border-white/10 bg-[#0D131B]/90 p-5"}>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h3 className={compact ? "text-xs font-medium text-[#F2F5F7]" : "text-sm font-medium text-[#F2F5F7]"}>
              {compact ? "False Alerts / Day" : "False Alerts per Day (Lower is Better)"}
            </h3>
            <span className="font-mono-tech whitespace-nowrap rounded border border-[#C8F36B]/30 bg-[#C8F36B]/10 px-2 py-0.5 text-[10px] text-[#C8F36B]">
              SIM · SEEDS {benchmark.test_seeds.join(",")}
            </span>
          </div>
          <p className="mb-3 text-[11px] text-[#93A2B1]">
            4 held-out 24 h scenarios (~{benchmark.n_objects.toLocaleString()} obj/d). False alert = miss ≥ 200 m.
          </p>
          <div className={compact ? "h-[190px] w-full" : "h-[240px] w-full"}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={faData} margin={{ top: 24, right: 12, left: 12, bottom: 4 }}>
                <XAxis dataKey="name" interval={0} tick={{ fill: "#93A2B1", fontSize: compact ? 9.5 : 11 }} axisLine={false} tickLine={false} />
                <YAxis hide domain={[0, "dataMax + 35"]} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  contentStyle={{
                    background: "#0D131B",
                    border: "1px solid rgba(210,224,240,0.18)",
                    borderRadius: 6,
                    fontSize: 12,
                    color: "#F2F5F7",
                  }}
                />
                <Bar dataKey="falsePerDay" name="False alerts / day" radius={[4, 4, 0, 0]} maxBarSize={58} isAnimationActive={false}>
                  {faData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                  <LabelList dataKey="falsePerDay" position="top" fill="#F2F5F7" fontSize={compact ? 10 : 12} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Separate real ESA evaluation */}
        {esa && (
          <div className={compact ? "rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5" : "rounded-lg border border-white/10 bg-[#0D131B]/90 p-5"}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 className={compact ? "text-xs font-medium text-[#F2F5F7]" : "text-sm font-medium text-[#F2F5F7]"}>
                {compact ? "Real ESA Check · F2" : "Real-World ESA Check · F2 Score"}
              </h3>
              <span className="font-mono-tech whitespace-nowrap rounded border border-[#69D8EA]/30 bg-[#69D8EA]/10 px-2 py-0.5 text-[10px] text-[#69D8EA]">
                SEPARATE DOMAIN
              </span>
            </div>
            <p className="mb-3 text-[11px] text-[#93A2B1]">
              Held-out {esa.test_events.toLocaleString()} real events (2015–2019, {esa.test_high} high risk). Never pooled with simulation.
            </p>
            <div className={compact ? "h-[190px] w-full" : "h-[240px] w-full"}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={esaData} margin={{ top: 24, right: 12, left: 12, bottom: 4 }}>
                  <XAxis dataKey="name" interval={0} tick={{ fill: "#93A2B1", fontSize: compact ? 9.5 : 11 }} axisLine={false} tickLine={false} />
                  <YAxis hide domain={[0, 1]} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    contentStyle={{
                      background: "#0D131B",
                      border: "1px solid rgba(210,224,240,0.18)",
                      borderRadius: 6,
                      fontSize: 12,
                      color: "#F2F5F7",
                    }}
                  />
                  <Bar dataKey="f2" name="F2 score" radius={[4, 4, 0, 0]} maxBarSize={58} isAnimationActive={false}>
                    {esaData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                    <LabelList
                      dataKey="f2"
                      position="top"
                      fill="#F2F5F7"
                      fontSize={compact ? 10 : 12}
                      formatter={(v: number) => v.toFixed(3)}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="font-mono-tech mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-[#93A2B1]">
              <span>PR-AUC: {esa.pr_auc_model.toFixed(3)} vs {esa.pr_auc_rule.toFixed(3)} rule</span>
              <span>95% CI: [{esa.f2_diff_95ci.lo.toFixed(3)}, +{esa.f2_diff_95ci.hi.toFixed(3)}]</span>
            </div>
          </div>
        )}
      </div>

      {/* Compact Confusion Matrix + F1/F2/Precision/Accuracy (Bench tab) */}
      {compact && (
        <div className="rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-[#F2F5F7]">Confusion Matrix &amp; Scores</h3>
            <div className="flex flex-wrap gap-1 rounded border border-white/10 bg-[#070A0F] p-0.5 text-[10px]">
              {(esa ? (["sim", "esa_xgb", "esa_rule", "madleo"] as BenchCmKey[]) : (["sim", "madleo"] as BenchCmKey[])).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCmKey(k)}
                  className={`rounded px-1.5 py-0.5 transition-colors ${
                    cmKey === k
                      ? "bg-[#69D8EA] font-semibold text-[#070A0F]"
                      : "text-[#93A2B1] hover:text-[#F2F5F7]"
                  }`}
                >
                  {cmOptions[k].tab}
                </button>
              ))}
            </div>
          </div>
          <p className="mb-2.5 text-[10.5px] text-[#93A2B1]">{activeCm.subtitle}</p>

          {/* Crisp matplotlib-style 2x2 Blues square heatmap */}
          <div className="rounded-lg border border-white/15 bg-[#FAFBFD] px-2.5 py-3">
            <div className="mb-2 text-center text-[11px] font-bold text-[#0F172A]">
              {activeCm.title}
            </div>
            <div className="mx-auto grid w-full max-w-[270px] grid-cols-[auto_1fr] items-stretch">
              <div className="flex flex-col justify-around text-right text-[9.5px] font-medium text-[#334155]">
                <div className="flex items-center justify-end gap-1">
                  <span className="whitespace-nowrap">{activeCm.trueLow}</span>
                  <span className="inline-block h-px w-1 bg-[#475569]" />
                </div>
                <div className="flex items-center justify-end gap-1">
                  <span className="whitespace-nowrap">{activeCm.trueHigh}</span>
                  <span className="inline-block h-px w-1 bg-[#475569]" />
                </div>
              </div>
              <div className="grid grid-cols-2 grid-rows-2 gap-0 border border-[#CBD5E1] bg-[#F7FBFF]">
                {cmCells.map((cell) => {
                  const { bg, fg } = bluesColor(cell.val / cmMax);
                  return (
                    <div
                      key={cell.key}
                      style={{ backgroundColor: bg, color: fg }}
                      className="flex h-[68px] flex-col items-center justify-center p-1 text-center select-none"
                    >
                      <span className="text-[10.5px] font-bold leading-tight">{cell.key}</span>
                      <span className="mt-0.5 text-[13px] font-bold leading-tight tabular-nums">
                        {cell.val.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div />
              <div className="grid grid-cols-2 text-center text-[9.5px] font-medium text-[#334155]">
                <div className="flex flex-col items-center">
                  <span className="inline-block h-1 w-px bg-[#475569]" />
                  <span className="mt-0.5 whitespace-nowrap">{activeCm.predLow}</span>
                </div>
                <div className="flex flex-col items-center">
                  <span className="inline-block h-1 w-px bg-[#475569]" />
                  <span className="mt-0.5 whitespace-nowrap">{activeCm.predHigh}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Metrics: F1, F2, Precision, Accuracy (+ Recall) */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono-tech">
            <div className="rounded border border-white/10 bg-[#070A0F]/80 px-2.5 py-2">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#93A2B1]">F1 Score</div>
              <div className="mt-0.5 text-sm font-semibold text-[#C8F36B]">{cmScores.f1.toFixed(3)}</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/80 px-2.5 py-2">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#93A2B1]">F2 Score</div>
              <div className="mt-0.5 text-sm font-semibold text-[#69D8EA]">{cmScores.f2.toFixed(3)}</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/80 px-2.5 py-2">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#93A2B1]">Precision</div>
              <div className="mt-0.5 text-sm font-semibold text-[#F2F5F7]">{(cmScores.prec * 100).toFixed(1)}%</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/80 px-2.5 py-2">
              <div className="text-[9.5px] uppercase tracking-[0.08em] text-[#93A2B1]">Accuracy</div>
              <div className="mt-0.5 text-sm font-semibold text-[#F2F5F7]">{(cmScores.acc * 100).toFixed(1)}%</div>
            </div>
          </div>
          <div className="font-mono-tech mt-1.5 flex items-center justify-between rounded border border-white/10 bg-[#070A0F]/60 px-2.5 py-1.5 text-[10.5px] text-[#93A2B1]">
            <span>Recall (TP / (TP+FN))</span>
            <span className="font-semibold text-[#CBD5E1]">{(cmScores.rec * 100).toFixed(1)}%</span>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[#93A2B1]">{activeCm.note}</p>
        </div>
      )}

      {/* Anomaly matrix */}
      {!compact && anomaly && (
        <div className="rounded-lg border border-white/10 bg-[#0D131B]/90 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#F2F5F7]">Unannounced Manoeuvre Detection (NIS)</h3>
              <p className="text-xs text-[#93A2B1]">
                {anomaly.object_days.toLocaleString()} simulated object-days (seeds {anomaly.seeds.join(", ")}) · Window {anomaly.window}, threshold {anomaly.threshold}. False flags: <span className="font-mono-tech text-[#C8F36B]">{anomaly.false_flags} / {anomaly.object_days}</span>.
              </p>
            </div>
            <span className="font-mono-tech rounded border border-white/15 px-2 py-0.5 text-[10px] text-[#93A2B1]">
              162 SIMULATED BURNS
            </span>
          </div>
          <div className={compact ? "grid grid-cols-3 gap-1.5" : "grid grid-cols-3 gap-2 sm:grid-cols-3 lg:grid-cols-9"}>
            {anomaly.rows.map((r) => {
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
  );
}
