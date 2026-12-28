"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DOWNLINK_SERIES, type SatelliteProfile } from "./aphelionData";
import { TelemetryCard } from "./TelemetryChart";

export function DownlinkCard({ satellite }: { satellite: SatelliteProfile }) {
  const scaledSeries = DOWNLINK_SERIES.map((d) => ({
    t: d.t,
    mbps: Math.round((d.mbps / 312) * satellite.signalMbps),
  }));

  return (
    <TelemetryCard
      eyebrow="DOWNLINK PERFORMANCE"
      title={`${satellite.station} · ${satellite.band}`}
      rightSlot={
        <span className="aphelion-mono rounded-full border border-[#B7F34B]/30 bg-[#B7F34B]/10 px-2 py-0.5 text-[9.5px] text-[#B7F34B]">
          LOCK · {satellite.id === "AP-07" ? "SVB-3" : satellite.id}
        </span>
      }
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="aphelion-mono text-[30px] font-normal leading-none tracking-[-0.03em] text-[#F5F7FA]">
            {satellite.signalMbps}
            <span className="ml-1 text-[12px] text-[#A0A7B1]">Mbps</span>
          </div>
          <div className="mt-1 text-[10.5px] text-[#6F7884]">Peak carrier rate · S-band TT&amp;C idle</div>
        </div>
        <div className="aphelion-mono flex gap-3 text-right text-[10px]">
          <div>
            <div className="text-[#6F7884]">Eb/N0</div>
            <div className="text-[#F5F7FA]">{satellite.ebN0Db.toFixed(1)} dB</div>
          </div>
          <div>
            <div className="text-[#6F7884]">ELEV</div>
            <div className="text-[#F5F7FA]">{satellite.elevationDeg.toFixed(1)}°</div>
          </div>
          <div>
            <div className="text-[#6F7884]">BER</div>
            <div className="text-[#B7F34B]">{satellite.ber}</div>
          </div>
        </div>
      </div>

      <div className="mt-3 h-[96px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={scaledSeries} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id="dlGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#B7F34B" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#B7F34B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#222832" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="t" tick={{ fill: "#6F7884", fontSize: 9 }} axisLine={false} tickLine={false} />
            <YAxis domain={["dataMin - 25", "dataMax + 15"]} tick={{ fill: "#6F7884", fontSize: 9 }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                background: "#171C23",
                border: "1px solid #303640",
                borderRadius: 8,
                fontSize: 10.5,
                color: "#F5F7FA",
              }}
            />
            <Area type="monotone" dataKey="mbps" name="Downlink (Mbps)" stroke="#B7F34B" strokeWidth={1.5} fill="url(#dlGrad)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </TelemetryCard>
  );
}
