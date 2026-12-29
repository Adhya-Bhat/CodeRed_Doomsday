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

type BenchCmKey = "sim" | "esa_own" | "esa_xgb" | "esa_rule" | "madleo";

interface MadLeoCm {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  n: number;
  physFp: number;
  physF1: number;
}

interface Props {
  benchmark: BenchmarkData;
  esa: EsaSummaryData | null;
  anomaly: AnomalyTableData | null;
  compact?: boolean;
}

const TOOLTIP_STYLE = {
  background: "#0F172A",
  border: "1px solid #334155",
  borderRadius: 8,
  fontSize: 12,
  color: "#F8FAFC",
  boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
};
const TOOLTIP_LABEL_STYLE = { color: "#CBD5E1", fontWeight: 600, marginBottom: 2 };
const TOOLTIP_ITEM_STYLE = { color: "#F8FAFC", padding: 0 };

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
  const fpr = fp / Math.max(fp + tn, 1);
  return { prec, rec, f1, f2, acc, fpr };
}

function InfoTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={text}
        title={text}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="font-mono-tech inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 text-[9.5px] font-semibold text-[#CBD5E1] transition-colors hover:border-[#69D8EA]/60 hover:text-[#69D8EA]"
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="motion-tooltip-enter pointer-events-none absolute right-0 bottom-full z-40 mb-1.5 w-60 rounded-md border border-[#334155] bg-[#0F172A] px-2.5 py-1.5 text-[10.5px] leading-snug font-normal text-[#F8FAFC] shadow-xl"
        >
          {text}
        </span>
      )}
    </span>
  );
}

const DIR_PLAIN: Record<string, string> = {
  along: "Forward",
  cross: "Sideways",
  radial: "Up-Down",
};

const BURN_TIER: Record<number, string> = {
  0.1: "Tiny nudge",
  0.5: "Medium burn",
  1: "Strong burn",
};

