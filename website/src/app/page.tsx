"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  ChevronDown,
  Crosshair,
  Database,
  Layers,
  Radar,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { OrbitalScene } from "@/components/scrollytelling/OrbitalScene";
import { SiteHeader } from "@/components/navigation/SiteHeader";
import { EncounterPlaneSvg } from "@/components/shared/EncounterPlaneSvg";
import { BenchmarkCharts } from "@/components/benchmarks/BenchmarkCharts";
import { SATELLITE_MODELS } from "@/data/model-registry/satellites";
import { loadSdaBundle } from "@/lib/api/sda-data";
import { fmtM, fmtPc } from "@/lib/utilities/format";
import type { LoadedSdaBundle } from "@/types/sda";

gsap.registerPlugin(ScrollTrigger);

export default function ExperiencePage() {
  const scrollProgressRef = useRef(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [bundle, setBundle] = useState<LoadedSdaBundle | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    loadSdaBundle().then(setBundle).catch(() => {});
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    const lenis = new Lenis({ duration: 1.15, smoothWheel: true, touchMultiplier: 1.4 });
    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const st = ScrollTrigger.create({
      trigger: document.body,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        scrollProgressRef.current = self.progress;
        setScrollPct(Math.round(self.progress * 100));
      },
    });

    return () => {
      st.kill();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [reducedMotion]);

  // Real flagship closed-loop LiDAR event from snapshot (IND-EO-07 x DEB-90006 or first tasked ALERT)
  const featuredLidarEvent = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.events.find((e) => e.tasked && e.protected && e.status === "ALERT") ||
      bundle.events.find((e) => e.tasked) ||
      bundle.events[0] ||
      null
    );
  }, [bundle]);

  const agg = bundle?.benchmark.aggregate;
  const full = agg?.full ?? agg?.fusion_pc_lidar;

  return (
    <div className="relative min-h-screen text-[#F2F5F7]">
      <OrbitalScene scrollProgressRef={scrollProgressRef} reducedMotion={reducedMotion} />
      <SiteHeader />

      {/* Subtle vertical scroll progress rail */}
      <div className="fixed right-4 bottom-6 z-30 hidden flex-col items-center gap-2 lg:flex" aria-hidden="true">
        <div className="h-24 w-[2px] overflow-hidden rounded-full bg-white/10">
          <div
            className="w-full bg-[#C8F36B] transition-[height] duration-100"
            style={{ height: `${scrollPct}%` }}
          />
        </div>
        <span className="font-mono-tech text-[10px] text-[#93A2B1]">{String(scrollPct).padStart(2, "0")}%</span>
      </div>

      <main className="relative z-10">
        {/* SECTION 1 — CINEMATIC EARTH HERO */}
        <section className="relative flex min-h-screen flex-col justify-end px-6 pt-28 pb-16 lg:px-14 lg:pb-20">
          {/* Subtle contrast scrim for text legibility over bright planetary imagery (especially mobile) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 bg-[linear-gradient(to_top,rgba(5,7,11,0.88)_0%,rgba(5,7,11,0.48)_44%,transparent_76%),linear-gradient(to_right,rgba(5,7,11,0.74)_0%,transparent_58%)]"
          />
          <div className="relative z-10 max-w-3xl">
            <div className="font-mono-tech mb-4 inline-flex items-center gap-2 rounded-full border border-[#C8F36B]/30 bg-[#070A0F]/75 px-3 py-1 text-[10.5px] tracking-[0.09em] text-[#C8F36B] backdrop-blur-md">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C8F36B]" />
              <span className="whitespace-nowrap">
                {bundle?.mode === "live-api" ? "LIVE API" : "SNAPSHOT · 2026-12-28"}
              </span>
              <span className="hidden whitespace-nowrap sm:inline">· VERIFIED SIMULATION</span>
            </div>
            <h1 className="text-[clamp(2.6rem,6vw,5.1rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-[#F2F5F7]">
              Protecting the
              <br />
              Orbital Domain
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#CBD5E1] lg:text-lg">
              An intelligent indigenous Space Domain Awareness platform for detecting orbital threats,
              eliminating alert fatigue, and tracking genuine collision risks in Low Earth Orbit.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/mission-control"
                className="inline-flex items-center gap-2 rounded bg-[#C8F36B] px-5 py-3 text-sm font-semibold text-[#070A0F] transition-opacity hover:opacity-90"
              >
                Enter the Experience <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#sensors"
                className="inline-flex items-center gap-2 rounded border border-white/20 bg-[#070A0F]/55 px-5 py-3 text-sm text-[#F2F5F7] backdrop-blur-md transition-colors hover:border-[#69D8EA]/50 hover:text-[#69D8EA]"
              >
                Explore the Methodology
              </a>
            </div>
          </div>

          <div className="relative z-10 mt-12 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-[#93A2B1]">
            <div className="font-mono-tech flex flex-wrap gap-6">
              <span>TEAM DOOMSDAY · SAHASRANSHU</span>
              <span>{bundle ? `${bundle.meta.n_objects.toLocaleString()} TRACKED OBJECTS` : "1,273 TRACKED OBJECTS"}</span>
              <span>ON-PREMISES · AIR-GAPPED</span>
            </div>
            <a href="#overview" className="hidden items-center gap-1.5 hover:text-[#F2F5F7] sm:inline-flex">
              Scroll to orbit <ChevronDown className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        {/* SECTION 2 — THE ORBITAL ENVIRONMENT */}
        <section id="overview" className="flex min-h-[90vh] items-center px-6 py-24 lg:px-14">
          <div className="panel-glass max-w-xl rounded-xl p-7 lg:p-9">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#69D8EA]">01 · THE ORBITAL ENVIRONMENT</div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] lg:text-4xl">
              Low Earth Orbit is no longer empty sky.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#93A2B1]">
              Shells between 450 km and 1,100 km now carry operational payloads, spent rocket stages, and
              hundreds of thousands of lethal fragments travelling at ~7.5 km/s. Legacy TLE catalogues
              drift by kilometres between passes, flooding operators with false conjunction warnings.
            </p>
            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
              <div>
                <div className="font-mono-tech text-xl font-semibold text-[#F2F5F7]">
                  {bundle?.meta.n_by_type.PAYLOAD ?? 478}
                </div>
                <div className="text-[11px] text-[#93A2B1]">Payloads (sim)</div>
              </div>
              <div>
                <div className="font-mono-tech text-xl font-semibold text-[#F2F5F7]">
                  {bundle?.meta.n_by_type.DEBRIS ?? 677}
                </div>
                <div className="text-[11px] text-[#93A2B1]">Debris (sim)</div>
              </div>
              <div>
                <div className="font-mono-tech text-xl font-semibold text-[#FFB454]">
                  {bundle?.meta.n_protected ?? 10}
                </div>
                <div className="text-[11px] text-[#93A2B1]">IND-* assets</div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3 — SATELLITE POPULATION & REAL NASA 3D ASSET REGISTRY */}
        <section className="flex min-h-[95vh] items-center justify-end px-6 py-24 lg:px-14">
          <div className="panel-glass w-full max-w-2xl rounded-xl p-7 lg:p-9">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#C8F36B]">02 · SPACECRAFT FLEET</div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">
              18 real NASA GLB models, normalized for the browser.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#93A2B1]">
              Selected spacecraft render directly in the 3-D scene from your local library (12.64 MB web-fast
              subset; full 32-file archive preserved untouched). Visual scale is exaggerated for clarity.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SATELLITE_MODELS.map((m) => (
                <div
                  key={m.id}
                  className="rounded border border-white/10 bg-[#070A0F]/70 px-3 py-2 transition-colors hover:border-[#C8F36B]/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11.5px] font-medium text-[#F2F5F7]">{m.name}</span>
                    <span className="font-mono-tech shrink-0 text-[9.5px] text-[#5C6B7A]">{m.sizeMB.toFixed(2)}M</span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[#93A2B1]">{m.orbitClass}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4 — DEBRIS VS NATURAL MICROMETEOROIDS */}
        <section id="debris" className="flex min-h-[90vh] items-center px-6 py-24 lg:px-14">
          <div className="panel-glass max-w-xl rounded-xl p-7 lg:p-9">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#FF626A]">03 · THE DEBRIS PROBLEM</div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">
              Distinct artificial debris — separate from natural meteoroids.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#93A2B1]">
              The 3-D orbital shell renders 540 procedurally generated, tumbling instanced meshes across six
              distinct silhouettes (illustrative appearance, not to physical scale):
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5 text-xs">
              {[
                ["Aluminum shards", "Irregular tapered plates", "Artificial debris"],
                ["Solar-panel fragments", "Extruded cell sections", "Artificial debris"],
                ["Structural beams", "Metallic truss bars", "Artificial debris"],
                ["Fasteners & bolts", "Hexagonal cylinders", "Artificial debris"],
                ["MLI thermal foil", "Crinkled gold kapton", "Artificial debris"],
                ["Micrometeoroids", "Rough silicate rock", "Natural origin (separate)"],
              ].map(([name, desc, cls]) => (
                <div key={name} className="rounded border border-white/10 bg-[#070A0F]/60 p-3">
                  <div className="font-medium text-[#F2F5F7]">{name}</div>
                  <div className="mt-0.5 text-[11px] text-[#93A2B1]">{desc}</div>
                  <div
                    className={`font-mono-tech mt-1 text-[10px] ${
                      cls.startsWith("Natural") ? "text-[#FFB454]" : "text-[#69D8EA]"
                    }`}
                  >
                    {cls}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5 — COLLISION DETECTION */}
        <section className="flex min-h-[85vh] items-center justify-end px-6 py-24 lg:px-14">
          <div className="panel-glass max-w-xl rounded-xl p-7 lg:p-9">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#FF626A]">04 · CONJUNCTION SCREENING</div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">
              Miss distance alone lies. Covariance tells the truth.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#93A2B1]">
              Two trajectories passing within 5 km are harmless if their uncertainty ellipses are tight —
              yet catastrophic if a wide error bubble swallows the 20 m combined hard-body radius. Our
              KD-tree filters out{" "}
              <span className="font-mono-tech text-[#C8F36B]">99.981%</span> of safe pairs
              (<span className="font-mono-tech">435,955 / 2,332,538,268</span>) before computing 2-D
              Foster collision probability.
            </p>
            <div className="mt-5 flex items-start gap-3 rounded border border-[#FF626A]/30 bg-[#FF626A]/10 p-3 text-xs leading-relaxed text-[#F2F5F7]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF626A]" />
              <span>
                Alert rule: <span className="font-mono-tech">Pc ≥ 1e-4</span> (1 in 10,000) OR AI triage
                probability ≥ threshold (<span className="font-mono-tech">{bundle ? bundle.meta.threshold.toFixed(2) : "0.19"}</span>).
              </span>
            </div>
          </div>
        </section>

        {/* SECTION 6 & 7 — MULTI-SENSOR NETWORK + CLOSED-LOOP LIDAR RETASKING */}
        <section id="sensors" className="flex min-h-[100vh] items-center px-6 py-24 lg:px-14">
          <div className="panel-glass w-full max-w-4xl rounded-xl p-7 lg:p-10">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#69D8EA]">
              05–06 · MULTI-SENSOR FUSION & CLOSED-LOOP LIDAR
            </div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">
              Radar, optical & laser ranging — automatically retasked when unsure.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#93A2B1]">
              Indian ground sites observe LEO for 12 hours, fused by an Extended Kalman Filter with{" "}
              <strong className="text-[#F2F5F7]">ID-blind Mahalanobis + Hungarian track association</strong>{" "}
              (<span className="font-mono-tech text-[#C8F36B]">100.00%</span> correct across 583,716
              matched measurements, 0 swaps). When an encounter remains uncertain, LiDAR is tasked
              automatically before closest approach.
            </p>

            {featuredLidarEvent && (
              <div className="mt-6 grid gap-6 border-t border-white/10 pt-6 md:grid-cols-[1fr_auto] md:items-center">
                <div className="space-y-4">
                  <div className="font-mono-tech text-xs text-[#FFB454]">
                    VERIFIED CASE · {featuredLidarEvent.name_i} × {featuredLidarEvent.name_j} (SEED 42)
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <div className="rounded border border-white/10 bg-[#070A0F]/70 p-3">
                      <div className="text-[#93A2B1]">Uncertainty (1σ)</div>
                      <div className="font-mono-tech mt-1 text-sm text-[#F2F5F7]">
                        {fmtM(featuredLidarEvent.before.sig_major_m)} →{" "}
                        <span className="text-[#C8F36B]">{fmtM(featuredLidarEvent.after.sig_major_m)}</span>
                      </div>
                    </div>
                    <div className="rounded border border-white/10 bg-[#070A0F]/70 p-3">
                      <div className="text-[#93A2B1]">Predicted miss</div>
                      <div className="font-mono-tech mt-1 text-sm text-[#F2F5F7]">
                        {fmtM(featuredLidarEvent.before.miss_m)} →{" "}
                        <span className="text-[#69D8EA]">{fmtM(featuredLidarEvent.after.miss_m)}</span>
                      </div>
                    </div>
                    <div className="rounded border border-white/10 bg-[#070A0F]/70 p-3">
                      <div className="text-[#93A2B1]">Foster Pc</div>
                      <div className="font-mono-tech mt-1 text-sm text-[#FF626A]">
                        {fmtPc(featuredLidarEvent.before.pc)} → {fmtPc(featuredLidarEvent.after.pc)}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#93A2B1]">
                    LiDAR re-observed both objects prior to TCA, collapsing the error ellipse and confirming
                    a genuine collision risk (ground-truth miss:{" "}
                    <span className="font-mono-tech text-[#F2F5F7]">{fmtM(featuredLidarEvent.truth.miss_m)}</span>).
                  </p>
                </div>
                <EncounterPlaneSvg state={featuredLidarEvent.after} width={250} height={195} />
              </div>
            )}
          </div>
        </section>

        {/* SECTION 8 — EXPLAINABLE AI */}
        <section className="flex min-h-[75vh] items-center justify-end px-6 py-20 lg:px-14">
          <div className="panel-glass max-w-xl rounded-xl p-7 lg:p-9">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#C8F36B]">
              07 · AI & EXPLAINABILITY
            </div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">
              AI assists orbital physics — it never replaces it.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#93A2B1]">
              An XGBoost classifier ranks conjunction encounters using physical features (miss distance,
              Mahalanobis σ, `log10(Pc)`, covariance axes, relative speed, observation count, and data age).
              Every alert attaches SHAP feature attributions so operators always see <em>why</em> an event
              was flagged.
            </p>
            <div className="mt-5 flex items-center gap-2 text-xs text-[#69D8EA]">
              <Sparkles className="h-4 w-4" />
              Inspect live SHAP contribution bars inside Mission Control.
            </div>
          </div>
        </section>

        {/* SECTION 9 — SCIENTIFIC COMPARISON & BENCHMARKS */}
        <section id="benchmarks" className="bg-[#05070B]/92 px-6 py-24 backdrop-blur-md lg:px-14">
          <div className="mx-auto max-w-6xl">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#C8F36B]">
              08 · SCIENTIFIC BENCHMARKS & PROVENANCE
            </div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] lg:text-4xl">
              Conventional TLE vs Full Indigenous System
            </h2>
            <p className="mt-3 max-w-3xl text-sm text-[#93A2B1]">
              Results are strictly separated by source, branch, and epoch — published README baseline,
              active <span className="font-mono-tech text-[#CBD5E1]">2026-12-28</span> snapshot, manoeuvre
              anomaly benchmark, and held-out ESA real-world check are never pooled together.
            </p>

            {/* Headline KPI strip */}
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [
                  "False alerts / day",
                  agg ? `${agg.baseline.false_alerts_per_day.toFixed(1)} → ${full!.false_alerts_per_day.toFixed(1)}` : "226.5 → 2.0",
                  "99% cut · 4 held-out sim days",
                  "#C8F36B",
                ],
                [
                  "Collisions caught",
                  agg ? `${full!.collisions_caught}/${full!.collisions}` : "32/32",
                  "Baseline TLE caught 31/32",
                  "#F2F5F7",
                ],
                [
                  "Orbit error (t_now)",
                  bundle ? `${Math.round(bundle.meta.accuracy.median_err_now_fused_km * 1000)} m` : "113 m",
                  "vs 1,308 m catalogue · 99.6% 3σ",
                  "#69D8EA",
                ],
                [
                  "ID-blind association",
                  "100.00%",
                  "583,716/583,716 · 0 swaps (10 seeds)",
                  "#C8F36B",
                ],
              ].map(([label, val, sub, color]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-[#0D131B]/90 p-5">
                  <div className="text-xs text-[#93A2B1]">{label}</div>
                  <div className="font-mono-tech mt-2 text-2xl font-semibold" style={{ color }}>
                    {val}
                  </div>
                  <div className="mt-1 text-[11px] text-[#5C6B7A]">{sub}</div>
                </div>
              ))}
            </div>

            <div className="mt-6">
              {bundle ? (
                <BenchmarkCharts benchmark={bundle.benchmark} esa={bundle.esa} anomaly={bundle.anomaly} />
              ) : (
                <div className="rounded border border-white/10 bg-[#0D131B] p-6 text-xs text-[#93A2B1]">
                  Loading verified benchmark snapshots…
                </div>
              )}
            </div>

            {/* Provenance footnote distinguishing README vs active epoch */}
            <div className="mt-6 rounded-lg border border-white/10 bg-[#0D131B]/60 p-4 text-xs leading-relaxed text-[#93A2B1]">
              <strong className="text-[#F2F5F7]">Provenance note:</strong> The public README snapshot
              (XGBoost 3.4.1, 2026-12-14) reported <span className="font-mono-tech text-[#CBD5E1]">21</span> alerts/day,{" "}
              <span className="font-mono-tech text-[#CBD5E1]">4.8</span> false alerts/day,{" "}
              <span className="font-mono-tech text-[#CBD5E1]">32/32</span> collisions, and ~109 m median error.
              Charts above read the active <span className="font-mono-tech text-[#CBD5E1]">main</span> (3552530,
              2026-12-28, XGBoost 3.5.0) export unmodified. Real ESA checks (doi:10.5281/zenodo.4463683,
              2015–2019, n=2,167) are shown strictly as a separate domain.
            </div>
          </div>
        </section>

        {/* SECTION 9B — SEPARATE DUAL REAL-WORLD AI VALIDATION SECTION (ASTRA-SDA) */}
        <section id="dual-ai" className="bg-[#06090F]/95 px-6 py-20 lg:px-14">
          <div className="mx-auto max-w-6xl rounded-2xl border border-[#69D8EA]/25 bg-[#0D131B]/95 p-7 lg:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="font-mono-tech inline-flex items-center gap-2 rounded border border-[#69D8EA]/35 bg-[#69D8EA]/10 px-2.5 py-0.5 text-[10px] tracking-[0.12em] text-[#69D8EA]">
                  NEW · ASTRA-SDA DUAL REAL-WORLD AI VALIDATION
                </div>
                <h2 className="mt-3 text-2xl font-semibold tracking-[-0.025em] lg:text-3xl">
                  Two independent real-data AI models — explained from first principles.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#93A2B1]">
                  Separate from the synthetic simulator above, we independently trained and audited a real
                  maneuver detector (<strong className="text-[#C8F36B]">MAD-LEO</strong>, 11 satellites, 2,273
                  windows) and a real conjunction-risk predictor (<strong className="text-[#69D8EA]">ESA
                  Collision Avoidance Challenge</strong>, 2,167 held-out events), wired through a fail-safe
                  Orbital Intelligence coordination layer.
                </p>
              </div>
              <Link
                href="/ai-validation"
                className="inline-flex shrink-0 items-center gap-2 rounded bg-[#69D8EA] px-4 py-2.5 text-xs font-semibold text-[#070A0F] transition-opacity hover:opacity-90"
              >
                Open Beginner AI Guide <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <div className="rounded-lg border border-white/10 bg-[#070A0F]/80 p-4">
                <div className="font-mono-tech text-[10px] text-[#C8F36B]">MODEL 1 · MAD-LEO</div>
                <div className="mt-1 text-sm font-medium text-[#F2F5F7]">Real Maneuver Detection</div>
                <div className="mt-1.5 text-xs text-[#93A2B1]">
                  Chronological overlap-purged test + 11-satellite Leave-One-Out check, physics jump baseline,
                  and SHAP explanations.
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#070A0F]/80 p-4">
                <div className="font-mono-tech text-[10px] text-[#69D8EA]">MODEL 2 · ESA CDM</div>
                <div className="mt-1 text-sm font-medium text-[#F2F5F7]">Conjunction Risk (Dual-Task)</div>
                <div className="mt-1.5 text-xs text-[#93A2B1]">
                  Both final <code className="text-[#F2F5F7]">log10(Pc) ≥ −6</code> classification &amp; continuous
                  regression, calibration curve, and 8.7× prior-shift audit.
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#070A0F]/80 p-4">
                <div className="font-mono-tech text-[10px] text-[#FFB454]">BEGINNER Q&amp;A + WORKFLOW</div>
                <div className="mt-1 text-sm font-medium text-[#F2F5F7]">No Black-Box Jargon</div>
                <div className="mt-1.5 text-xs text-[#93A2B1]">
                  Interactive schema walkthrough, plain-English metric glossary, real plots lightbox, leakage
                  checklist, and 10 Q&amp;As.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 10 & 11 — METHODOLOGY & WHAT WE HAVE BUILT */}
        <section id="achievements" className="bg-[#070A0F]/95 px-6 pt-24 pb-28 lg:px-14">
          <div className="mx-auto max-w-6xl">
            <div className="font-mono-tech text-[11px] tracking-[0.14em] text-[#69D8EA]">
              09–10 · ENGINEERING METHODOLOGY & STATUS
            </div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] lg:text-4xl">
              What we have built — honestly categorized.
            </h2>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[
                {
                  badge: "COMPLETED",
                  color: "#C8F36B",
                  icon: Layers,
                  items: [
                    "Two-body + J2 + drag orbital propagation",
                    "Radar, optical & LiDAR sensor simulation",
                    "Batched EKF + drag correction + 3σ covariance",
                    "ID-blind Mahalanobis + Hungarian track association",
                    "KD-tree screening (99.981% pairs pruned)",
                    "2-D Foster Pc & closed-loop LiDAR retasking",
                    "XGBoost ranking + SHAP alert explanations",
                    "NIS unannounced manoeuvre detector + CesiumJS UI",
                  ],
                },
                {
                  badge: "EXPERIMENTAL",
                  color: "#FFB454",
                  icon: Database,
                  items: [
                    "Dual-task ESA 2015–2019 CDM model (Zenodo 4463683)",
                    "MAD-LEO real maneuver detector (11 sats, 2,273 windows)",
                    "Shared Orbital Intelligence fail-safe layer",
                    "Optional Supabase RLS operator workspace schema",
                  ],
                },
                {
                  badge: "PLANNED",
                  color: "#69D8EA",
                  icon: Crosshair,
                  items: [
                    "Raw Kelvins / NETRA CDM ingestion feeds",
                    "Fuel-optimal Δv avoidance burn planner",
                    "EKF auto-restart & IMM after manoeuvre flag",
                    "Physics-informed residual drag models (PINNs)",
                    "TimescaleDB archival & Kessler digital twin",
                  ],
                },
              ].map((col) => {
                const Icon = col.icon;
                return (
                  <div key={col.badge} className="rounded-lg border border-white/10 bg-[#0D131B] p-6">
                    <div className="flex items-center justify-between">
                      <span
                        className="font-mono-tech rounded border px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          color: col.color,
                          borderColor: `${col.color}44`,
                          background: `${col.color}12`,
                        }}
                      >
                        {col.badge}
                      </span>
                      <Icon className="h-4 w-4 text-[#5C6B7A]" />
                    </div>
                    <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#CBD5E1]">
                      {col.items.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span style={{ color: col.color }}>·</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 12 — MISSION CONTROL CTA */}
        <section className="flex min-h-[82vh] flex-col items-center justify-center px-6 py-28 text-center">
          <div className="panel-glass max-w-2xl rounded-2xl px-8 py-12 lg:px-14">
            <div className="font-mono-tech inline-flex items-center gap-2 text-[11px] tracking-[0.16em] text-[#C8F36B]">
              <Radar className="h-3.5 w-3.5" />
              CODERED&apos;26 · TEAM DOOMSDAY
            </div>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-5xl">
              The orbit is our responsibility.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-[#93A2B1]">
              Explore the tracked catalogue on the live CesiumJS globe, inspect uncertainty ellipses,
              replay closed-loop LiDAR retasking, and examine SHAP explanations.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/mission-control"
                className="inline-flex items-center gap-2 rounded bg-[#C8F36B] px-6 py-3 text-sm font-semibold text-[#070A0F] transition-opacity hover:opacity-90"
              >
                Enter Mission Control <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
