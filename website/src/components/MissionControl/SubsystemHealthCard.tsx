"use client";

import { SUBSYSTEM_HEALTH } from "./aphelionData";
import { TelemetryCard } from "./TelemetryChart";

export function SubsystemHealthCard() {
  return (
    <TelemetryCard
      eyebrow="BUS DIAGNOSTICS"
      title="Subsystem Health"
      rightSlot={<span className="aphelion-mono text-[9.5px] text-[#A0A7B1]">4/5 NOMINAL</span>}
    >
      <div className="space-y-2.5">
        {SUBSYSTEM_HEALTH.map((row) => {
          const barColor =
            row.tone === "critical" ? "#F05B59" : row.tone === "warning" ? "#F5B942" : "#78CB45";
          return (
            <div key={row.name} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className="font-medium text-[#F5F7FA]">{row.name}</span>
                <span className="aphelion-mono truncate text-[10px]">
                  <span className="text-[#6F7884]">{row.statusText} · </span>
                  <span style={{ color: row.tone === "nominal" ? "#A0A7B1" : barColor }}>{row.detail}</span>
                </span>
              </div>
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#1D232C]">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${row.pct}%`, background: barColor }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </TelemetryCard>
  );
}
