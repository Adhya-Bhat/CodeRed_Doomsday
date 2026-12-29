"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Eye,
  Flame,
  Info,
  Layers,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { SiteHeader } from "@/components/navigation/SiteHeader";
import { CesiumMissionGlobe, type LayerState } from "@/components/globe/CesiumMissionGlobe";
import { EncounterDrawer } from "@/components/alerts/EncounterDrawer";
import { BenchmarkCharts } from "@/components/benchmarks/BenchmarkCharts";
import { loadSdaBundle, runLiveAnomalyDemo, type AnomalySnapshotFallback } from "@/lib/api/sda-data";
import { fmtM, fmtPc, fmtShortTime, fmtTimeUTC, isProtectedAsset } from "@/lib/utilities/format";
import type { AnomalyDemoResult, ConjunctionEvent, LoadedSdaBundle } from "@/types/sda";

type RightTab = "alerts" | "baseline" | "anomaly" | "bench" | "scenario";
type AlertFilter = "actionable" | "ALERT" | "tasked" | "protected" | "all";

export default function MissionControlPage() {
  const [bundle, setBundle] = useState<LoadedSdaBundle | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [tab, setTab] = useState<RightTab>("alerts");
  const [filter, setFilter] = useState<AlertFilter>("actionable");
  const [query, setQuery] = useState("");
  const [showTruth, setShowTruth] = useState(false);
  const [selected, setSelected] = useState<ConjunctionEvent | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [globeStatus, setGlobeStatus] = useState<{ cesiumSource: string; loaded: boolean }>({
    cesiumSource: "loading",
    loaded: false,
  });
  const [layers, setLayers] = useState<LayerState>({
    satellites: true,
    debris: true,
    rocketBodies: true,
    stations: true,
    orbits: true,
    models3d: true,
  });
  const [modelLabels, setModelLabels] = useState<{ i?: string; j?: string }>({});
  const [rightWidth, setRightWidth] = useState(356);
  const resizingRightRef = useRef<{ startX: number; origW: number } | null>(null);

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const r = resizingRightRef.current;
      if (!r) return;
      const nw = Math.max(270, Math.min(560, r.origW - (ev.clientX - r.startX)));
      setRightWidth(nw);
    };
    const onUp = () => {
      resizingRightRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  // Anomalies state
  const [dv, setDv] = useState(0.5);
  const [direction, setDirection] = useState<"along" | "cross" | "radial">("along");
  const [anBusy, setAnBusy] = useState(false);
  const [anMsg, setAnMsg] = useState<string | null>(null);
  const [anRes, setAnRes] = useState<AnomalyDemoResult | null>(null);
  const [anFallback, setAnFallback] = useState<AnomalySnapshotFallback | null>(null);

  useEffect(() => {
    loadSdaBundle()
      .then(setBundle)
      .catch((e) => setLoadErr(e instanceof Error ? e.message : "Failed to load scenario data."));
  }, []);

  const handleGlobeStatus = useCallback((s: { cesiumSource: string; loaded: boolean }) => {
    setGlobeStatus(s);
  }, []);

  const filteredEvents = useMemo(() => {
    if (!bundle) return [];
    const q = query.trim().toLowerCase();
    return bundle.events.filter((e) => {
      const okFilter =
        filter === "all"
          ? true
          : filter === "actionable"
          ? e.status !== "CLEAR"
          : filter === "ALERT"
          ? e.status === "ALERT"
          : filter === "tasked"
          ? e.tasked
          : e.protected;
      if (!okFilter) return false;
      if (!q) return true;
      return `${e.name_i} ${e.name_j} ${e.type_i} ${e.type_j}`.toLowerCase().includes(q);
    });
  }, [bundle, filter, query]);

  const handleRunAnomaly = async () => {
    setAnBusy(true);
    setAnMsg(null);
    setAnRes(null);
    setAnFallback(null);
    const out = await runLiveAnomalyDemo(dv, direction);
    if (out.live) {
      setAnRes(out.result);
    } else if ("fallback" in out) {
      setAnFallback(out.fallback);
    } else {
      setAnMsg(out.reason);
    }
    setAnBusy(false);
  };

  const scores = bundle?.meta.scores;
  const fullScore = scores?.full ?? scores?.fusion_pc_lidar;
  const faCut =
    scores && fullScore && scores.baseline.false_alerts > 0
      ? Math.round(100 * (1 - fullScore.false_alerts / scores.baseline.false_alerts))
      : 0;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#05070B] text-[#F2F5F7]">
      <SiteHeader />

      {/* Main Mission Control Grid — resizable right panel */}
      <div className="mt-16 grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[204px_1fr_auto] lg:grid-rows-[minmax(0,1fr)]">
        {/* LEFT LAYER CONTROL RAIL */}
        <aside className="hairline-r hidden min-h-0 flex-col justify-between overflow-y-auto bg-[#070A0F] p-4 lg:flex">
          <div className="space-y-5">
            <div>
              <div className="font-mono-tech mb-2.5 flex items-center gap-1.5 text-[10px] tracking-[0.12em] text-[#93A2B1]">
                <Layers className="h-3 w-3 text-[#C8F36B]" /> GLOBE LAYERS
              </div>
              <div className="space-y-1.5 text-xs">
                {(
                  [
                    ["satellites", "Satellites & IND-*", "#5AAAFF"],
                    ["debris", "Debris (3D GLB)", "#AAAAAA"],
                    ["rocketBodies", "Rocket stages", "#C8A078"],
                    ["stations", "Indian stations", "#50DC78"],
                    ["orbits", "Orbit paths", "#69D8EA"],
                    ["models3d", "3D GLB meshes", "#C8F36B"],
                  ] as const
                ).map(([key, label, dot]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between rounded border border-transparent px-2 py-1.5 transition-colors hover:border-white/10 hover:bg-white/[0.03]"
                  >
                    <span className="flex items-center gap-2 text-[#CBD5E1]">
                      <span className="h-2 w-2 rounded-full" style={{ background: dot }} />
                      {label}
                    </span>
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="accent-[#C8F36B]"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="hairline-t pt-4">
              <div className="font-mono-tech mb-2 text-[10px] tracking-[0.12em] text-[#93A2B1]">
                CAMERA & MODE
              </div>
              <button
                onClick={() => {
                  setSelected(null);
                  setResetSignal((n) => n + 1);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-[#F2F5F7] transition-colors hover:border-[#C8F36B]/40 hover:text-[#C8F36B]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset India View
              </button>
            </div>
          </div>

          {/* System Health footer */}
          <div className="hairline-t pt-3 text-[10px]">
            <div className="font-mono-tech flex items-center gap-1.5 text-[#C8F36B]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C8F36B]" />
              {bundle?.mode === "live-api" ? "LIVE API" : "VERIFIED SNAPSHOT"}
            </div>
            <div className="mt-1 text-[#5C6B7A]">{globeStatus.cesiumSource}</div>
            {bundle && (
              <div className="font-mono-tech mt-1 text-[#5C6B7A]">
                {fmtTimeUTC(bundle.meta.t_now).slice(0, 16)}Z
              </div>
            )}
          </div>
        </aside>

        {/* CENTER CESIUM GLOBE + KPI STRIP */}
        <section className="relative flex min-h-0 flex-col overflow-hidden">
          {bundle && fullScore && (
            <div className="hairline-b z-10 grid grid-cols-3 gap-2 bg-[#070A0F]/90 px-4 py-2 sm:grid-cols-5">
              <div>
                <div className="font-mono-tech text-sm font-semibold">{bundle.meta.n_objects.toLocaleString()}</div>
                <div className="text-[10px] text-[#93A2B1]">Tracked</div>
              </div>
              <div>
                <div className="font-mono-tech text-sm font-semibold text-[#FF626A]">{scores!.baseline.alerts}</div>
                <div className="text-[10px] text-[#93A2B1]">Baseline / 24h</div>
              </div>
              <div>
                <div className="font-mono-tech text-sm font-semibold text-[#C8F36B]">{fullScore.alerts}</div>
                <div className="text-[10px] text-[#93A2B1]">Our alerts / 24h</div>
              </div>
              <div className="hidden sm:block">
                <div className="font-mono-tech text-sm font-semibold text-[#C8F36B]">{faCut}%</div>
                <div className="text-[10px] text-[#93A2B1]">False alerts cut</div>
              </div>
              <div className="hidden sm:block">
                <div className="font-mono-tech text-sm font-semibold text-[#F2F5F7]">
                  {fullScore.collisions_caught}/{fullScore.collisions}
                </div>
                <div className="text-[10px] text-[#93A2B1]">Collisions caught</div>
              </div>
            </div>
          )}

          <div className="relative min-h-0 flex-1">
            <CesiumMissionGlobe
              selectedEvent={selected}
              events={bundle?.events || []}
              layers={layers}
              resetSignal={resetSignal}
              onSelectEvent={(ev) => setSelected(ev)}
              onModelLabels={setModelLabels}
              onStatusChange={handleGlobeStatus}
            />
          </div>
        </section>

        {/* RIGHT INTELLIGENCE PANEL (Resizable on desktop, full width on mobile!) */}
        <aside
          style={{ ["--right-w" as string]: `${rightWidth}px` }}
          className="hairline-l relative flex min-h-0 w-full flex-col overflow-hidden bg-[#070A0F] lg:w-[var(--right-w)]"
        >
          <div
            onPointerDown={(e) => {
              e.preventDefault();
              resizingRightRef.current = { startX: e.clientX, origW: rightWidth };
            }}
            title="Drag to resize panel"
            className="hidden cursor-col-resize bg-transparent transition-colors hover:bg-[#C8F36B]/50 lg:absolute lg:top-0 lg:bottom-0 lg:left-0 lg:z-20 lg:block lg:w-1.5"
          />
          <nav className="hairline-b relative grid grid-cols-5 text-[11px]" role="tablist">
            {/* Sliding active underline indicator */}
            <span
              aria-hidden="true"
              style={{
                transform: `translateX(${["alerts", "baseline", "anomaly", "bench", "scenario"].indexOf(tab) * 100}%)`,
                transitionTimingFunction: "var(--ease-smooth-out)",
              }}
              className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-1/5 bg-[#C8F36B] transition-transform duration-[250ms]"
            />
            {(
              [
                ["alerts", "Alerts", ShieldAlert],
                ["baseline", "TLE", Eye],
                ["anomaly", "Burns", Flame],
                ["bench", "Bench", BarChart3],
                ["scenario", "Info", Info],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex flex-col items-center gap-1 px-1 py-2.5 ${
                  tab === id ? "text-[#C8F36B]" : "text-[#93A2B1] hover:text-[#F2F5F7]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {loadErr && (
              <div className="rounded border border-[#FF626A]/40 bg-[#FF626A]/10 p-3 text-xs text-[#FF626A]">
                {loadErr}
              </div>
            )}
            {!bundle && !loadErr && (
              <div className="font-mono-tech py-10 text-center text-xs text-[#93A2B1]">Loading scenario data…</div>
            )}

            {/* TAB: ALERTS */}
            {bundle && tab === "alerts" && (
              <div key="tab-alerts" className="motion-tab-panel space-y-3">
                <div className="relative">
                  <Search className="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#5C6B7A]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search object (e.g. IND-EO-07)…"
                    className="w-full rounded border border-white/10 bg-[#0D131B] py-1.5 pr-3 pl-8 text-xs text-[#F2F5F7] outline-none focus:border-[#C8F36B]/50"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["actionable", "Alerts + watch"],
                      ["ALERT", "Alerts"],
                      ["tasked", "LiDAR-tasked"],
                      ["protected", "IND-*"],
                      ["all", "All"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setFilter(id)}
                      className={`rounded border px-2 py-1 text-[10px] transition-colors ${
                        filter === id
                          ? "border-[#C8F36B]/50 bg-[#C8F36B]/15 text-[#C8F36B]"
                          : "border-white/10 text-[#93A2B1] hover:text-[#F2F5F7]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#93A2B1]">
                  Screened <span className="font-mono-tech text-[#F2F5F7]">{bundle.meta.n_screened_fused}</span>{" "}
                  passes · LiDAR re-observed{" "}
                  <span className="font-mono-tech text-[#69D8EA]">{bundle.meta.n_tasked}</span> objects.
                </p>
                <div className="space-y-1.5">
                  {filteredEvents.map((e) => {
                    const isSel = selected?.id === e.id;
                    const badge =
                      e.status === "ALERT"
                        ? "bg-[#FF626A]/15 text-[#FF626A] border-[#FF626A]/35"
                        : e.status === "WATCH"
                        ? "bg-[#FFB454]/15 text-[#FFB454] border-[#FFB454]/35"
                        : "bg-[#C8F36B]/10 text-[#C8F36B] border-[#C8F36B]/30";
                    return (
                      <button
                        key={e.id}
                        onClick={() => setSelected(e)}
                        className={`motion-card-lift w-full rounded-lg border p-3 text-left ${
                          isSel
                            ? "border-[#C8F36B]/60 bg-[#141D27]"
                            : "border-white/10 bg-[#0D131B]/80 hover:border-white/25 hover:bg-[#111923]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-mono-tech rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${badge}`}>
                            {e.status === "CLEAR" ? "CLEARED" : e.status}
                          </span>
                          <span className="font-mono-tech text-[11px] text-[#F2F5F7]">
                            {e.status === "ALERT" && e.after.pc < bundle.meta.cfg.pc_alert && e.ai_prob != null
                              ? `ML ${(e.ai_prob * 100).toFixed(0)}%`
                              : `Pc ${fmtPc(e.after.pc)}`}
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-medium text-[#F2F5F7]">
                          <span className={isProtectedAsset(e.name_i) ? "text-[#FFB454]" : ""}>{e.name_i}</span>
                          {" × "}
                          <span className={isProtectedAsset(e.name_j) ? "text-[#FFB454]" : ""}>{e.name_j}</span>
                        </div>
                        <div className="font-mono-tech mt-1 text-[10px] text-[#93A2B1]">
                          {fmtShortTime(e.tca)} · miss {fmtM(e.after.miss_m)} · σ {fmtM(e.after.sig_major_m)}
                          {e.tasked ? " · LiDAR" : ""}
                        </div>
                        {showTruth && (
                          <div
                            className={`font-mono-tech mt-1 text-[10px] ${
                              e.truth.category === "COLLISION"
                                ? "text-[#FF626A]"
                                : e.truth.category === "NEAR-MISS"
                                ? "text-[#FFB454]"
                                : "text-[#C8F36B]"
                            }`}
                          >
                            Truth: {e.truth.category} ({fmtM(e.truth.miss_m)})
                          </div>
                        )}
                      </button>
                    );
                  })}
                  {filteredEvents.length === 0 && (
                    <div className="py-6 text-center text-xs text-[#5C6B7A]">No matching events.</div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: BASELINE */}
            {bundle && tab === "baseline" && (
              <div key="tab-baseline" className="motion-tab-panel space-y-2.5">
                <p className="text-xs leading-relaxed text-[#93A2B1]">
                  Catalogue-only rule (TLE propagated with no new observations, alert if miss &lt; 5 km):{" "}
                  <strong className="text-[#FF626A]">{bundle.meta.scores.baseline.alerts}</strong> alerts
                  {showTruth ? ` (${bundle.meta.scores.baseline.false_alerts} false alarms).` : "."}
                </p>
                <div className="space-y-1.5">
                  {bundle.baseline.map((b, idx) => (
                    <div key={`${b.name_i}-${b.name_j}-${idx}`} className="rounded border border-white/10 bg-[#0D131B]/70 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#F2F5F7]">
                          {b.name_i} × {b.name_j}
                        </span>
                        <span className="font-mono-tech text-[11px] text-[#93A2B1]">{b.miss_km.toFixed(2)} km</span>
                      </div>
                      <div className="font-mono-tech mt-0.5 text-[10px] text-[#5C6B7A]">
                        {fmtShortTime(b.tca)}
                        {showTruth && (
                          <span className={`ml-2 ${b.truth.category === "SAFE" ? "text-[#C8F36B]" : "text-[#FF626A]"}`}>
                            · {b.truth.category} ({fmtM(b.truth.miss_m)})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: ANOMALIES */}
            {bundle && tab === "anomaly" && (
              <div key="tab-anomaly" className="motion-tab-panel space-y-4">
                <p className="text-xs leading-relaxed text-[#93A2B1]">
                  Detects unannounced engine burns using EKF Normalized Innovation Squared (NIS &gt; 4.0).
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-[#93A2B1]">
                    Burn size
                    <select
                      value={dv}
                      onChange={(e) => setDv(Number(e.target.value))}
                      className="mt-1 w-full rounded border border-white/10 bg-[#0D131B] px-2 py-1.5 text-xs text-[#F2F5F7]"
                    >
                      <option value={0.1}>0.1 m/s</option>
                      <option value={0.5}>0.5 m/s</option>
                      <option value={1}>1.0 m/s</option>
                      <option value={0}>No burn (control)</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-[#93A2B1]">
                    Direction
                    <select
                      value={direction}
                      onChange={(e) => setDirection(e.target.value as "along" | "cross" | "radial")}
                      className="mt-1 w-full rounded border border-white/10 bg-[#0D131B] px-2 py-1.5 text-xs text-[#F2F5F7]"
                    >
                      <option value="along">Forward (Along track)</option>
                      <option value="cross">Sideways (Cross track)</option>
                      <option value="radial">Up-Down (Radial)</option>
                    </select>
                  </label>
                </div>
                <button
                  onClick={handleRunAnomaly}
                  disabled={anBusy}
                  className="btn-cta-lift w-full rounded bg-[#C8F36B] py-2 text-xs font-semibold text-[#070A0F] hover:opacity-95 disabled:opacity-50"
                >
                  {anBusy ? "Simulating 60 objects…" : "Inject manoeuvre"}
                </button>
                {anMsg && (
                  <div className="rounded border border-[#FFB454]/30 bg-[#FFB454]/10 p-3 text-[11px] text-[#FFB454]">
                    {anMsg}
                  </div>
                )}
                {anRes && (
                  <div className="rounded-lg border border-[#C8F36B]/35 bg-[#0D131B] p-3 text-xs">
                    <div className="font-mono-tech mb-1 text-[9.5px] tracking-[0.1em] text-[#C8F36B]">
                      LIVE PYTHON EKF · SEED {anRes.seed}
                    </div>
                    <div className="font-semibold text-[#F2F5F7]">
                      {anRes.detected
                        ? `${anRes.name} flagged ${anRes.delay_h?.toFixed(1)} h after burn`
                        : anRes.dv === 0
                        ? "No burn, no flag (control passed)"
                        : `${anRes.name} not flagged within 12 h`}
                    </div>
                    <div className="font-mono-tech mt-1 text-[10.5px] text-[#93A2B1]">
                      False flags: {anRes.false_flags} · Error {Math.round(anRes.err_before_m)} m →{" "}
                      {Math.round(anRes.err_end_m)} m
                    </div>
                    {anRes.series?.length > 1 && (() => {
                      const pairs = anRes.series
                        .map((pt) => {
                          if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])] as [number, number];
                          const [a, b] = String(pt).trim().split(/\s+/);
                          return [Number(a), Number(b)] as [number, number];
                        })
                        .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
                      if (pairs.length < 2) return null;
                      const xs = pairs.map((p) => p[0]);
                      const ys = pairs.map((p) => p[1]);
                      const minX = Math.min(...xs);
                      const maxX = Math.max(...xs, minX + 1);
                      const maxY = Math.max(anRes.threshold * 1.4, ...ys, 5);
                      const W = 260;
                      const H = 64;
                      const pts = pairs
                        .map(([x, y]) => {
                          const px = ((x - minX) / (maxX - minX)) * W;
                          const py = H - (Math.min(y, maxY) / maxY) * H;
                          return `${px.toFixed(1)},${py.toFixed(1)}`;
                        })
                        .join(" ");
                      const thrY = H - (anRes.threshold / maxY) * H;
                      return (
                        <div className="mt-2.5">
                          <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full rounded bg-[#070A0F]/80 p-1">
                            <line x1={0} y1={thrY} x2={W} y2={thrY} stroke="#FF626A" strokeDasharray="3 3" strokeWidth={1} />
                            <polyline points={pts} fill="none" stroke="#69D8EA" strokeWidth={1.6} />
                          </svg>
                          <div className="mt-1 flex justify-between font-mono-tech text-[9px] text-[#5C6B7A]">
                            <span>{minX.toFixed(1)} h</span>
                            <span className="text-[#FF626A]">thr = {anRes.threshold.toFixed(1)}</span>
                            <span>{maxX.toFixed(1)} h</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
                {anFallback && (
                  <div className="rounded-lg border border-[#69D8EA]/35 bg-[#0D131B] p-3 text-xs">
                    <div className="font-mono-tech mb-1 text-[9.5px] tracking-[0.1em] text-[#69D8EA]">
                      VERIFIED 162-BURN BENCHMARK
                    </div>
                    <div className="font-semibold text-[#F2F5F7]">
                      {anFallback.dv === 0
                        ? `Control: ${anFallback.false_flags} false flags in ${anFallback.object_days.toLocaleString()} object-days`
                        : anFallback.row
                        ? `${anFallback.dv} m/s ${anFallback.direction}: ${anFallback.row.detected}/${anFallback.row.burns} caught (${
                            anFallback.row.median_delay_h == null
                              ? "missed"
                              : `median ${anFallback.row.median_delay_h.toFixed(1)} h`
                          })`
                        : `No precomputed row for ${anFallback.dv} m/s ${anFallback.direction}`}
                    </div>
                    <div className="mt-1 text-[10.5px] leading-relaxed text-[#93A2B1]">
                      Measured offline with window {anFallback.window}, NIS &gt; {anFallback.threshold.toFixed(1)} (start{" "}
                      <code className="text-[#CBD5E1]">python server.py</code> for a fresh 60-object EKF run).
                    </div>
                  </div>
                )}
                {bundle.anomaly && (
                  <div>
                    <div className="font-mono-tech mb-2 text-[10px] tracking-[0.1em] text-[#93A2B1]">
                      MEASURED OVER 162 SIMULATED BURNS
                    </div>
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="hairline-b text-left text-[#5C6B7A]">
                          <th className="py-1.5">Burn</th>
                          <th>Dir</th>
                          <th>Caught</th>
                          <th className="text-right">Delay</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono-tech">
                        {bundle.anomaly.rows.map((r) => {
                          const dirLabel =
                            r.direction === "along"
                              ? "Forward"
                              : r.direction === "cross"
                              ? "Sideways"
                              : r.direction === "radial"
                              ? "Up-Down"
                              : r.direction;
                          return (
                            <tr key={`${r.dv}-${r.direction}`} className="hairline-b">
                              <td className="py-1.5">{r.dv} m/s</td>
                              <td className="text-[#93A2B1]">{dirLabel}</td>
                              <td>{r.detected}/{r.burns}</td>
                              <td className="text-right text-[#93A2B1]">
                                {r.median_delay_h == null ? "—" : `${r.median_delay_h.toFixed(1)} h`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <p className="mt-2 text-[11px] text-[#5C6B7A]">
                      False flags: {bundle.anomaly.false_flags} in {bundle.anomaly.object_days} object-days.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB: BENCHMARKS */}
            {bundle && tab === "bench" && (
              <div key="tab-bench" className="motion-tab-panel space-y-4">
                <BenchmarkCharts compact benchmark={bundle.benchmark} esa={bundle.esa} anomaly={bundle.anomaly} />
              </div>
            )}

            {/* TAB: SCENARIO */}
            {bundle && tab === "scenario" && fullScore && (
              <div key="tab-scenario" className="motion-tab-panel space-y-4 text-xs">
                {/* Explanation card for top-strip "99% False alerts cut" KPI */}
                <div className="rounded-lg border border-[#C8F36B]/30 bg-[#0D131B] p-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="font-mono-tech text-[10px] tracking-[0.1em] text-[#C8F36B]">
                      HOW &ldquo;{faCut}% FALSE ALERTS CUT&rdquo; IS CALCULATED
                    </div>
                    <span className="font-mono-tech text-sm font-semibold text-[#C8F36B]">{faCut}%</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#CBD5E1]">
                    In this 24 h scenario (seed {bundle.meta.seed}), a <strong className="text-[#F2F5F7]">false alert</strong>{" "}
                    is a warning whose true miss distance is <span className="font-mono-tech">≥ 200 m</span> (safe pass).
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-tech text-[10.5px]">
                    <div className="rounded border border-[#FF626A]/25 bg-[#070A0F]/80 p-2">
                      <div className="whitespace-nowrap text-[10px] text-[#93A2B1]">Baseline (TLE)</div>
                      <div className="mt-0.5 text-sm font-semibold text-[#FF626A]">
                        {bundle.meta.scores.baseline.false_alerts} false
                      </div>
                      <div className="whitespace-nowrap text-[9.5px] text-[#5C6B7A]">
                        {bundle.meta.scores.baseline.alerts} alerts · {bundle.meta.scores.baseline.collisions_caught}/
                        {bundle.meta.scores.baseline.collisions} col.
                      </div>
                    </div>
                    <div className="rounded border border-[#C8F36B]/25 bg-[#070A0F]/80 p-2">
                      <div className="whitespace-nowrap text-[10px] text-[#93A2B1]">Our Full System</div>
                      <div className="mt-0.5 text-sm font-semibold text-[#C8F36B]">
                        {fullScore.false_alerts} false
                      </div>
                      <div className="whitespace-nowrap text-[9.5px] text-[#5C6B7A]">
                        {fullScore.alerts} alerts · {fullScore.collisions_caught}/{fullScore.collisions} col.
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-tech mt-2 rounded border border-white/10 bg-[#070A0F]/80 px-2.5 py-1.5 text-[10.5px] text-[#CBD5E1]">
                    ({bundle.meta.scores.baseline.false_alerts} − {fullScore.false_alerts}) /{" "}
                    {bundle.meta.scores.baseline.false_alerts} ={" "}
                    <span className="font-semibold text-[#C8F36B]">
                      {(
                        ((bundle.meta.scores.baseline.false_alerts - fullScore.false_alerts) /
                          Math.max(bundle.meta.scores.baseline.false_alerts, 1)) *
                        100
                      ).toFixed(1)}
                      %
                    </span>{" "}
                    <span className="text-[#5C6B7A]">(rounded to {faCut}%)</span>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[10.5px] leading-relaxed text-[#93A2B1]">
                    <li>
                      <span className="text-[#C8F36B]">1.</span> EKF fusion shrinks km-scale TLE errors down to tens of metres.
                    </li>
                    <li>
                      <span className="text-[#C8F36B]">2.</span> 2-D Foster <span className="font-mono-tech">Pc</span> + LiDAR retasking replaces the blunt &lt; 5 km rule.
                    </li>
                    <li>
                      <span className="text-[#C8F36B]">3.</span> XGBoost triage clears safe passes while catching{" "}
                      <span className="font-mono-tech text-[#F2F5F7]">
                        {fullScore.collisions_caught}/{fullScore.collisions}
                      </span>{" "}
                      collisions.
                    </li>
                  </ul>
                  {bundle.benchmark?.aggregate && (
                    <div className="mt-2 border-t border-white/10 pt-2 font-mono-tech text-[10px] text-[#93A2B1]">
                      {bundle.benchmark.test_seeds.length}-day held-out test (seeds {bundle.benchmark.test_seeds.join(",")}):{" "}
                      <span className="text-[#FF626A]">{bundle.benchmark.aggregate.baseline.false_alerts}</span> →{" "}
                      <span className="text-[#C8F36B]">
                        {(bundle.benchmark.aggregate.full ?? bundle.benchmark.aggregate.fusion_pc_lidar).false_alerts}
                      </span>{" "}
                      false alerts (
                      {(
                        ((bundle.benchmark.aggregate.baseline.false_alerts -
                          (bundle.benchmark.aggregate.full ?? bundle.benchmark.aggregate.fusion_pc_lidar).false_alerts) /
                          Math.max(bundle.benchmark.aggregate.baseline.false_alerts, 1)) *
                        100
                      ).toFixed(1)}
                      % cut,{" "}
                      {(bundle.benchmark.aggregate.full ?? bundle.benchmark.aggregate.fusion_pc_lidar).collisions_caught}/
                      {(bundle.benchmark.aggregate.full ?? bundle.benchmark.aggregate.fusion_pc_lidar).collisions} col.).
                    </div>
                  )}
                </div>

                <div className="rounded border border-white/10 bg-[#0D131B] p-3 text-[#93A2B1]">
                  Seed <span className="font-mono-tech text-[#F2F5F7]">{bundle.meta.seed}</span> · Observing{" "}
                  <span className="font-mono-tech text-[#F2F5F7]">{fmtTimeUTC(bundle.meta.epoch)}</span> →{" "}
                  <span className="font-mono-tech text-[#F2F5F7]">{fmtTimeUTC(bundle.meta.window_end)}</span>
                </div>
                <div>
                  <div className="font-mono-tech mb-1.5 flex items-center gap-1.5 text-[10px] tracking-[0.1em] text-[#93A2B1]">
                    <Activity className="h-3 w-3 text-[#69D8EA]" /> INDIAN SENSOR NETWORK
                  </div>
                  <div className="space-y-1 font-mono-tech text-[11px]">
                    {bundle.meta.sites.map((s) => (
                      <div key={s.name} className="hairline-b flex justify-between py-1">
                        <span>
                          {s.name} <span className="text-[#5C6B7A]">({s.kind})</span>
                        </span>
                        <span>{(bundle.meta.sensor_counts[s.name] || 0).toLocaleString()} obs</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-mono-tech mb-1.5 text-[10px] tracking-[0.1em] text-[#93A2B1]">
                    DECISION RULES
                  </div>
                  <div className="space-y-1 font-mono-tech text-[11px] text-[#CBD5E1]">
                    <div className="flex justify-between"><span>Hard-body radius</span><span>{bundle.meta.cfg.hbr_km * 1000} m</span></div>
                    <div className="flex justify-between"><span>Alert if Pc ≥</span><span>{bundle.meta.cfg.pc_alert}</span></div>
                    <div className="flex justify-between"><span>ML triage threshold</span><span>{bundle.meta.threshold.toFixed(2)}</span></div>
                    <div className="flex justify-between"><span>Baseline TLE rule</span><span>&lt; {bundle.meta.cfg.baseline_alert_km} km</span></div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Ground truth checkbox */}
          <label className="hairline-t flex cursor-pointer items-center gap-2 bg-[#0D131B]/90 px-4 py-2.5 text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={showTruth}
              onChange={(e) => setShowTruth(e.target.checked)}
              className="accent-[#C8F36B]"
            />
            Reveal simulation ground truth
          </label>
        </aside>
      </div>

      {/* CONJUNCTION DETAIL DRAWER — draggable, resizable, translucent */}
      {selected && bundle && (
        <EncounterDrawer
          event={selected}
          hbrM={bundle.meta.cfg.hbr_km * 1000}
          pcAlert={bundle.meta.cfg.pc_alert}
          showTruth={showTruth}
          modelLabels={modelLabels}
          onClose={() => setSelected(null)}
          onFlyTo={() => setSelected({ ...selected })}
        />
      )}
    </div>
  );
}
