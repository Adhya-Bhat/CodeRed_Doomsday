"use client";

import {
  ACTIVE_MISSIONS,
  APHELION_SATELLITES,
  GROUND_STATIONS,
  type NavTab,
  type SatelliteProfile,
} from "./aphelionData";
import { AutonomyGauge, EnergyTrendChart, TelemetryCard } from "./TelemetryChart";

function statusColor(s: "nominal" | "warning" | "critical") {
  return s === "critical" ? "#F05B59" : s === "warning" ? "#F5B942" : "#B7F34B";
}

export function SecondaryViews({
  tab,
  selectedSat,
  onSelectSat,
  onOpenOverview,
}: {
  tab: Exclude<NavTab, "Overview">;
  selectedSat: SatelliteProfile;
  onSelectSat: (id: string) => void;
  onOpenOverview: () => void;
}) {
  if (tab === "Missions") {
    return (
      <div className="grid gap-4 p-4 lg:grid-cols-[1.2fr_0.8fr] lg:p-5">
        <TelemetryCard eyebrow="OPERATIONS SCHEDULE" title="Active Mission Windows" rightSlot={<span className="aphelion-mono text-[10px] text-[#A0A7B1]">4 ACTIVE</span>}>
          <div className="space-y-2.5">
            {ACTIVE_MISSIONS.map((m) => (
              <div key={m.id} className="rounded-[12px] border border-[#303640]/70 bg-[#0A0D12]/80 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ background: statusColor(m.status) }} />
                    <span className="text-[13px] font-medium text-[#F5F7FA]">{m.name}</span>
                    <span className="aphelion-mono text-[10px] text-[#6F7884]">{m.id}</span>
                  </div>
                  <span className="aphelion-mono text-[10.5px] text-[#A0A7B1]">{m.window}</span>
                </div>
                <p className="mt-1.5 text-[11.5px] text-[#A0A7B1]">{m.objective}</p>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#1C222B]">
                    <div className="h-full rounded-full" style={{ width: `${m.coveragePct}%`, background: statusColor(m.status) }} />
                  </div>
                  <span className="aphelion-mono text-[10px] text-[#F5F7FA]">{m.coveragePct}%</span>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSat(m.lead);
                      onOpenOverview();
                    }}
                    className="aphelion-mono rounded border border-[#303640] px-2 py-0.5 text-[10px] text-[#B7F34B] hover:border-[#B7F34B]/50"
                  >
                    Inspect {m.lead}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </TelemetryCard>
        <div className="space-y-4">
          <AutonomyGauge value={selectedSat.autonomyPct} />
          <TelemetryCard eyebrow="ORBIT TRACKER" title="Radial Position Vector">
            <div className="flex items-center gap-4">
              <svg viewBox="-60 -60 120 120" className="h-28 w-28 shrink-0">
                <circle r="50" fill="none" stroke="#262D38" strokeWidth="1" />
                <circle r="36" fill="none" stroke="#303640" strokeWidth="1" strokeDasharray="3 4" />
                <circle r="20" fill="#0F2C52" stroke="#72B7FF" strokeOpacity="0.45" />
                {APHELION_SATELLITES.map((s) => {
                  const a = (s.phaseDeg * Math.PI) / 180;
                  const x = Math.cos(a) * 44;
                  const y = Math.sin(a) * 44;
                  return (
                    <circle
                      key={s.id}
                      cx={x}
                      cy={y}
                      r={s.id === selectedSat.id ? 4.2 : 2.8}
                      fill={statusColor(s.status)}
                      stroke={s.id === selectedSat.id ? "#F5F7FA" : "none"}
                      strokeWidth="1.2"
                    />
                  );
                })}
              </svg>
              <div className="aphelion-mono space-y-1.5 text-[11px]">
                <div className="text-[#6F7884]">VELOCITY</div>
                <div className="text-[20px] text-[#F5F7FA]">{selectedSat.velocityKms.toFixed(2)} km/s</div>
                <div className="text-[#A0A7B1]">ALT {selectedSat.altitudeKm} km</div>
                <div className="text-[#72B7FF]">INC {selectedSat.inclinationDeg.toFixed(1)}°</div>
              </div>
            </div>
          </TelemetryCard>
        </div>
      </div>
    );
  }

  if (tab === "Fleet") {
    return (
      <div className="p-4 lg:p-5">
        <TelemetryCard eyebrow="SPACECRAFT FLEET" title="Selectable Real NASA 3D Bus Profiles (Simulated Telemetry)">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11.5px]">
              <thead className="aphelion-mono border-b border-[#303640] text-[9.5px] uppercase text-[#6F7884]">
                <tr>
                  <th className="py-2 pr-4">Satellite</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Orbit</th>
                  <th className="px-2 py-2 text-right">Power</th>
                  <th className="px-2 py-2 text-right">SoC</th>
                  <th className="px-2 py-2 text-right">Downlink</th>
                  <th className="px-2 py-2 text-right">Thermal</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#303640]/45 aphelion-mono">
                {APHELION_SATELLITES.map((s) => (
                  <tr key={s.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-4 font-sans">
                      <div className="font-medium text-[#F5F7FA]">{s.id} · {s.name}</div>
                      <div className="text-[10.5px] text-[#6F7884]">{s.mission}</div>
                    </td>
                    <td className="px-2 py-2.5" style={{ color: statusColor(s.status) }}>{s.status.toUpperCase()}</td>
                    <td className="px-2 py-2.5 text-[#A0A7B1]">{s.altitudeKm} km / {s.inclinationDeg}°</td>
                    <td className="px-2 py-2.5 text-right text-[#F5F7FA]">{s.powerKw.toFixed(2)} kW</td>
                    <td className="px-2 py-2.5 text-right text-[#B7F34B]">{s.batterySoc}%</td>
                    <td className="px-2 py-2.5 text-right text-[#F5F7FA]">{s.signalMbps} Mbps</td>
                    <td className="px-2 py-2.5 text-right text-[#A0A7B1]">{s.thermalC >= 0 ? "+" : ""}{s.thermalC}°C</td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSat(s.id);
                          onOpenOverview();
                        }}
                        className="rounded border border-[#303640] px-2.5 py-1 text-[10px] text-[#F5F7FA] hover:border-[#B7F34B]/55 hover:text-[#B7F34B]"
                      >
                        3D View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TelemetryCard>
      </div>
    );
  }

  if (tab === "Ground Stations") {
    return (
      <div className="grid gap-4 p-4 sm:grid-cols-2 lg:p-5">
        {GROUND_STATIONS.map((gs) => (
          <TelemetryCard
            key={gs.id}
            eyebrow={`${gs.id} · ${gs.region}`}
            title={gs.name}
            rightSlot={
              <span className="aphelion-mono text-[10px]" style={{ color: statusColor(gs.status) }}>
                ● {gs.status.toUpperCase()}
              </span>
            }
          >
            <div className="aphelion-mono grid grid-cols-2 gap-y-2 text-[11px]">
              <span className="text-[#6F7884]">Coordinates</span>
              <span className="text-right text-[#F5F7FA]">{gs.lat}, {gs.lon}</span>
              <span className="text-[#6F7884]">Bands</span>
              <span className="text-right text-[#72B7FF]">{gs.band}</span>
              <span className="text-[#6F7884]">Active pass</span>
              <span className="text-right text-[#F5F7FA]">{gs.activePass}</span>
              <span className="text-[#6F7884]">SNR / Next AOS</span>
              <span className="text-right text-[#B7F34B]">{gs.snrDb} dB · {gs.nextAos}</span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#1C222B]">
                <div className="h-full rounded-full bg-[#78CB45]" style={{ width: `${gs.utilizationPct}%` }} />
              </div>
              <span className="aphelion-mono text-[10px] text-[#A0A7B1]">{gs.utilizationPct}% load</span>
            </div>
          </TelemetryCard>
        ))}
      </div>
    );
  }

  // Reports tab
  return (
    <div className="grid gap-4 p-4 lg:grid-cols-2 lg:p-5">
      <EnergyTrendChart />
      <AutonomyGauge value={selectedSat.autonomyPct} />
      <TelemetryCard eyebrow="SYSTEM HEALTH" title="Fleet Stability Summary" className="lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["Constellation uptime", "99.4%", "#B7F34B"],
            ["Anomalies (7d)", "2 active", "#F5B942"],
            ["Downlink success", "99.1%", "#78CB45"],
            ["Simulated source", "Demo data", "#72B7FF"],
          ].map(([lbl, val, col]) => (
            <div key={lbl} className="rounded-[12px] border border-[#303640]/70 bg-[#0A0D12]/80 p-3.5">
              <div className="text-[10.5px] text-[#6F7884]">{lbl}</div>
              <div className="aphelion-mono mt-1.5 text-[22px] font-normal" style={{ color: col }}>
                {val}
              </div>
            </div>
          ))}
        </div>
      </TelemetryCard>
    </div>
  );
}
