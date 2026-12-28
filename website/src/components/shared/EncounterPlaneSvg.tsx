"use client";

import type { EncounterState } from "@/types/sda";

interface Props {
  state: EncounterState;
  hbrM?: number;
  width?: number;
  height?: number;
  className?: string;
}

function ellipseParams(C: [[number, number], [number, number]]) {
  const a = C[0][0];
  const b = C[0][1];
  const c = C[1][1];
  const t = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  const l1 = Math.max((a + c) / 2 + t, 0);
  const l2 = Math.max((a + c) / 2 - t, 0);
  return {
    rx: Math.sqrt(l1),
    ry: Math.sqrt(l2),
    ang: (0.5 * Math.atan2(2 * b, a - c) * 180) / Math.PI,
  };
}

export function planeScaleM(st: EncounterState): number {
  return Math.max(3 * st.sig_major_m, Math.hypot(st.m2[0], st.m2[1]), 60) * 1.18;
}

export function EncounterPlaneSvg({ state, hbrM = 20, width = 280, height = 220, className }: Props) {
  const scaleM = planeScaleM(state);
  const cx = width / 2;
  const cy = height / 2;
  const k = (Math.min(width, height) / 2 - 14) / scaleM;
  const el = ellipseParams(state.C2);
  const mx = cx + state.m2[0] * k;
  const my = cy - state.m2[1] * k;
  const tick = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((t) => t <= scaleM * 0.58) || 10;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label="2D encounter plane showing 1-sigma and 3-sigma uncertainty ellipses around predicted miss distance"
    >
      <rect width={width} height={height} rx={8} fill="#080C12" stroke="rgba(210,224,240,0.10)" />
      <line x1={0} y1={cy} x2={width} y2={cy} stroke="rgba(210,224,240,0.08)" />
      <line x1={cx} y1={0} x2={cx} y2={height} stroke="rgba(210,224,240,0.08)" />

      {/* 3-sigma and 1-sigma covariance ellipses */}
      <ellipse
        cx={mx}
        cy={my}
        rx={Math.max(el.rx * 3 * k, 2)}
        ry={Math.max(el.ry * 3 * k, 2)}
        transform={`rotate(${-el.ang} ${mx} ${my})`}
        fill="rgba(105, 216, 234, 0.08)"
        stroke="rgba(105, 216, 234, 0.45)"
        strokeWidth={1}
        strokeDasharray="3 2"
      />
      <ellipse
        cx={mx}
        cy={my}
        rx={Math.max(el.rx * k, 1.5)}
        ry={Math.max(el.ry * k, 1.5)}
        transform={`rotate(${-el.ang} ${mx} ${my})`}
        fill="rgba(105, 216, 234, 0.24)"
        stroke="#69D8EA"
        strokeWidth={1.1}
      />

      {/* Miss vector */}
      <line x1={cx} y1={cy} x2={mx} y2={my} stroke="#93A2B1" strokeDasharray="3 3" strokeWidth={1} />

      {/* 20 m combined hard-body collision zone */}
      <circle cx={cx} cy={cy} r={Math.max(hbrM * k, 2.6)} fill="rgba(255, 98, 106, 0.30)" stroke="#FF626A" strokeWidth={1.2} />
      <circle cx={mx} cy={my} r={2.8} fill="#F2F5F7" />

      {/* Clean non-overlapping pill label positioned above the HBR ring */}
      <g transform={`translate(${cx}, ${Math.max(24, cy - Math.max(hbrM * k, 3) - 18)})`}>
        <rect x={-30} y={-9} width={60} height={15} rx={3} fill="rgba(8,12,18,0.88)" stroke="rgba(255,98,106,0.4)" strokeWidth={0.8} />
        <text x={0} y={1.5} textAnchor="middle" fill="#FF626A" fontSize={9} fontFamily="var(--font-mono), monospace">
          {Math.round(hbrM)} m HBR
        </text>
      </g>

      {/* Scale bar */}
      <line x1={12} y1={height - 14} x2={12 + tick * k} y2={height - 14} stroke="#93A2B1" strokeWidth={1.5} />
      <text x={12} y={height - 20} fill="#93A2B1" fontSize={10} fontFamily="var(--font-mono), monospace">
        {tick >= 1000 ? `${tick / 1000} km` : `${tick} m`}
      </text>
      <text x={width - 10} y={16} textAnchor="end" fill="#5C6B7A" fontSize={9.5} fontFamily="var(--font-mono), monospace">
        ENCOUNTER PLANE
      </text>
    </svg>
  );
}
