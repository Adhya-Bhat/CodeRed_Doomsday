"use client";

import { useEffect, useRef, useState } from "react";
import { Crosshair, GripHorizontal, Maximize2, Minimize2, Play, X } from "lucide-react";
import { EncounterPlaneSvg } from "@/components/shared/EncounterPlaneSvg";
import { fmtM, fmtPc, fmtShapValue, fmtTimeUTC, isProtectedAsset } from "@/lib/utilities/format";
import type { ConjunctionEvent, EncounterState } from "@/types/sda";

interface Props {
  event: ConjunctionEvent;
  hbrM: number;
  pcAlert: number;
  showTruth: boolean;
  modelLabels?: { i?: string; j?: string };
  onClose: () => void;
  onFlyTo: () => void;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function lerpState(a: EncounterState, b: EncounterState, t: number): EncounterState {
  const lp = (p: number) => Math.log10(Math.max(p, 1e-20));
  const pc = Math.pow(10, lerp(lp(a.pc), lp(b.pc), t));
  return {
    pc: pc < 1.01e-20 ? 0 : pc,
    miss_m: lerp(a.miss_m, b.miss_m, t),
    sig_major_m: lerp(a.sig_major_m, b.sig_major_m, t),
    sig_minor_m: lerp(a.sig_minor_m, b.sig_minor_m, t),
    m2: [lerp(a.m2[0], b.m2[0], t), lerp(a.m2[1], b.m2[1], t)],
    C2: [
      [lerp(a.C2[0][0], b.C2[0][0], t), lerp(a.C2[0][1], b.C2[0][1], t)],
      [lerp(a.C2[1][0], b.C2[1][0], t), lerp(a.C2[1][1], b.C2[1][1], t)],
    ],
    mahalanobis: lerp(a.mahalanobis, b.mahalanobis, t),
  };
}

export function EncounterDrawer({
  event,
  hbrM,
  pcAlert,
  showTruth,
  modelLabels,
  onClose,
  onFlyTo,
}: Props) {
  const [displayState, setDisplayState] = useState<EncounterState>(event.after);
  const [replaying, setReplaying] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // Floating position & resizable dimensions — compact by default so the 3D globe stays clearly visible!
  const [size, setSize] = useState({ w: 360, h: 380 });
  const [pos, setPos] = useState({ x: 224, y: 120 });
  const dragRef = useRef<{ kind: "move" | "resize"; startX: number; startY: number; origX: number; origY: number; origW: number; origH: number } | null>(null);

  // Keep drawer anchored cleanly clear of the bottom Cesium clock dial & timeline!
  useEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const startW = vw < 768 ? Math.min(vw - 24, 340) : 372;
    const startH = Math.min(Math.max(360, vh - 250), 500);
    setSize({ w: startW, h: startH });
    setPos({
      x: vw < 1024 ? 12 : 218,
      y: vw < 1024 ? 76 : 120,
    });
  }, []);

  useEffect(() => {
    setDisplayState(event.after);
    setReplaying(false);
  }, [event]);

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.startX;
      const dy = ev.clientY - d.startY;
      if (d.kind === "move") {
        const nx = Math.max(8, Math.min(window.innerWidth - 180, d.origX + dx));
        const ny = Math.max(68, Math.min(window.innerHeight - 60, d.origY + dy));
        setPos({ x: nx, y: ny });
      } else {
        const nw = Math.max(270, Math.min(Math.min(720, window.innerWidth - d.origX - 12), d.origW + dx));
        const nh = Math.max(160, Math.min(window.innerHeight - d.origY - 12, d.origH + dy));
        setSize({ w: nw, h: nh });
        setExpanded(false);
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const beginDrag = (kind: "move" | "resize") => (ev: React.PointerEvent) => {
    ev.preventDefault();
    dragRef.current = {
      kind,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: pos.x,
      origY: pos.y,
      origW: size.w,
      origH: size.h,
    };
  };

  const toggleExpand = () => {
    if (expanded) {
      setSize({ w: 360, h: 390 });
      setExpanded(false);
    } else {
      const w = Math.min(580, window.innerWidth - 260);
      const h = Math.min(560, window.innerHeight - 150);
      setSize({ w: Math.max(360, w), h: Math.max(380, h) });
      setExpanded(true);
      setMinimized(false);
    }
  };

  const startReplay = () => {
    if (!event.tasked || replaying) return;
    setReplaying(true);
    setDisplayState(event.before);
    const t0 = performance.now();
    const duration = 2200;
    const step = (now: number) => {
      const u = Math.min(1, Math.max(0, (now - t0 - 350) / duration));
      const t = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      setDisplayState(lerpState(event.before, event.after, t));
      if (u < 1) requestAnimationFrame(step);
      else setReplaying(false);
    };
    requestAnimationFrame(step);
  };

  const statusTone =
    event.status === "ALERT"
      ? "border-[#FF626A]/45 bg-[#FF626A]/15 text-[#FF626A]"
      : event.status === "WATCH"
      ? "border-[#FFB454]/45 bg-[#FFB454]/15 text-[#FFB454]"
      : "border-[#C8F36B]/45 bg-[#C8F36B]/15 text-[#C8F36B]";

  const maxShap = Math.max(...(event.shap?.map((s) => Math.abs(s.shap)) || [1e-6]), 1e-6);
  const aiOnly = event.status === "ALERT" && event.after.pc < pcAlert;

  return (
    <div
      role="dialog"
      aria-label="Conjunction detail"
      style={{
        left: pos.x,
        top: pos.y,
        width: size.w,
        height: minimized ? "auto" : size.h,
      }}
      className="motion-modal-enter fixed z-50 flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#090E16]/80 shadow-2xl backdrop-blur-md"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={beginDrag("move")}
        className="flex cursor-grab items-center justify-between gap-2 border-b border-white/10 bg-[#0D131B]/75 px-3 py-2 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#5C6B7A]" />
          <span className={`font-mono-tech shrink-0 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${statusTone}`}>
            {event.status === "CLEAR" ? "CLEARED" : event.status}
          </span>
          <span className="truncate text-xs font-semibold text-[#F2F5F7]">
            <span className={isProtectedAsset(event.name_i) ? "text-[#FFB454]" : ""}>{event.name_i}</span>
            {" × "}
            <span className={isProtectedAsset(event.name_j) ? "text-[#FFB454]" : ""}>{event.name_j}</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
          <button
            onClick={() => setMinimized((m) => !m)}
            aria-label={minimized ? "Restore panel" : "Minimize panel"}
            title={minimized ? "Restore" : "Minimize"}
            className="rounded border border-white/10 p-1 text-[#93A2B1] hover:text-[#F2F5F7]"
          >
            <Minimize2 className="h-3 w-3" />
          </button>
          <button
            onClick={toggleExpand}
            aria-label={expanded ? "Shrink panel" : "Expand panel"}
            title={expanded ? "Compact" : "Expand"}
            className="rounded border border-white/10 p-1 text-[#93A2B1] hover:text-[#F2F5F7]"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            onClick={onClose}
            aria-label="Close detail drawer"
            className="rounded border border-white/10 p-1 text-[#93A2B1] hover:text-[#FF626A]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      {!minimized && (
        <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
          <div className="font-mono-tech flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-[#93A2B1]">
            <span>TCA {fmtTimeUTC(event.tca)} (+{event.hours_to_tca.toFixed(1)} h)</span>
            <span>{event.in_baseline_alerts ? "in baseline" : "missed by baseline"}</span>
            {showTruth && (
              <span className={event.truth.category === "COLLISION" ? "text-[#FF626A]" : event.truth.category === "NEAR-MISS" ? "text-[#FFB454]" : "text-[#C8F36B]"}>
                TRUTH: {event.truth.category} ({fmtM(event.truth.miss_m)})
              </span>
            )}
          </div>

          {modelLabels && (modelLabels.i || modelLabels.j) && (
            <div className="font-mono-tech flex flex-wrap gap-x-3 gap-y-0.5 rounded border border-white/10 bg-[#070A0F]/65 px-2.5 py-1.5 text-[10px] text-[#93A2B1]">
              {modelLabels.i && <span>3D {event.name_i}: <span className="text-[#C8F36B]">{modelLabels.i}</span></span>}
              {modelLabels.j && <span>3D {event.name_j}: <span className="text-[#69D8EA]">{modelLabels.j}</span></span>}
            </div>
          )}

          {/* Compact stats grid */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded border border-white/10 bg-[#070A0F]/70 p-2">
              <div className="text-[9.5px] text-[#93A2B1]">Collision Pc</div>
              <div className="font-mono-tech text-sm font-semibold text-[#F2F5F7]">{fmtPc(displayState.pc)}</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/70 p-2">
              <div className="text-[9.5px] text-[#93A2B1]">Predicted miss</div>
              <div className="font-mono-tech text-sm font-semibold text-[#F2F5F7]">{fmtM(displayState.miss_m)}</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/70 p-2">
              <div className="text-[9.5px] text-[#93A2B1]">1σ major axis</div>
              <div className="font-mono-tech text-sm font-semibold text-[#69D8EA]">{fmtM(displayState.sig_major_m)}</div>
            </div>
            <div className="rounded border border-white/10 bg-[#070A0F]/70 p-2">
              <div className="text-[9.5px] text-[#93A2B1]">Rel. speed</div>
              <div className="font-mono-tech text-sm font-semibold text-[#F2F5F7]">{event.rel_speed_kms.toFixed(1)} km/s</div>
            </div>
          </div>

          <EncounterPlaneSvg state={displayState} hbrM={hbrM} width={320} height={165} className="w-full" />

          <div className="rounded border border-white/10 bg-[#070A0F]/65 p-2.5 text-[11px] text-[#CBD5E1]">
            <strong className="text-[#F2F5F7]">
              {aiOnly
                ? "AI-flagged: low Pc, pattern matches risky passes."
                : event.status === "ALERT"
                ? "Action recommended: plan avoidance burn."
                : event.status === "WATCH"
                ? "Keep watching with next sensor passes."
                : "Cleared after screening / LiDAR refinement."}
            </strong>
            {event.ai_prob != null && (
              <div className="font-mono-tech mt-0.5 text-[10px] text-[#93A2B1]">
                XGBoost threat: <span className="text-[#C8F36B]">{(event.ai_prob * 100).toFixed(1)}%</span>
              </div>
            )}
          </div>

          {(event.tasked || event.lidar.length > 0) && (
            <div className="rounded border border-[#69D8EA]/25 bg-[#69D8EA]/5 p-2.5 text-[11px]">
              <div className="font-mono-tech mb-1 text-[9.5px] tracking-[0.1em] text-[#69D8EA]">
                CLOSED-LOOP LIDAR TASKING
              </div>
              {event.lidar.map((l, idx) => (
                <div key={`${l.object}-${idx}`} className="font-mono-tech text-[10px] text-[#CBD5E1]">
                  {l.status === "tasked"
                    ? `● ${l.object}: ${l.n} returns (${l.site})`
                    : `○ ${l.object}: ${l.status}`}
                </div>
              ))}
              {event.tasked && (
                <button
                  onClick={startReplay}
                  disabled={replaying}
                  className="mt-2 inline-flex items-center gap-1.5 rounded bg-[#C8F36B] px-2.5 py-1 text-[10.5px] font-semibold text-[#070A0F] disabled:opacity-50"
                >
                  <Play className="h-3 w-3" /> {replaying ? "Replaying…" : "Replay before → after"}
                </button>
              )}
            </div>
          )}

          {event.shap && event.shap.length > 0 && (
            <div>
              <div className="font-mono-tech mb-1.5 text-[9.5px] tracking-[0.1em] text-[#93A2B1]">
                SHAP RISK DRIVERS
              </div>
              <div className="space-y-1">
                {event.shap.map((s) => {
                  const pct = (Math.abs(s.shap) / maxShap) * 48;
                  const posBar = s.shap > 0;
                  return (
                    <div key={s.feature} className="grid grid-cols-[120px_1fr_58px] items-center gap-1.5 text-[10px]">
                      <span className="truncate text-[#CBD5E1]" title={s.label}>{s.label}</span>
                      <div className="relative h-1.5 rounded bg-white/10">
                        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/25" />
                        <div
                          className="absolute top-0 bottom-0 rounded"
                          style={{
                            left: posBar ? "50%" : `${50 - pct}%`,
                            width: `${pct}%`,
                            background: posBar ? "#FF626A" : "#69D8EA",
                          }}
                        />
                      </div>
                      <span className="font-mono-tech text-right text-[9.5px] text-[#93A2B1]">
                        {fmtShapValue(s.feature, s.value)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              onClick={onFlyTo}
              className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-[#F2F5F7] hover:border-[#C8F36B]/50 hover:text-[#C8F36B]"
            >
              <Crosshair className="h-3 w-3" /> Focus on globe
            </button>
          </div>
        </div>
      )}

      {/* Corner Resize Grip */}
      {!minimized && (
        <div
          onPointerDown={beginDrag("resize")}
          title="Drag to resize"
          aria-label="Resize panel"
          className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize"
          style={{
            background: "linear-gradient(135deg, transparent 50%, rgba(200,243,107,0.55) 50%, rgba(200,243,107,0.55) 65%, transparent 65%, transparent 80%, rgba(200,243,107,0.85) 80%)",
          }}
        />
      )}
    </div>
  );
}