function fmtFaValue(v: number): string {
  // Show exact 1.25 when a 4-scenario integer count (5/4) produces a quarter-step so JS/Python rounding never conflicts.
  if (Math.abs(v - Math.round(v * 10) / 10) > 0.01) return v.toFixed(2);
  return v.toFixed(1);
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
  const baseFa = agg.baseline.false_alerts;
  const fullFa = full.false_alerts;
  const faRemovedPct = (((baseFa - fullFa) / Math.max(baseFa, 1)) * 100).toFixed(1);

  const simTotal = esa?.transitions_syn
    ? esa.transitions_syn.stayed_high +
      esa.transitions_syn.cleared_high_to_low +
      esa.transitions_syn.escalated_low_to_high +
      esa.transitions_syn.stayed_low
    : 1664;
  const nDays = benchmark.test_seeds.length;

  const baseScores = calcScores(
    agg.baseline.dangerous_caught,
    agg.baseline.false_alerts,
    Math.max(0, simTotal - agg.baseline.dangerous - agg.baseline.false_alerts),
    agg.baseline.dangerous - agg.baseline.dangerous_caught
  );
  const fullScores = calcScores(
    full.dangerous_caught,
    full.false_alerts,
    Math.max(0, simTotal - full.dangerous - full.false_alerts),
    full.dangerous - full.dangerous_caught
  );

  const faData = [
    { name: compact ? "5 km rule" : "Baseline (5 km)", falsePerDay: Number(agg.baseline.false_alerts_per_day.toFixed(2)), fill: "#FF626A" },
    { name: compact ? "Fusion" : "Sensor Fusion", falsePerDay: Number(agg.fusion_pc.false_alerts_per_day.toFixed(2)), fill: "#69D8EA" },
    { name: compact ? "+ LiDAR" : "+ LiDAR Check", falsePerDay: Number(agg.fusion_pc_lidar.false_alerts_per_day.toFixed(2)), fill: "#8FE8B0" },
    { name: compact ? "+ ML" : "Full (+ ML)", falsePerDay: Number(full.false_alerts_per_day.toFixed(2)), fill: "#C8F36B" },
  ];

  const esaData = esa
    ? [
        { name: compact ? "ESA Rule" : "Standard ESA Rule", f2: Number(esa.rule_1e6.f2.toFixed(3)), fill: "#93A2B1" },
        { name: compact ? "ML (8%)" : "Our ML (8% Cutoff)", f2: Number(esa.model_own_thr.f2.toFixed(3)), fill: "#69D8EA" },
        { name: compact ? "ML (178)" : "Our ML (178 Alerts)", f2: Number(esa.model_top_178.f2.toFixed(3)), fill: "#C8F36B" },
      ]
    : [];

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
      title: `Full System (${nDays}-Day Sim)`,
      subtitle: `n=${simTotal.toLocaleString()} screened passes · miss < 200 m = dangerous`,
      tp: full.dangerous_caught,
      fn: full.dangerous - full.dangerous_caught,
      fp: full.false_alerts,
      tn: Math.max(0, simTotal - full.dangerous - full.false_alerts),
      trueLow: "True: Safe",
      trueHigh: "True: Dang.",
      predLow: "Pred: Safe",
      predHigh: "Pred: Alert",
      note: `All ${full.collisions_caught}/${full.collisions} collisions (<20 m) caught. Baseline F1: ${baseScores.f1.toFixed(3)}, F2: ${baseScores.f2.toFixed(3)}.`,
    },
    esa_own: {
      tab: "ESA 8%",
      title: "Our ML (Own 8% Cutoff)",
      subtitle: `Held-out ESA n=${(esa?.test_events ?? 2167).toLocaleString()} · final log10(Pc) ≥ −6`,
      tp: esa?.model_own_thr.caught ?? 98,
      fn: esa?.model_own_thr.missed ?? 52,
      fp: esa?.model_own_thr.false_alerts ?? 37,
      tn: esa?.model_own_thr.true_negatives ?? 1980,
      trueLow: "True: Low",
      trueHigh: "True: High",
      predLow: "Pred: Low",
      predHigh: "Pred: High",
      note: "Fewer false alarms (37 vs 63 rule), higher precision (72.6%), lower recall.",
    },
    esa_xgb: {
      tab: "ESA 178",
      title: "Our ML (Same 178 Alerts)",
      subtitle: `Held-out ESA n=${(esa?.test_events ?? 2167).toLocaleString()} · final log10(Pc) ≥ −6`,
      tp: esa?.model_top_178.caught ?? 113,
      fn: esa?.model_top_178.missed ?? 37,
      fp: esa?.model_top_178.false_alerts ?? 65,
      tn: esa?.model_top_178.true_negatives ?? 1952,
      trueLow: "True: Low",
      trueHigh: "True: High",
      predLow: "Pred: Low",
      predHigh: "Pred: High",
      note: "Equal-alert comparison against ESA rule (never pooled with sim).",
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

  // Group 162 simulated burns by size (0.1, 0.5, 1.0) with Forward / Sideways / Up-Down + row totals
  const burnGroups = anomaly
    ? [0.1, 0.5, 1].map((dvVal) => {
        const rowsForDv = (["along", "cross", "radial"] as const).map((dir) =>
          anomaly.rows.find((r) => Math.abs(r.dv - dvVal) < 1e-6 && r.direction === dir)
        );
        const caughtSum = rowsForDv.reduce((s, r) => s + (r?.detected ?? 0), 0);
        const totalSum = rowsForDv.reduce((s, r) => s + (r?.burns ?? 0), 0);
        return { dv: dvVal, label: BURN_TIER[dvVal] ?? `${dvVal} m/s`, cells: rowsForDv, caughtSum, totalSum };
      })
    : [];
  const opCaught = burnGroups.filter((g) => g.dv >= 0.5).reduce((s, g) => s + g.caughtSum, 0);
  const opTotal = burnGroups.filter((g) => g.dv >= 0.5).reduce((s, g) => s + g.totalSum, 0);

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      <div className={compact ? "grid grid-cols-1 gap-4" : "grid gap-5 lg:grid-cols-2"}>
        {/* CARD 1: FALSE ALARMS PER DAY */}
        <div className={compact ? "spot-tile rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5" : "spot-tile rounded-xl border border-white/10 bg-[#0D131B]/90 p-5"}>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className={compact ? "text-xs font-medium text-[#F2F5F7]" : "text-sm font-semibold text-[#F2F5F7]"}>
              False Alarms per Day
            </h3>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tech whitespace-nowrap rounded border border-[#C8F36B]/30 bg-[#C8F36B]/10 px-2 py-0.5 text-[9.5px] text-[#C8F36B]">
                {compact ? `SIM · ${nDays} DAYS` : `SIMULATED · ${nDays} UNSEEN DAYS`}
              </span>
              <InfoTip
                text={`Seeds ${benchmark.test_seeds.join(", ")} (~${benchmark.n_objects.toLocaleString()} objects/day). False alert = miss ≥ 200 m. +LiDAR is ${agg.fusion_pc_lidar.false_alerts} / ${nDays} = ${agg.fusion_pc_lidar.false_alerts_per_day.toFixed(2)} false alerts/day.`}
              />
            </div>
          </div>

          {/* Hero Callout Pill */}
          <div className="font-mono-tech mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-[#C8F36B]/25 bg-[#C8F36B]/[0.08] px-2.5 py-1.5 text-[10.5px] text-[#F2F5F7]">
            <span className="font-semibold text-[#C8F36B]">{faRemovedPct}% False Alarms Removed</span>
            <span className="text-[#5C6B7A]">|</span>
            <span className="text-[#CBD5E1]">({baseFa} − {fullFa}) / {baseFa}</span>
            <span className="text-[#5C6B7A]">|</span>
            <span className="text-[#69D8EA]">{full.collisions_caught}/{full.collisions} Collisions Caught</span>
          </div>

          <div className={compact ? "h-[180px] w-full" : "h-[225px] w-full"}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={faData} margin={{ top: 24, right: 10, left: 10, bottom: 4 }}>
                <XAxis dataKey="name" interval={0} tick={{ fill: "#93A2B1", fontSize: compact ? 9.5 : 11 }} axisLine={false} tickLine={false} />
                <YAxis hide domain={[0, "dataMax + 35"]} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  formatter={(v: number) => [fmtFaValue(v), "False alarms / day"]}
                />
                <Bar
                  dataKey="falsePerDay"
                  name="False alarms / day"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={58}
                  minPointSize={6}
                  isAnimationActive={false}
                >
                  {faData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                  <LabelList
                    dataKey="falsePerDay"
                    position="top"
                    fill="#F8FAFC"
                    fontWeight={600}
                    fontSize={compact ? 10 : 12}
                    formatter={(v: number) => fmtFaValue(v)}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Compact 2-row Baseline vs Full Comparison Strip */}
          <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2.5 font-mono-tech text-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded bg-[#070A0F]/70 px-2.5 py-1.5">
              <span className="font-semibold text-[#FF626A]">Baseline (5 km)</span>
              <span className="text-[#CBD5E1]">
                Prec <strong className="text-[#F8FAFC]">{(baseScores.prec * 100).toFixed(1)}%</strong> · Rec{" "}
                <strong className="text-[#F8FAFC]">{(baseScores.rec * 100).toFixed(1)}%</strong> ({agg.baseline.dangerous_caught}/
                {agg.baseline.dangerous}) · F2 <strong className="text-[#F8FAFC]">{baseScores.f2.toFixed(3)}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded bg-[#C8F36B]/[0.07] px-2.5 py-1.5">
              <span className="font-semibold text-[#C8F36B]">Full System (+ ML)</span>
              <span className="text-[#CBD5E1]">
                Prec <strong className="text-[#F8FAFC]">{(fullScores.prec * 100).toFixed(1)}%</strong> · Rec{" "}
                <strong className="text-[#F8FAFC]">{(fullScores.rec * 100).toFixed(1)}%</strong> ({full.dangerous_caught}/
                {full.dangerous}) · F2 <strong className="text-[#C8F36B]">{fullScores.f2.toFixed(3)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* CARD 3: REAL-WORLD ESA CHECK */}
        {esa && (
          <div data-spot="cyan" className={compact ? "spot-tile rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5" : "spot-tile rounded-xl border border-white/10 bg-[#0D131B]/90 p-5"}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 className={compact ? "text-xs font-medium text-[#F2F5F7]" : "text-sm font-semibold text-[#F2F5F7]"}>
                {compact ? "Real-World · ESA Warnings" : "Real-World Check · ESA Space Warnings"}
              </h3>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tech whitespace-nowrap rounded border border-[#69D8EA]/30 bg-[#69D8EA]/10 px-2 py-0.5 text-[9.5px] text-[#69D8EA]">
                  {compact ? "REAL DATA · SEPARATE" : "REAL DATA · NEVER MIXED WITH SIM"}
                </span>
                <InfoTip
                  text={`Equal-alert F2 95% CI: [${esa.f2_diff_95ci.lo.toFixed(3)}, +${esa.f2_diff_95ci.hi.toFixed(3)}], crosses 0 (statistical tie). Legacy 42-feat XGB PR-AUC ${esa.pr_auc_model.toFixed(3)} vs ${esa.pr_auc_rule.toFixed(3)} rule.`}
                />
              </div>
            </div>
            <p className="mb-2.5 text-[11px] text-[#93A2B1]">
              {esa.test_events.toLocaleString()} real European Space Agency events ({esa.test_high} high-risk), using warnings 2+ days early.
            </p>

            <div className={compact ? "h-[165px] w-full" : "h-[195px] w-full"}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={esaData} margin={{ top: 24, right: 10, left: 10, bottom: 4 }}>
                  <XAxis dataKey="name" interval={0} tick={{ fill: "#93A2B1", fontSize: compact ? 9.5 : 11 }} axisLine={false} tickLine={false} />
                  <YAxis hide domain={[0, 1]} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.05)" }}
                    contentStyle={TOOLTIP_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                    formatter={(v: number) => [v.toFixed(3), "F2 Score"]}
                  />
                  <Bar dataKey="f2" name="F2 score" radius={[4, 4, 0, 0]} maxBarSize={58} minPointSize={6} isAnimationActive={false}>
                    {esaData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                    <LabelList
                      dataKey="f2"
                      position="top"
                      fill="#F8FAFC"
                      fontWeight={600}
                      fontSize={compact ? 10 : 12}
                      formatter={(v: number) => v.toFixed(3)}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Compact 4-column Mini Table */}
            <div className="mt-2 overflow-x-auto border-t border-white/10 pt-2">
              <table className="w-full border-collapse font-mono-tech text-[10px]">
                <thead>
                  <tr className="hairline-b text-left text-[#93A2B1]">
                    <th className="py-1 font-medium">Method</th>
                    <th className="py-1 text-right font-medium">F2</th>
                    <th className="py-1 text-right font-medium">Prec</th>
                    <th className="py-1 text-right font-medium">Recall</th>
                    <th className="py-1 text-right font-medium">False</th>
                  </tr>
                </thead>
                <tbody className="text-[#CBD5E1]">
                  <tr className="hairline-b">
                    <td className="py-1 text-[#F2F5F7]">ESA Rule</td>
                    <td className="py-1 text-right">{esa.rule_1e6.f2.toFixed(3)}</td>
                    <td className="py-1 text-right">{Math.round(esa.rule_1e6.precision * 100)}%</td>
                    <td className="py-1 text-right">{Math.round(esa.rule_1e6.recall * 100)}%</td>
                    <td className="py-1 text-right">{esa.rule_1e6.false_alerts}</td>
                  </tr>
                  <tr className="hairline-b">
                    <td className="py-1 text-[#69D8EA]">ML (8%)</td>
                    <td className="py-1 text-right">{esa.model_own_thr.f2.toFixed(3)}</td>
                    <td className="py-1 text-right font-semibold text-[#C8F36B]">{Math.round(esa.model_own_thr.precision * 100)}%</td>
                    <td className="py-1 text-right">{Math.round(esa.model_own_thr.recall * 100)}%</td>
                    <td className="py-1 text-right font-semibold text-[#C8F36B]">{esa.model_own_thr.false_alerts}</td>
                  </tr>
                  <tr>
                    <td className="py-1 text-[#C8F36B]">ML (178)</td>
                    <td className="py-1 text-right">{esa.model_top_178.f2.toFixed(3)}</td>
                    <td className="py-1 text-right">{Math.round(esa.model_top_178.precision * 100)}%</td>
                    <td className="py-1 text-right">{Math.round(esa.model_top_178.recall * 100)}%</td>
                    <td className="py-1 text-right">{esa.model_top_178.false_alerts}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Plain-English Verdict Strip */}
            <div className="mt-2 space-y-1 rounded bg-[#070A0F]/70 px-2.5 py-2 text-[10.5px] leading-snug text-[#CBD5E1]">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span>
                  <strong className="text-[#F8FAFC]">Verdict:</strong> Statistical tie with ESA rule
                </span>
                <InfoTip text={`Equal-alert F2 95% CI: [${esa.f2_diff_95ci.lo.toFixed(3)}, +${esa.f2_diff_95ci.hi.toFixed(3)}], crosses 0.`} />
              </div>
              <div className="font-mono-tech text-[10px] text-[#93A2B1]">
                Threat Ranking (PR-AUC): <span className="text-[#C8F36B]">{esa.pr_auc_model.toFixed(3)}</span> (ML) vs{" "}
                {esa.pr_auc_rule.toFixed(3)} (rule) — ML slightly higher
              </div>
            </div>
            {!compact && (
              <p className="mt-2 text-[10px] text-[#5C6B7A]">
                Source: ESA Collision Avoidance Challenge (doi:10.5281/zenodo.4463683, CC BY 4.0)
              </p>
            )}
          </div>
        )}
      </div>

      {/* Compact Confusion Matrix + F1/F2/Precision/Accuracy (Bench tab ONLY — preserves user layout choice) */}
      {compact && (
        <div data-spot="cyan" className="spot-tile rounded-lg border border-white/10 bg-[#0D131B]/90 p-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-[#F2F5F7]">Confusion Matrix &amp; Scores</h3>
            <div className="flex flex-wrap gap-1 rounded border border-white/10 bg-[#070A0F] p-0.5 text-[9.5px]">
              {(esa
                ? (["sim", "esa_own", "esa_xgb", "esa_rule", "madleo"] as BenchCmKey[])
                : (["sim", "madleo"] as BenchCmKey[])
              ).map((k) => (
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
          <div key={cmKey} className="motion-tab-panel">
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

          {/* Metrics: F1, F2, Precision, Accuracy (+ Recall / FPR) */}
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
          <div className="font-mono-tech mt-1.5 flex items-center justify-between rounded border border-white/10 bg-[#070A0F]/60 px-2.5 py-1.5 text-[10px] text-[#93A2B1]">
            <span>Recall <strong className="text-[#CBD5E1]">{(cmScores.rec * 100).toFixed(1)}%</strong></span>
            <span>FPR <strong className="text-[#FFB454]">{(cmScores.fpr * 100).toFixed(1)}%</strong></span>
          </div>
            <p className="mt-2 text-[10px] leading-relaxed text-[#93A2B1]">{activeCm.note}</p>
          </div>
        </div>
      )}

      {/* CARD 2: SECRET THRUSTER BURN DETECTION — plain-English 3x3 grid + row totals (on / ONLY; kept out of narrow Bench tab) */}
      {!compact && anomaly && (
        <div className="spot-tile rounded-xl border border-white/10 bg-[#0D131B]/90 p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#F2F5F7]">Unannounced Maneuver Detection</h3>
              <p className="mt-0.5 text-xs text-[#CBD5E1]">
                <strong className="text-[#C8F36B]">
                  {opCaught} / {opTotal} operational burns (≥ 0.5 m/s) caught
                </strong>{" "}
                · Only {anomaly.false_flags} false alarm in {anomaly.object_days.toLocaleString()} object-days
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-tech rounded border border-white/15 px-2 py-0.5 text-[10px] text-[#93A2B1]">
                SIMULATED · 162 BURNS
              </span>
              <InfoTip
                text={`NIS detector · Window ${anomaly.window}, threshold ${anomaly.threshold} · Seeds ${anomaly.seeds.join(", ")}.`}
              />
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[540px] border-separate border-spacing-1.5 text-xs">
              <thead>
                <tr className="text-[10.5px] font-medium text-[#93A2B1]">
                  <th className="px-2 py-1 text-left">Burn Size</th>
                  <th className="px-2 py-1 text-center">Forward <span className="text-[#5C6B7A]">(Along)</span></th>
                  <th className="px-2 py-1 text-center">Sideways <span className="text-[#5C6B7A]">(Cross)</span></th>
                  <th className="px-2 py-1 text-center">Up-Down <span className="text-[#5C6B7A]">(Radial)</span></th>
                  <th className="px-2 py-1 text-right">Row Total</th>
                </tr>
              </thead>
              <tbody className="font-mono-tech">
                {burnGroups.map((g) => {
                  const pct = g.totalSum ? Math.round((g.caughtSum / g.totalSum) * 100) : 0;
                  return (
                    <tr key={g.dv}>
                      <td className="rounded bg-[#070A0F]/80 px-3 py-2.5 text-left font-sans">
                        <div className="text-xs font-medium text-[#F2F5F7]">{g.label}</div>
                        <div className="font-mono-tech text-[10px] text-[#93A2B1]">{g.dv.toFixed(1)} m/s</div>
                      </td>
                      {g.cells.map((r, i) => {
                        const rate = r ? r.detected / r.burns : 0;
                        const tone =
                          rate >= 0.9
                            ? "border-[#C8F36B]/35 bg-[#C8F36B]/10 text-[#C8F36B]"
                            : rate > 0.5
                            ? "border-[#69D8EA]/30 bg-[#69D8EA]/10 text-[#69D8EA]"
                            : rate > 0
                            ? "border-[#FFB454]/30 bg-[#FFB454]/10 text-[#FFB454]"
                            : "border-[#FF626A]/30 bg-[#FF626A]/10 text-[#FF626A]";
                        return (
                          <td key={i} className={`rounded border px-3 py-2 text-center ${tone}`}>
                            <div className="text-sm font-semibold">
                              {r ? `${r.detected}/${r.burns}` : "—"}
                            </div>
                            <div className="text-[10px] opacity-85">
                              {!r || r.median_delay_h == null ? "missed" : `${r.median_delay_h.toFixed(1)} h`}
                            </div>
                          </td>
                        );
                      })}
                      <td className="rounded border border-white/10 bg-[#070A0F]/80 px-3 py-2 text-right">
                        <div className="text-sm font-semibold text-[#F8FAFC]">
                          {g.caughtSum}/{g.totalSum}
                        </div>
                        <div className="text-[10px] text-[#93A2B1]">{pct}%</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10.5px] text-[#93A2B1]">
            Hours show average time to detect after the burn. Direction labels simplified:{" "}
            <span className="text-[#CBD5E1]">{DIR_PLAIN.along} / {DIR_PLAIN.cross} / {DIR_PLAIN.radial}</span>.
          </p>
        </div>
      )}

      {/* 1-LINE PLAIN-ENGLISH METRIC KEY FOOTER */}
      <div className="rounded-lg border border-white/10 bg-[#070A0F]/80 px-3.5 py-2 text-[10.5px] leading-relaxed text-[#93A2B1]">
        <strong className="text-[#CBD5E1]">Precision</strong> = % of alarms that were real ·{" "}
        <strong className="text-[#CBD5E1]">Recall</strong> = % of real dangers caught ·{" "}
        <strong className="text-[#CBD5E1]">F2 Score (0–1)</strong> = safety score penalizing a missed crash 2× harder than a false alarm.
      </div>
    </div>
  );
}
