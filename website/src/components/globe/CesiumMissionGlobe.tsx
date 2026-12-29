"use client";

import { useEffect, useRef, useState } from "react";
import { SATELLITE_MODELS } from "@/data/model-registry/satellites";
import type { ConjunctionEvent } from "@/types/sda";

export interface LayerState {
  satellites: boolean;
  debris: boolean;
  rocketBodies: boolean;
  stations: boolean;
  orbits: boolean;
  models3d: boolean;
}

interface Props {
  selectedEvent: ConjunctionEvent | null;
  events: ConjunctionEvent[];
  layers: LayerState;
  resetSignal: number;
  onSelectEvent: (ev: ConjunctionEvent) => void;
  onModelLabels?: (labels: { i?: string; j?: string }) => void;
  onStatusChange?: (status: { cesiumSource: string; loaded: boolean; error?: string }) => void;
}

const CESIUM_CDN = "https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/";

const DEBRIS_GLBS = [
  { label: "Aluminum Shard", file: "/models/debris/aluminum-shard.glb", nativeDiag: 2.99 },
  { label: "Solar Fragment", file: "/models/debris/solar-fragment.glb", nativeDiag: 3.34 },
  { label: "Structural Beam", file: "/models/debris/structural-beam.glb", nativeDiag: 3.76 },
  { label: "MLI Foil", file: "/models/debris/mli-foil.glb", nativeDiag: 2.05 },
];

const ROCKET_GLB = { label: "Rocket Stage", file: "/models/debris/rocket-stage.glb", nativeDiag: 3.18 };
const DEBRIS_TARGET_M = 8500;
const ROCKET_TARGET_M = 14000;

// Lightweight NASA GLB pool for high-FPS multi-object rendering in Cesium
const SAT_POOL = SATELLITE_MODELS.filter((m) => m.sizeMB <= 1.6);

export function assignModelSpec(
  name: string,
  idx: number
): { label: string; file: string; kind: "sat" | "debris" | "rocket"; cesiumScale: number } {
  const n = name || "";
  if (n.startsWith("DEB-")) {
    const d = DEBRIS_GLBS[Math.abs(idx) % DEBRIS_GLBS.length];
    return { label: d.label, file: d.file, kind: "debris", cesiumScale: DEBRIS_TARGET_M / d.nativeDiag };
  }
  if (n.startsWith("R/B-")) {
    return {
      label: ROCKET_GLB.label,
      file: ROCKET_GLB.file,
      kind: "rocket",
      cesiumScale: ROCKET_TARGET_M / ROCKET_GLB.nativeDiag,
    };
  }
  if (n.startsWith("IND-")) {
    const indPool = [
      SATELLITE_MODELS.find((m) => m.id === "radarsat-1")!,
      SATELLITE_MODELS.find((m) => m.id === "sentinel-6")!,
      SATELLITE_MODELS.find((m) => m.id === "icesat-2")!,
      SATELLITE_MODELS.find((m) => m.id === "tdrs-a")!,
      SATELLITE_MODELS.find((m) => m.id === "calipso")!,
    ].filter(Boolean);
    const s = indPool[Math.abs(idx) % indPool.length];
    return { label: s.name, file: s.file, kind: "sat", cesiumScale: s.cesiumScale };
  }
  const pool = SAT_POOL.length ? SAT_POOL : SATELLITE_MODELS;
  const s = pool[Math.abs(idx) % pool.length];
  return { label: s.name, file: s.file, kind: "sat", cesiumScale: s.cesiumScale };
}

declare global {
  interface Window {
    Cesium?: any;
    CESIUM_BASE_URL?: string;
  }
}

