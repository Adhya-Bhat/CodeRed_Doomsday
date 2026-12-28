"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { MissionEvent } from "./aphelionData";
import { TelemetryCard } from "./TelemetryChart";

type Filter = "all" | "warning" | "critical";

export function MissionEventsCard({
  events,
  onAcknowledge,
}: {
  events: MissionEvent[];
  onAcknowledge: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const visible = events.filter((e) => (filter === "all" ? true : e.severity === filter));

  return (
    <TelemetryCard
      eyebrow="CHRONOLOGY"
      title="Mission Events"
      rightSlot={
        <div className="flex gap-1 rounded-full border border-[#303640]/80 bg-[#0A0D12] p-0.5 text-[9.5px]">
          {(["all", "warning", "critical"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-full px-2 py-0.5 capitalize transition-colors ${
                filter === f ? "bg-[#F5F7FA] font-medium text-[#050609]" : "text-[#A0A7B1] hover:text-[#F5F7FA]"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      }
    >
      <div className="max-h-[214px] space-y-1.5 overflow-y-auto pr-0.5">
        {visible.length === 0 ? (
          <div className="py-4 text-center text-[11px] text-[#6F7884]">No events matching filter.</div>
        ) : (
          visible.map((e) => {
            const dot =
              e.severity === "critical" ? "#F05B59" : e.severity === "warning" ? "#F5B942" : "#78CB45";
            return (
              <div
                key={e.id}
                className="flex items-start justify-between gap-2 rounded-[10px] border border-[#303640]/55 bg-[#0A0D12]/70 px-2.5 py-2"
              >
                <div className="flex min-w-0 gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dot }} />
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-[#F5F7FA]">{e.title}</div>
                    <div className="aphelion-mono text-[9.5px] text-[#6F7884]">
                      {e.satId} · {e.timestamp}
                    </div>
                  </div>
                </div>

                {e.acknowledged ? (
                  <span className="aphelion-mono flex shrink-0 items-center gap-0.5 text-[9.5px] text-[#6F7884]">
                    <Check className="h-3 w-3 text-[#78CB45]" /> Ack
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(e.id)}
                    className="aphelion-mono shrink-0 rounded border border-[#303640] px-1.5 py-0.5 text-[9.5px] text-[#F5F7FA] transition-colors hover:border-[#B7F34B]/55 hover:text-[#B7F34B]"
                  >
                    Ack
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </TelemetryCard>
  );
}
