"use client";

import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { SatelliteProfile } from "./aphelionData";

interface Props {
  satellite: SatelliteProfile;
  lineRef: React.RefObject<SVGLineElement | null>;
  dotRef: React.RefObject<SVGCircleElement | null>;
}

export function MissionAlert({ satellite, lineRef, dotRef }: Props) {
  const tone =
    satellite.status === "critical"
      ? { color: "#F05B59", border: "border-[#F05B59]/45", bg: "bg-[#F05B59]/10", icon: ShieldAlert }
      : satellite.status === "warning"
      ? { color: "#F5B942", border: "border-[#F5B942]/45", bg: "bg-[#F5B942]/10", icon: AlertTriangle }
      : { color: "#B7F34B", border: "border-[#B7F34B]/40", bg: "bg-[#B7F34B]/10", icon: CheckCircle2 };
  const Icon = tone.icon;

  return (
    <>
      {/* Live leader line SVG updated directly via ref in Three.js animation loop (0 React re-renders) */}
      <svg className="pointer-events-none absolute inset-0 z-20 hidden h-full w-full sm:block" aria-hidden="true">
        <line
          ref={lineRef}
          x1="440"
          y1="240"
          x2="585"
          y2="132"
          stroke={tone.color}
          strokeOpacity="0.65"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
        <circle ref={dotRef} cx="440" cy="240" r="3.5" fill={tone.color} />
      </svg>

      {/* Compact telemetry callout card (inline bottom-right on mobile so hero stays unobstructed) */}
      <div
        className={`absolute right-3 bottom-16 z-20 w-[224px] rounded-[14px] border ${tone.border} bg-[#0E1218]/90 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md sm:top-20 sm:right-4 sm:bottom-auto sm:w-[238px] sm:p-3.5`}
      >
        <div className="flex items-center gap-2">
          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${tone.bg}`} style={{ color: tone.color }}>
            <Icon className="h-3 w-3" />
          </span>
          <span className="aphelion-mono text-[9.5px] font-semibold tracking-[0.1em]" style={{ color: tone.color }}>
            {satellite.calloutTitle}
          </span>
        </div>

        <div className="mt-2.5 space-y-1 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#6F7884]">Satellite</span>
            <span className="aphelion-mono text-[#F5F7FA]">{satellite.id}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6F7884]">Power output</span>
            <span className="aphelion-mono font-medium" style={{ color: tone.color }}>
              {satellite.powerKw.toFixed(2)} kW
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#6F7884]">Previous output</span>
            <span className="aphelion-mono text-[#A0A7B1]">{satellite.prevPowerKw.toFixed(2)} kW</span>
          </div>
        </div>

        <div className="mt-2.5 border-t border-[#303640]/80 pt-2 text-[10px] text-[#A0A7B1]">
          Status: <span className="text-[#F5F7FA]">{satellite.calloutNote}</span>
        </div>
      </div>
    </>
  );
}
