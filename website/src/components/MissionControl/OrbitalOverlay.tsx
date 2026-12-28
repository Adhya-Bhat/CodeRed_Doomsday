"use client";

import type { SatelliteProfile } from "./aphelionData";

interface Props {
  satellite: SatelliteProfile;
  showOrbits: boolean;
  showReticle: boolean;
  showMeasure: boolean;
}

export function OrbitalOverlay({ satellite, showOrbits, showReticle, showMeasure }: Props) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      viewBox="0 0 800 640"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Subtle precision frame brackets (hidden on tiny screens for clarity) */}
      {showMeasure && (
        <g stroke="rgba(245,247,250,0.2)" strokeWidth="1" fill="none" className="hidden sm:block">
          <path d="M 38 96 L 38 82 L 52 82" />
          <path d="M 762 96 L 762 82 L 748 82" />
          <path d="M 38 560 L 38 574 L 52 574" />
          <path d="M 762 560 L 762 574 L 748 574" />
        </g>
      )}

      {/* Subtle projected ground-track & orbital vectors */}
      {showOrbits && (
        <g fill="none">
          <path
            d="M -20 495 Q 340 275 820 365"
            stroke="rgba(114,183,255,0.28)"
            strokeWidth="1.1"
            strokeDasharray="4 6"
          />
          <path
            d="M 10 535 Q 380 315 830 435"
            stroke="rgba(183,243,75,0.34)"
            strokeWidth="1.1"
          />
          {/* Target horizon marker with dark pill backing */}
          <g transform="translate(192, 446)">
            <circle r="3.4" fill="#B7F34B" />
            <circle r="9.5" stroke="rgba(183,243,75,0.5)" strokeWidth="1" />
            <line x1="11" y1="-6" x2="36" y2="-20" stroke="rgba(245,247,250,0.45)" strokeWidth="0.9" />
            <rect x="38" y="-31" width="94" height="17" rx="4" fill="rgba(5,6,9,0.78)" stroke="rgba(48,54,64,0.8)" strokeWidth="0.8" />
            <text
              x="46"
              y="-19.5"
              fill="#F5F7FA"
              fontSize="8.8"
              fontFamily="var(--font-aphelion-mono)"
              letterSpacing="0.8"
            >
              {satellite.station.toUpperCase()} GS
            </text>
          </g>
        </g>
      )}

      {/* Center tracking reticle */}
      {showReticle && (
        <g transform="translate(408, 250)" stroke="rgba(183,243,75,0.4)" strokeWidth="1" fill="none">
          <circle r="48" strokeDasharray="3 8" opacity="0.55" />
          <line x1="-62" y1="0" x2="-38" y2="0" />
          <line x1="38" y1="0" x2="62" y2="0" />
          <line x1="0" y1="-62" x2="0" y2="-38" />
          <line x1="0" y1="38" x2="0" y2="62" />
        </g>
      )}
    </svg>
  );
}
