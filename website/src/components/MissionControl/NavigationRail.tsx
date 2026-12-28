"use client";

import { Crosshair, Layers, Minus, Orbit, Plus, Radio, RotateCcw, Ruler } from "lucide-react";

interface Props {
  showOrbits: boolean;
  showSignal: boolean;
  showMeasure: boolean;
  showReticle: boolean;
  onToggleOrbits: () => void;
  onToggleSignal: () => void;
  onToggleMeasure: () => void;
  onToggleReticle: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}

export function NavigationRail({
  showOrbits,
  showSignal,
  showMeasure,
  showReticle,
  onToggleOrbits,
  onToggleSignal,
  onToggleMeasure,
  onToggleReticle,
  onZoomIn,
  onZoomOut,
  onReset,
}: Props) {
  const btnCls = (active: boolean) =>
    `flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-150 ${
      active
        ? "border-[#B7F34B]/55 bg-[#B7F34B]/14 text-[#B7F34B] shadow-[0_0_14px_rgba(183,243,75,0.22)]"
        : "border-[#303640]/80 bg-[#0D1117]/82 text-[#A0A7B1] hover:border-[#4B5564] hover:text-[#F5F7FA]"
    }`;

  return (
    <div className="absolute bottom-3 left-3 z-20 flex flex-row items-center gap-1.5 rounded-full border border-[#303640]/75 bg-[#0A0D12]/80 p-1 backdrop-blur-md sm:top-1/2 sm:bottom-auto sm:left-3.5 sm:-translate-y-1/2 sm:flex-col sm:gap-2 sm:p-1.5">
      <button type="button" onClick={onToggleOrbits} className={btnCls(showOrbits)} title="Toggle orbital paths" aria-label="Toggle orbital paths">
        <Orbit className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onToggleSignal} className={btnCls(showSignal)} title="Toggle RF downlink beam" aria-label="Toggle RF downlink beam">
        <Radio className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onToggleMeasure} className={btnCls(showMeasure)} title="Toggle measurement brackets" aria-label="Toggle measurement brackets">
        <Ruler className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onToggleReticle} className={btnCls(showReticle)} title="Toggle tracking reticle" aria-label="Toggle tracking reticle">
        <Crosshair className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onToggleOrbits} className={`hidden sm:flex ${btnCls(false)}`} title="Layers" aria-label="Layers">
        <Layers className="h-3.5 w-3.5" />
      </button>

      <div className="mx-0.5 h-4 w-px bg-[#303640] sm:mx-0 sm:my-0.5 sm:h-px sm:w-4" />

      <button type="button" onClick={onZoomIn} className={btnCls(false)} title="Zoom in" aria-label="Zoom in">
        <Plus className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onZoomOut} className={btnCls(false)} title="Zoom out" aria-label="Zoom out">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onReset} className={btnCls(false)} title="Reset camera" aria-label="Reset camera">
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
