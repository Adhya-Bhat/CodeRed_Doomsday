"use client";

import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { POWER_WEEKLY } from "./aphelionData";

interface TelemetryChartShellProps {
  title: string;
  eyebrow?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function TelemetryCard({
  title,
  eyebrow,
  rightSlot,
  children,
  className = "",
}: TelemetryChartShellProps) {
  return (
    <section
      className={`rounded-[18px] border border-[#303640]/85 bg-[#11151B]/88 p-4 backdrop-blur-md transition-[border-color] duration-200 hover:border-[#495261] ${className}`}
    >
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          {eyebrow && (
            <div className="aphelion-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6F7884]">
              {eyebrow}
            </div>
          )}
          <h3 className="text-[13.5px] font-medium tracking-[-0.01em] text-[#F5F7FA]">{title}</h3>
        </div>
        {rightSlot}
      </header>
      {children}
    </section>
  );
}

/** Autonomy Level multicolor arc gauge */
export function AutonomyGauge({ value = 84 }: { value?: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 58;
  const startAngle = Math.PI;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - clamped / 100);
  const needleRad = startAngle - (clamped / 100) * Math.PI;
  const nx = 76 + Math.cos(needleRad) * (r - 2);
  const ny = 76 - Math.sin(needleRad) * (r - 2);

  return (
    <TelemetryCard
      eyebrow="ON-BOARD EXECUTIVE"
      title="Autonomy Level"
      rightSlot={
        <span className="aphelion-mono rounded-full border border-[#B7F34B]/30 bg-[#B7F34B]/10 px-2 py-0.5 text-[9.5px] text-[#B7F34B]">
          SEMI-AUTO
        </span>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="aphelion-mono text-[32px] font-normal leading-none tracking-[-0.03em] text-[#F5F7FA]">
            {clamped}
            <span className="ml-0.5 text-[16px] text-[#A0A7B1]">%</span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[#A0A7B1]">
            Closed-loop fault recovery &amp; pass scheduling enabled. Ground sign-off required for Δv burns.
          </p>
        </div>
        <svg viewBox="0 0 152 88" className="h-[88px] w-[152px] shrink-0" aria-label={`Autonomy ${clamped}%`}>
          <defs>
            <linearGradient id="autoArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F05B59" />
              <stop offset="45%" stopColor="#F5B942" />
              <stop offset="78%" stopColor="#78CB45" />
              <stop offset="100%" stopColor="#B7F34B" />
            </linearGradient>
          </defs>
          <path
            d={`M ${76 - r} 76 A ${r} ${r} 0 0 1 ${76 + r} 76`}
            fill="none"
            stroke="#242B35"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d={`M ${76 - r} 76 A ${r} ${r} 0 0 1 ${76 + r} 76`}
            fill="none"
            stroke="url(#autoArcGrad)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
          <circle cx={nx} cy={ny} r="4.5" fill="#F5F7FA" stroke="#050609" strokeWidth="2" />
          <text x="18" y="86" fill="#6F7884" fontSize="8" fontFamily="var(--font-aphelion-mono)">
            0
          </text>
          <text x="128" y="86" fill="#6F7884" fontSize="8" fontFamily="var(--font-aphelion-mono)">
            100
          </text>
        </svg>
      </div>
    </TelemetryCard>
  );
}

/** Weekly Energy Output Trend with amber anomaly markers & floating tooltip */
export function EnergyTrendChart() {
  const anomalies = POWER_WEEKLY.filter((d) => d.anomaly);
  return (
    <TelemetryCard
      eyebrow="BUS TELEMETRY"
      title="Energy Output Trend"
      rightSlot={
        <span className="aphelion-mono text-[9.5px] text-[#FF843D]">
          ● {anomalies.length} ANOMALY
        </span>
      }
    >
      <div className="h-[175px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={POWER_WEEKLY} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
            <defs>
              <linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#B7F34B" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#B7F34B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#252C36" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="day" tick={{ fill: "#6F7884", fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[85, 130]} tick={{ fill: "#6F7884", fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                background: "#171C23",
                border: "1px solid #303640",
                borderRadius: 10,
                fontSize: 11,
                color: "#F5F7FA",
              }}
            />
            <Area
              type="monotone"
              dataKey="generated"
              name="Generated (kWh)"
              stroke="#B7F34B"
              strokeWidth={1.6}
              fill="url(#energyFill)"
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="consumed"
              name="Consumed (kWh)"
              stroke="#72B7FF"
              strokeWidth={1.2}
              strokeDasharray="3 3"
              fill="transparent"
              isAnimationActive={false}
            />
            {anomalies.map((a) => (
              <ReferenceDot
                key={a.day}
                x={a.day}
                y={a.generated}
                r={5}
                fill="#FF843D"
                stroke="#050609"
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </TelemetryCard>
  );
}
