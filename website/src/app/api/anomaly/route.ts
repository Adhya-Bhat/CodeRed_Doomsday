import { NextRequest, NextResponse } from "next/server";
import anomalySnapshot from "../../../../public/data/anomaly.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_DIRS = new Set(["along", "cross", "radial"]);

export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const dvRaw = Number(searchParams.get("dv") ?? "0.5");
  const direction = String(searchParams.get("direction") ?? "along");

  if (!ALLOWED_DIRS.has(direction) || !Number.isFinite(dvRaw) || dvRaw < 0 || dvRaw > 20) {
    return NextResponse.json(
      { error: "direction must be along, cross, or radial; dv must be 0 to 20 m/s" },
      { status: 400 }
    );
  }

  const explicitUpstream = (
    process.env.SIMULATION_API_URL ||
    process.env.NEXT_PUBLIC_SIMULATION_API_URL ||
    ""
  ).replace(/\/$/, "");

  // On Vercel without an external Python backend URL, skip localhost loopback immediately (<5 ms).
  const upstreamBase = explicitUpstream || (process.env.VERCEL ? "" : "http://127.0.0.1:8000");

  if (upstreamBase) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const upstream = await fetch(
        `${upstreamBase}/api/anomaly?dv=${encodeURIComponent(dvRaw)}&direction=${encodeURIComponent(direction)}`,
        { method: "POST", signal: controller.signal, cache: "no-store" }
      );
      clearTimeout(timer);
      if (upstream.ok) {
        const result = await upstream.json();
        return NextResponse.json({ live: true, source: "python-server", result });
      }
    } catch {
      // Fall back cleanly to the verified 162-burn benchmark snapshot bundled below
    }
  }

  const match =
    dvRaw === 0
      ? null
      : anomalySnapshot.rows.find(
          (r) => Math.abs(Number(r.dv) - dvRaw) < 1e-6 && r.direction === direction
        ) || null;

  return NextResponse.json({
    live: false,
    source: "verified-162-burn-snapshot",
    dv: dvRaw,
    direction,
    false_flags: anomalySnapshot.false_flags,
    object_days: anomalySnapshot.object_days,
    threshold: anomalySnapshot.threshold,
    window: anomalySnapshot.window,
    row: match,
  });
}
