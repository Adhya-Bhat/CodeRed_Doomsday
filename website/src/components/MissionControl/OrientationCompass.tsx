"use client";

interface Props {
  yawDeg: number;
  altitudeKm: number;
}

export function OrientationCompass({ yawDeg, altitudeKm }: Props) {
  const heading = Math.round(((yawDeg % 360) + 360) % 360);

  return (
    <div className="absolute right-4 bottom-4 z-20 hidden items-center gap-3 rounded-[16px] border border-[#303640]/85 bg-[#0C1016]/84 px-3 py-2.5 backdrop-blur-md sm:flex">
      <svg viewBox="0 0 64 64" className="h-12 w-12 shrink-0" aria-label={`Heading ${heading} degrees`}>
        <circle cx="32" cy="32" r="28" fill="none" stroke="#303640" strokeWidth="1" />
        <circle cx="32" cy="32" r="19" fill="none" stroke="#222832" strokeWidth="1" strokeDasharray="2 3" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * 30 * Math.PI) / 180;
          const x1 = Number((32 + Math.cos(a) * 24).toFixed(2));
          const y1 = Number((32 + Math.sin(a) * 24).toFixed(2));
          const x2 = Number((32 + Math.cos(a) * 28).toFixed(2));
          const y2 = Number((32 + Math.sin(a) * 28).toFixed(2));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i % 3 === 0 ? "#A0A7B1" : "#404854"} strokeWidth="1" />;
        })}
        <g transform={`rotate(${heading} 32 32)`}>
          <polygon points="32,8 36,32 32,28 28,32" fill="#B7F34B" />
          <polygon points="32,56 35,32 32,36 29,32" fill="#3C4654" />
        </g>
        <circle cx="32" cy="32" r="2.2" fill="#F5F7FA" />
      </svg>
      <div className="aphelion-mono text-[10px] leading-relaxed">
        <div className="text-[#6F7884]">ATTITUDE</div>
        <div className="text-[13px] text-[#F5F7FA]">{String(heading).padStart(3, "0")}°</div>
        <div className="text-[#72B7FF]">{altitudeKm} km LEO</div>
      </div>
    </div>
  );
}
