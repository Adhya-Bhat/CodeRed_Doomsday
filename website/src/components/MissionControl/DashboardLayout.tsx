"use client";

import { useCallback, useRef, useState } from "react";
import {
  APHELION_SATELLITES,
  INITIAL_EVENTS,
  type MissionEvent,
  type NavTab,
} from "./aphelionData";
import { ConstellationCard } from "./ConstellationCard";
import { DownlinkCard } from "./DownlinkCard";
import { MissionAlert } from "./MissionAlert";
import { MissionEventsCard } from "./MissionEventsCard";
import { MissionOverview } from "./MissionOverview";
import { NavigationRail } from "./NavigationRail";
import { OrbitalOverlay } from "./OrbitalOverlay";
import { OrientationCompass } from "./OrientationCompass";
import { PowerAnalyticsCard } from "./PowerAnalyticsCard";
import { SatelliteScene } from "./SatelliteScene";
import { SecondaryViews } from "./SecondaryViews";
import { SubsystemHealthCard } from "./SubsystemHealthCard";
import { TopNavigation } from "./TopNavigation";

export function DashboardLayout() {
  const [activeTab, setActiveTab] = useState<NavTab>("Overview");
  const [selectedId, setSelectedId] = useState("AP-07");
  const [events, setEvents] = useState<MissionEvent[]>(INITIAL_EVENTS);
  const [framedMode, setFramedMode] = useState(false);

  const [showOrbits, setShowOrbits] = useState(true);
  const [showSignal, setShowSignal] = useState(true);
  const [showMeasure, setShowMeasure] = useState(true);
  const [showReticle, setShowReticle] = useState(true);
  const [zoomTick, setZoomTick] = useState(0);
  const [zoomDir, setZoomDir] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [yawDeg, setYawDeg] = useState(336);

  const heroBoxRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);

  const selectedSat = APHELION_SATELLITES.find((s) => s.id === selectedId) ?? APHELION_SATELLITES[0];

  const handleAck = useCallback((id: string) => {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, acknowledged: true } : e)));
  }, []);

  const handleAnchor = useCallback((pt: { x: number; y: number; visible: boolean }) => {
    const line = lineRef.current;
    const dot = dotRef.current;
    const box = heroBoxRef.current;
    if (!line || !dot || !box) return;
    if (!pt.visible) {
      line.setAttribute("opacity", "0");
      dot.setAttribute("opacity", "0");
      return;
    }
    const targetX = box.clientWidth - 254;
    const targetY = 128;
    line.setAttribute("opacity", "1");
    dot.setAttribute("opacity", "1");
    line.setAttribute("x1", pt.x.toFixed(1));
    line.setAttribute("y1", pt.y.toFixed(1));
    line.setAttribute("x2", targetX.toFixed(1));
    line.setAttribute("y2", targetY.toFixed(1));
    dot.setAttribute("cx", pt.x.toFixed(1));
    dot.setAttribute("cy", pt.y.toFixed(1));
  }, []);

  const shellWrap = framedMode
    ? "min-h-screen bg-[#EBEAE6] p-4 sm:p-7 flex items-center justify-center"
    : "min-h-screen bg-[#050609]";

  const consoleFrame = framedMode
    ? "w-full max-w-[1380px] overflow-hidden rounded-[22px] border border-[#303640] bg-[#050609] shadow-[0_28px_80px_rgba(0,0,0,0.42)]"
    : "min-h-screen w-full bg-[#050609]";

  return (
    <div className={`aphelion-shell text-[#F5F7FA] ${shellWrap}`}>
      <div className={consoleFrame}>
        <TopNavigation
          activeTab={activeTab}
          onTabChange={setActiveTab}
          satellites={APHELION_SATELLITES}
          onSelectSat={setSelectedId}
          events={events}
          onAcknowledge={handleAck}
          framedMode={framedMode}
          onToggleFrame={() => setFramedMode((v) => !v)}
        />

        {activeTab === "Overview" ? (
          <main className="grid grid-cols-1 gap-3.5 p-3.5 lg:grid-cols-[1.26fr_1fr] lg:gap-4 lg:p-4">
            {/* LEFT SECTION (~56%): Cinematic 3D Satellite-over-Earth Visualization */}
            <section
              ref={heroBoxRef}
              className="relative min-h-[480px] overflow-hidden rounded-[20px] border border-[#303640]/85 bg-[#050609] sm:min-h-[600px] lg:min-h-[calc(100vh-100px)]"
            >
              <SatelliteScene
                satellite={selectedSat}
                zoomDelta={zoomTick === 0 ? 0 : zoomDir * (1 + zoomTick * 0.0001)}
                resetSignal={resetSignal}
                showOrbits={showOrbits}
                showSignal={showSignal}
                onAnchorUpdate={handleAnchor}
                onYawUpdate={setYawDeg}
              />

              {/* Subtle top/bottom vignette for typography legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(to_bottom,rgba(5,6,9,0.72)_0%,transparent_26%,transparent_72%,rgba(5,6,9,0.68)_100%)]"
              />

              <OrbitalOverlay
                satellite={selectedSat}
                showOrbits={showOrbits}
                showReticle={showReticle}
                showMeasure={showMeasure}
              />

              <MissionOverview
                satellites={APHELION_SATELLITES}
                selected={selectedSat}
                onSelect={setSelectedId}
              />

              <MissionAlert satellite={selectedSat} lineRef={lineRef} dotRef={dotRef} />

              <NavigationRail
                showOrbits={showOrbits}
                showSignal={showSignal}
                showMeasure={showMeasure}
                showReticle={showReticle}
                onToggleOrbits={() => setShowOrbits((v) => !v)}
                onToggleSignal={() => setShowSignal((v) => !v)}
                onToggleMeasure={() => setShowMeasure((v) => !v)}
                onToggleReticle={() => setShowReticle((v) => !v)}
                onZoomIn={() => {
                  setZoomDir(1);
                  setZoomTick((n) => n + 1);
                }}
                onZoomOut={() => {
                  setZoomDir(-1);
                  setZoomTick((n) => n + 1);
                }}
                onReset={() => setResetSignal((n) => n + 1)}
              />

              <OrientationCompass yawDeg={yawDeg} altitudeKm={selectedSat.altitudeKm} />

              {/* Bottom-left simulated coordinates strip */}
              <div className="aphelion-mono pointer-events-none absolute bottom-4 left-4 z-20 hidden rounded-full border border-[#303640]/80 bg-[#0A0D12]/80 px-3 py-1.5 text-[10px] text-[#A0A7B1] backdrop-blur-md sm:block">
                LAT {selectedSat.lat.toFixed(1)}° · LON {selectedSat.lon.toFixed(1)}° ·{" "}
                <span className="text-[#F5F7FA]">NASA GLB BUS</span> · SIMULATED DATA
              </div>
            </section>

            {/* RIGHT SECTION (~44%): Telemetry Bento Grid */}
            <aside className="grid content-start gap-3.5 sm:grid-cols-2 xl:gap-3.5">
              <div className="sm:col-span-2">
                <DownlinkCard satellite={selectedSat} />
              </div>
              <ConstellationCard selectedId={selectedId} onSelect={setSelectedId} />
              <SubsystemHealthCard />
              <MissionEventsCard events={events} onAcknowledge={handleAck} />
              <PowerAnalyticsCard />
            </aside>
          </main>
        ) : (
          <SecondaryViews
            tab={activeTab}
            selectedSat={selectedSat}
            onSelectSat={setSelectedId}
            onOpenOverview={() => setActiveTab("Overview")}
          />
        )}
      </div>
    </div>
  );
}
