"use client";

import type { SatelliteProfile } from "./aphelionData";

interface Props {
  satellites: SatelliteProfile[];
  selected: SatelliteProfile;
  onSelect: (id: string) => void;
}

export function MissionOverview({ satellites, selected, onSelect }: Props) {
  const statusDot =
    selected.status === "nominal" ? "#B7F34B" : selected.status === "warning" ? "#F5B942" : "#F05B59";
  const statusLabel =
    selected.status === "nominal" ? "Nominal" : selected.status === "warning" ? "Degraded" : "Safe Mode";

  return (
    <div className="pointer-events-none absolute top-4 right-4 left-4 z-20 flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-sm">
        <div className="aphelion-mono flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-[#A0A7B1]">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: statusDot }} />
          <span>{selected.orbitType}</span>
          <span className="text-[#4B5564]">/</span>
          <span style={{ color: statusDot }}>{statusLabel}</span>
        </div>
        <h1 className="mt-1 text-[34px] font-light leading-[1.02] tracking-[-0.03em] text-[#F5F7FA] sm:text-[40px]">
          {selected.id}{" "}
          <span className="text-[22px] text-[#A0A7B1] sm:text-[26px]">· {selected.name}</span>
        </h1>
        <p className="mt-1 text-[12px] text-[#A0A7B1]">{selected.mission} · Drag to inspect 3D bus</p>
      </div>

      {/* Compact satellite switcher strip */}
      <div className="pointer-events-auto flex flex-wrap gap-1 rounded-full border border-[#303640]/80 bg-[#0A0D12]/80 p-1 backdrop-blur-md">
        {satellites.map((s) => {
          const active = s.id === selected.id;
          const dot = s.status === "nominal" ? "#B7F34B" : s.status === "warning" ? "#F5B942" : "#F05B59";
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelect(s.id)}
              className={`aphelion-mono flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] transition-colors ${
                active
                  ? "bg-[#171C23] text-[#F5F7FA] ring-1 ring-[#495261]"
                  : "text-[#A0A7B1] hover:text-[#F5F7FA]"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: dot }} />
              {s.id}
            </button>
          );
        })}
      </div>
    </div>
  );
}