function loadCesiumScript(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (window.Cesium) {
      resolve(window.Cesium);
      return;
    }
    window.CESIUM_BASE_URL = CESIUM_CDN;
    const existingCss = document.querySelector(`link[data-cesium="1"]`);
    if (!existingCss) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `${CESIUM_CDN}Widgets/widgets.css`;
      link.setAttribute("data-cesium", "1");
      document.head.appendChild(link);
    }
    const existing = document.querySelector(`script[data-cesium="1"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Cesium));
      existing.addEventListener("error", () => reject(new Error("Failed to load CesiumJS script.")));
      return;
    }
    const script = document.createElement("script");
    script.src = `${CESIUM_CDN}Cesium.js`;
    script.async = true;
    script.setAttribute("data-cesium", "1");
    script.onload = () => resolve(window.Cesium);
    script.onerror = () => reject(new Error("Failed to load CesiumJS from CDN."));
    document.head.appendChild(script);
  });
}

function webglSupported(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function CesiumMissionGlobe({
  selectedEvent,
  events,
  layers,
  resetSignal,
  onSelectEvent,
  onModelLabels,
  onStatusChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const dsRef = useRef<any>(null);
  const highlightRef = useRef<Array<{ ent: any; px: any; col: any; prevModel: any }>>([]);
  const linkRef = useRef<any>(null);
  const eventsRef = useRef<ConjunctionEvent[]>(events);
  const onSelectRef = useRef(onSelectEvent);
  const onModelLabelsRef = useRef(onModelLabels);
  const [msg, setMsg] = useState("Initializing CesiumJS globe…");
  const [error, setError] = useState<string | null>(null);

  eventsRef.current = events;
  onSelectRef.current = onSelectEvent;
  onModelLabelsRef.current = onModelLabels;

  // Mount Cesium viewer once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!webglSupported()) {
      const m = "WebGL hardware acceleration is disabled in this browser. All right-panel alerts, SHAP explanations, and benchmarks remain functional.";
      setError(m);
      onStatusChange?.({ cesiumSource: "unavailable", loaded: false, error: m });
      return;
    }

    let cancelled = false;
    loadCesiumScript()
      .then(async (C) => {
        if (cancelled || !el) return;
        const ionToken = process.env.NEXT_PUBLIC_CESIUM_ION_ACCESS_TOKEN?.trim();
        let sourceLabel = "CesiumJS 1.148.1 · NaturalEarthII";

        if (ionToken) {
          C.Ion.defaultAccessToken = ionToken;
          sourceLabel = "Cesium ion · World Imagery";
        }

        // Instant offline base layer so air-gapped runs never stall on a black sphere
        const tmsProvider = await C.TileMapServiceImageryProvider.fromUrl(
          C.buildModuleUrl("Assets/Textures/NaturalEarthII")
        );
        const baseLayer = new C.ImageryLayer(tmsProvider);

        const viewer = new C.Viewer(el, {
          baseLayer,
          baseLayerPicker: false,
          geocoder: false,
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          fullscreenButton: false,
          infoBox: false,
          selectionIndicator: true,
          animation: true,
          timeline: true,
          shouldAnimate: true,
          showRenderLoopErrors: false,
        });

        viewerRef.current = viewer;
        viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 2.0);
        viewer.scene.backgroundColor = C.Color.fromCssColorString("#05070B");
        viewer.scene.globe.baseColor = C.Color.fromCssColorString("#0B1424");
        viewer.scene.globe.enableLighting = false;
        viewer.scene.globe.showGroundAtmosphere = true;
        viewer.scene.globe.maximumScreenSpaceError = 1.25;
        viewer.scene.globe.tileCacheSize = 250;
        if (viewer.scene.postProcessStages?.fxaa) {
          viewer.scene.postProcessStages.fxaa.enabled = true;
        }
        if (viewer.scene.skyAtmosphere) {
          viewer.scene.skyAtmosphere.show = true;
          viewer.scene.skyAtmosphere.brightnessShift = -0.08;
        }

        // Disable Cesium's flat default Moon billboard so our real 3D NASA LRO Moon GLB is the sole Moon
        if (viewer.scene.moon) viewer.scene.moon.show = false;
        if (viewer.scene.sun) {
          viewer.scene.sun.show = true;
          viewer.scene.sun.glowFactor = 1.6;
        }

        // Generate offline glowing Sun photosphere + corona canvas sprite (zero external network request)
        const sunCanvas = document.createElement("canvas");
        sunCanvas.width = 256;
        sunCanvas.height = 256;
        const sctx = sunCanvas.getContext("2d");
        if (sctx) {
          const g = sctx.createRadialGradient(128, 128, 4, 128, 128, 126);
          g.addColorStop(0.0, "rgba(255, 252, 232, 1.0)");
          g.addColorStop(0.14, "rgba(255, 230, 162, 0.98)");
          g.addColorStop(0.32, "rgba(255, 178, 76, 0.45)");
          g.addColorStop(0.58, "rgba(255, 132, 34, 0.14)");
          g.addColorStop(1.0, "rgba(255, 110, 20, 0.0)");
          sctx.fillStyle = g;
          sctx.fillRect(0, 0, 256, 256);
        }

        // Sun entity positioned upper-left behind Earth (~15° left of center, scaled distance inside frustum)
        viewer.entities.add({
          id: "celestial-sun",
          name: "Sun (solar corona · scaled distance)",
          position: C.Cartesian3.fromDegrees(-80, 16, 6.0e7),
          billboard: {
            image: sunCanvas.toDataURL("image/png"),
            width: 118,
            height: 118,
            disableDepthTestDistance: 0,
            eyeOffset: new C.Cartesian3(0, 0, 0),
          },
          label: {
            text: "SUN",
            font: "600 10px 'IBM Plex Mono', monospace",
            fillColor: C.Color.fromCssColorString("#FFE4A8"),
            outlineColor: C.Color.BLACK,
            outlineWidth: 2,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(0, 44),
            distanceDisplayCondition: new C.DistanceDisplayCondition(0, 3.0e8),
          },
        });

        // Real 3D NASA LRO cratered Moon GLB (Draco-compressed 0.32 MB from Downloads/3d models/moon_small.glb)
        // Positioned upper-right behind Earth (~15° right of center), slowly drifting along a lunar arc
        const MOON_NATIVE_DIAM = 2.54; // 4.4059 bbox diag / sqrt(3)
        const MOON_DIAM_M = 7.4e6; // ~5.3° apparent vs Earth's 22.6° (~23% apparent ratio at scaled distance)
        const MOON_SCALE = MOON_DIAM_M / MOON_NATIVE_DIAM;
        const MOON_ALT_M = 4.5e7; // behind Earth limb inside camera frustum
        const moonStartMs = Date.now();
        const moonPos = new C.CallbackProperty(() => {
          const dtSec = (Date.now() - moonStartMs) / 1000;
          // Gentle orbital drift (~0.04°/s) starting at upper-right sky behind Earth
          const lonDeg = 234 + dtSec * 0.04;
          const latDeg = 20 + Math.sin(dtSec * 0.005) * 5.1;
          return C.Cartesian3.fromDegrees(lonDeg, latDeg, MOON_ALT_M);
        }, false);

        viewer.entities.add({
          id: "celestial-moon",
          name: "Moon (NASA LRO 3D · scaled distance)",
          position: moonPos,
          model: {
            uri: "/models/celestial/moon.glb",
            scale: MOON_SCALE,
            minimumPixelSize: 64,
            maximumScale: MOON_SCALE * 1.4,
            shadows: C.ShadowMode.DISABLED,
            color: C.Color.fromCssColorString("#E8EDF5"),
            colorBlendMode: C.ColorBlendMode.MIX,
            colorBlendAmount: 0.1,
            lightColor: new C.Cartesian3(3.0, 2.9, 2.7),
          },
          label: {
            text: "MOON",
            font: "600 10px 'IBM Plex Mono', monospace",
            fillColor: C.Color.fromCssColorString("#CBD5E1"),
            outlineColor: C.Color.BLACK,
            outlineWidth: 2,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(0, 48),
            distanceDisplayCondition: new C.DistanceDisplayCondition(0, 3.0e8),
          },
        });

        viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(78, 18, 2.55e7) });

        // Upgrade Earth imagery automatically (Cesium ion if token set, otherwise free high-res Esri World Imagery)
        (async () => {
          try {
            if (ionToken) {
              const ionImg = await C.createWorldImageryAsync({
                style: C.IonWorldImageryStyle.AERIAL,
              });
              if (!cancelled && viewerRef.current && !viewerRef.current.isDestroyed()) {
                viewer.imageryLayers.addImageryProvider(ionImg);
                sourceLabel = "Cesium ion · HD World Imagery";
              }
              try {
                viewer.terrainProvider = await C.createWorldTerrainAsync();
              } catch {
                // Stay on ellipsoid silently
              }
            } else {
              const esri = await C.ArcGisMapServerImageryProvider.fromUrl(
                "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"
              );
              if (!cancelled && viewerRef.current && !viewerRef.current.isDestroyed()) {
                viewer.imageryLayers.addImageryProvider(esri);
                sourceLabel = "Esri World Imagery · HD Satellite";
                onStatusChange?.({ cesiumSource: sourceLabel, loaded: true });
              }
            }
          } catch {
            // Silently keep NaturalEarthII offline fallback
          }
        })();

        setMsg("Loading 1,273 orbital tracks & 3D models…");
        const ds = await C.CzmlDataSource.load("/data/scene.czml");
        if (cancelled) return;
        dsRef.current = ds;

        // Attach exact-normalized REAL 3-D GLB models selectively for instant globe startup & 60 FPS:
        //   - ALL IND-* protected assets (always visible 3D GLB)
        //   - ALL ALERT / WATCH encounter objects (always ready in 3D)
        //   - Representative LEO background swarm (every 10th object, visible within 1.2e7 m)
        //   - Any other clicked/selected object dynamically upgrades to its real GLB on focus!
        const entities = ds.entities.values as any[];
        const nearCond = new C.DistanceDisplayCondition(0, 1.25e7);
        const priorityIdx = new Set<number>();
        for (const ev of eventsRef.current) {
          if (ev.status !== "CLEAR") {
            priorityIdx.add(ev.i);
            priorityIdx.add(ev.j);
          }
        }

        for (const ent of entities) {
          const id = String(ent.id || "");
          if (!id.startsWith("obj-")) continue;
          const idx = Number(id.slice(4)) || 0;
          const name = String(ent.name || "");
          const isInd = name.startsWith("IND-");
          const isPriority = isInd || priorityIdx.has(idx);
          const isSampled = idx % 10 === 0;
          if (!isPriority && !isSampled) continue;

          const spec = assignModelSpec(name, idx);
          if (ent.position && !ent.orientation) {
            ent.orientation = new C.VelocityOrientationProperty(ent.position);
          }
          ent.model = new C.ModelGraphics({
            uri: spec.file,
            scale: spec.cesiumScale,
            minimumPixelSize: isInd ? 68 : isPriority ? 52 : spec.kind === "sat" ? 42 : spec.kind === "rocket" ? 34 : 24,
            maximumScale: spec.cesiumScale * 6.0,
            distanceDisplayCondition: isPriority ? undefined : nearCond,
            colorBlendMode: C.ColorBlendMode.MIX,
            colorBlendAmount: 0.0,
            show: true,
          });
        }

        viewer.dataSources.add(ds);
        viewer.clock.multiplier = 60;
        viewer.clock.shouldAnimate = true;

        viewer.selectedEntityChanged.addEventListener((ent: any) => {
          if (!ent || !ent.id) return;
          const idStr = String(ent.id);
          if (!idStr.startsWith("obj-")) return;
          const idx = Number(idStr.slice(4));
          const list = eventsRef.current;
          const ev =
            list.find((e) => (e.i === idx || e.j === idx) && e.status !== "CLEAR") ||
            list.find((e) => e.i === idx || e.j === idx);
          if (ev) onSelectRef.current(ev);
        });

        setMsg("");
        onStatusChange?.({ cesiumSource: sourceLabel, loaded: true });
      })
      .catch((err) => {
        if (cancelled) return;
        const m = err instanceof Error ? err.message : "Could not initialize CesiumJS.";
        setError(m);
        onStatusChange?.({ cesiumSource: "error", loaded: false, error: m });
      });

    return () => {
      cancelled = true;
      if (viewerRef.current && !viewerRef.current.isDestroyed()) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
      dsRef.current = null;
    };
  }, [onStatusChange]);

  // Apply layer toggles cleanly to CZML entities + 3D GLB visibility
  useEffect(() => {
    const ds = dsRef.current;
    if (!ds) return;
    const entities = ds.entities.values as any[];
    for (const ent of entities) {
      const id = String(ent.id || "");
      const desc = String(ent.name || "");
      if (id.startsWith("site-") || desc.includes("RADAR") || desc.includes("OPTICAL") || desc.includes("LIDAR")) {
        ent.show = layers.stations;
      } else if (id.startsWith("obj-")) {
        if (desc.startsWith("DEB-")) ent.show = layers.debris;
        else if (desc.startsWith("R/B-")) ent.show = layers.rocketBodies;
        else ent.show = layers.satellites;
      }
      if (ent.model) ent.model.show = layers.models3d;
      if (ent.path) ent.path.show = layers.orbits;
    }
  }, [layers]);

  // Fly to selected encounter + force FULL close-up 3D GLB models on both objects!
  useEffect(() => {
    const C = window.Cesium;
    const v = viewerRef.current;
    const ds = dsRef.current;
    if (!C || !v || !ds) return;

    // Clear previous highlight
    for (const h of highlightRef.current) {
      h.ent.path = undefined;
      if (h.ent.point) {
        h.ent.point.pixelSize = h.px;
        h.ent.point.color = h.col;
      }
      if (h.ent.model && h.prevModel) {
        h.ent.model.minimumPixelSize = h.prevModel.minPx;
        h.ent.model.distanceDisplayCondition = h.prevModel.ddc;
      }
    }
    highlightRef.current = [];
    if (linkRef.current) {
      v.entities.remove(linkRef.current);
      linkRef.current = null;
    }

    if (!selectedEvent) {
      onModelLabelsRef.current?.({});
      return;
    }
    const a = ds.entities.getById(`obj-${selectedEvent.i}`);
    const b = ds.entities.getById(`obj-${selectedEvent.j}`);
    if (!a || !b) return;

    const specA = assignModelSpec(selectedEvent.name_i, selectedEvent.i);
    const specB = assignModelSpec(selectedEvent.name_j, selectedEvent.j);
    onModelLabelsRef.current?.({ i: specA.label, j: specB.label });

    const col =
      selectedEvent.status === "ALERT"
        ? C.Color.fromCssColorString("#FF626A")
        : selectedEvent.status === "WATCH"
        ? C.Color.fromCssColorString("#FFB454")
        : C.Color.fromCssColorString("#C8F36B");

    (
      [
        [a, C.Color.WHITE, selectedEvent.name_i, selectedEvent.i],
        [b, col, selectedEvent.name_j, selectedEvent.j],
      ] as Array<[any, any, string, number]>
    ).forEach(([ent, c, objName, objIdx]) => {
      const spec = assignModelSpec(objName, objIdx);
      if (!ent.model) {
        if (ent.position && !ent.orientation) {
          ent.orientation = new C.VelocityOrientationProperty(ent.position);
        }
        ent.model = new C.ModelGraphics({
          uri: spec.file,
          scale: spec.cesiumScale,
          minimumPixelSize: 96,
          maximumScale: spec.cesiumScale * 7.0,
          show: layers.models3d,
        });
      }
      const prevModel = ent.model
        ? { minPx: ent.model.minimumPixelSize, ddc: ent.model.distanceDisplayCondition }
        : null;
      if (ent.point) {
        highlightRef.current.push({ ent, px: ent.point.pixelSize, col: ent.point.color, prevModel });
        ent.point.pixelSize = 6;
        ent.point.color = c;
      }
      if (ent.model) {
        ent.model.show = layers.models3d;
        ent.model.minimumPixelSize = 96;
        ent.model.distanceDisplayCondition = undefined;
      }
      ent.path = new C.PathGraphics({
        leadTime: 1600,
        trailTime: 1600,
        width: 2.2,
        resolution: 30,
        material: c.withAlpha(0.85),
        show: layers.orbits,
      });
    });

    linkRef.current = v.entities.add({
      polyline: {
        positions: new C.CallbackProperty((t: any) => {
          const p = a.position?.getValue(t);
          const q = b.position?.getValue(t);
          return p && q ? [p, q] : [];
        }, false),
        width: 1.8,
        material: col,
      },
    });

    const tca = C.JulianDate.fromIso8601(selectedEvent.tca);
    v.clock.currentTime = C.JulianDate.addSeconds(tca, -240, new C.JulianDate());
    v.clock.multiplier = 8;
    v.clock.shouldAnimate = true;
    const pos = a.position?.getValue(tca);
    if (pos) {
      v.camera.flyToBoundingSphere(new C.BoundingSphere(pos, 180000), {
        duration: 1.4,
        offset: new C.HeadingPitchRange(0.35, -0.45, 760000),
      });
    }
  }, [selectedEvent, layers.orbits, layers.models3d]);

  // Reset camera button
  useEffect(() => {
    const C = window.Cesium;
    const v = viewerRef.current;
    if (!C || !v || resetSignal === 0) return;
    v.clock.multiplier = 60;
    v.camera.flyTo({ destination: C.Cartesian3.fromDegrees(78, 18, 2.55e7), duration: 1.3 });
  }, [resetSignal]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070B]">
      <div ref={containerRef} className="h-full w-full" />
      {(msg || error) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-md rounded-lg border border-white/15 bg-[#0D131B]/90 px-5 py-4 text-center text-xs text-[#CBD5E1] backdrop-blur-md">
            {error ? (
              <>
                <div className="font-mono-tech mb-1 text-[#FFB454]">GLOBE UNAVAILABLE</div>
                <p>{error}</p>
              </>
            ) : (
              <div className="font-mono-tech">{msg}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
