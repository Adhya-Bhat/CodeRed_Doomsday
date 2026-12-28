"use client";

import { CONSTELLATION_NODES } from "./aphelionData";
import { TelemetryCard } from "./TelemetryChart";

export function ConstellationCard({
  selectedId,
  onSelect,
}: {
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const rxList = [64, 52, 42];
  const ryList = [26, 22, 18];
  const rotList = [-18, 22, 64];

  return (
    <TelemetryCard
      eyebrow="CONSTELLATION TRACKER"
      title="Aphelion LEO Shell"
      rightSlot={
        <span className="aphelion-mono text-[10.5px] text-[#B7F34B]">
          23<span className="text-[#6F7884]"> / 24 active</span>
        </span>
      }
    >
      <div className="flex items-center gap-2.5">
        <svg viewBox="-80 -44 160 88" className="h-[92px] w-[126px] shrink-0" aria-label="Orbital constellation map">
          <defs>
            <radialGradient id="earthMini" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#3B79B8" />
              <stop offset="55%" stopColor="#132F52" />
              <stop offset="100%" stopColor="#071222" />
            </radialGradient>
          </defs>
          <circle cx="0" cy="0" r="18" fill="url(#earthMini)" stroke="#72B7FF" strokeOpacity="0.35" strokeWidth="0.8" />
          {[0, 1, 2].map((p) => (
            <ellipse
              key={p}
              rx={rxList[p]}
              ry={ryList[p]}
              fill="none"
              stroke="rgba(160,167,177,0.28)"
              strokeWidth="0.85"
              transform={`rotate(${rotList[p]})`}
            />
          ))}
          {CONSTELLATION_NODES.map((n) => {
            const rad = (n.angleDeg * Math.PI) / 180;
            const rot = (rotList[n.plane] * Math.PI) / 180;
            const lx = Math.cos(rad) * rxList[n.plane];
            const ly = Math.sin(rad) * ryList[n.plane];
            const x = Number((lx * Math.cos(rot) - ly * Math.sin(rot)).toFixed(2));
            const y = Number((lx * Math.sin(rot) + ly * Math.cos(rot)).toFixed(2));
            const fill =
              n.status === "critical" ? "#F05B59" : n.status === "warning" ? "#F5B942" : "#B7F34B";
            const isSel = n.id === selectedId;
            return (
              <g
                key={n.id}
                onClick={() => (n.num === 7 || n.num === 4 || n.num === 12 || n.num === 19 ? onSelect(n.id) : undefined)}
                className={n.num === 7 || n.num === 4 || n.num === 12 || n.num === 19 ? "cursor-pointer" : ""}
              >
                {isSel && <circle cx={x} cy={y} r="5.5" fill="none" stroke={fill} strokeWidth="0.9" opacity="0.8" />}
                <circle cx={x} cy={y} r={isSel ? 2.8 : 2} fill={fill} />
              </g>
            );
          })}
        </svg>

        <div className="aphelion-mono min-w-0 flex-1 space-y-1.5 text-[10px]">
          <div className="flex justify-between gap-1.5 border-b border-[#303640]/50 pb-1">
            <span className="text-[#6F7884]">Orbit</span>
            <span className="whitespace-nowrap text-[#F5F7FA]">LEO</span>
          </div>
          <div className="flex justify-between gap-1.5 border-b border-[#303640]/50 pb-1">
            <span className="text-[#6F7884]">Alt</span>
            <span className="whitespace-nowrap text-[#F5F7FA]">547 km</span>
          </div>
          <div className="flex justify-between gap-1.5 border-b border-[#303640]/50 pb-1">
            <span className="text-[#6F7884]">Inc</span>
            <span className="whitespace-nowrap text-[#F5F7FA]">53°</span>
          </div>
          <div className="flex items-center gap-2.5 pt-0.5 text-[9.5px] text-[#A0A7B1]">
            <span className="flex items-center gap-1">
              <i className="h-1.5 w-1.5 rounded-full bg-[#B7F34B]" /> 22
            </span>
            <span className="flex items-center gap-1">
              <i className="h-1.5 w-1.5 rounded-full bg-[#F5B942]" /> 1
            </span>
            <span className="flex items-center gap-1">
              <i className="h-1.5 w-1.5 rounded-full bg-[#F05B59]" /> 1
            </span>
          </div>
        </div>
      </div>
    </TelemetryCard>
  );
}
