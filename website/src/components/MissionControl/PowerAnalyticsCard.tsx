"use client";

import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { POWER_WEEKLY } from "./aphelionData";
import { TelemetryCard } from "./TelemetryChart";

export function PowerAnalyticsCard() {
  return (
    <TelemetryCard
      eyebrow="POWER ANALYTICS"
      title="7-Day Energy Balance"
      rightSlot={
        <span className="aphelion-mono text-[10px] text-[#B7F34B]">
          SoC 86%
        </span>
      }
    >
      <div className="mb-3 grid grid-cols-3 gap-1.5 text-[10px]">
        <div className="rounded-[10px] border border-[#303640]/60 bg-[#0A0D12]/70 px-2 py-1.5">
          <div className="text-[#6F7884]">Generated</div>
          <div className="aphelion-mono whitespace-nowrap text-[12px] text-[#F5F7FA]">
            812<span className="ml-0.5 text-[9px] text-[#6F7884]">kWh</span>
          </div>
        </div>
        <div className="rounded-[10px] border border-[#303640]/60 bg-[#0A0D12]/70 px-2 py-1.5">
          <div className="text-[#6F7884]">Consumed</div>
          <div className="aphelion-mono whitespace-nowrap text-[12px] text-[#A0A7B1]">
            694<span className="ml-0.5 text-[9px] text-[#6F7884]">kWh</span>
          </div>
        </div>
        <div className="rounded-[10px] border border-[#303640]/60 bg-[#0A0D12]/70 px-2 py-1.5">
          <div className="text-[#6F7884]">Battery</div>
          <div className="aphelion-mono whitespace-nowrap text-[12px] text-[#B7F34B]">86%</div>
        </div>
      </div>

      <div className="h-[88px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={POWER_WEEKLY} margin={{ top: 2, right: 2, left: 2, bottom: 0 }}>
            <XAxis dataKey="day" tick={{ fill: "#6F7884", fontSize: 9.5 }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={{
                background: "#171C23",
                border: "1px solid #303640",
                borderRadius: 8,
                fontSize: 10.5,
                color: "#F5F7FA",
              }}
            />
            <Bar dataKey="generated" name="Generated (kWh)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false}>
              {POWER_WEEKLY.map((d) => (
                <Cell
                  key={d.day}
                  fill={d.active ? "#B7F34B" : d.anomaly ? "#FF843D" : "#555E6B"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </TelemetryCard>
  );
}
