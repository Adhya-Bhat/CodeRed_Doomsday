"use client";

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

interface Props {
  benchmark: BenchmarkData;
  esa: EsaSummaryData | null;
  anomaly: AnomalyTableData | null;
  compact?: boolean;
}

export function BenchmarkCharts({ benchmark, esa, anomaly, compact = false }: Props) {
  const agg = benchmark.aggregate;
  const full = agg.full ?? agg.fusion_pc_lidar;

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
