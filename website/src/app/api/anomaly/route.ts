import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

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

  const upstreamBase = (
    process.env.SIMULATION_API_URL ||
    process.env.NEXT_PUBLIC_SIMULATION_API_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");

  // Try real live Python FastAPI server.py first (local or hosted backend)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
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
    // Graceful offline / serverless fallback — never show a broken error banner
  }

  // Honest fallback using the verified 162-burn benchmark artifact (zero fabricated values)
  try {
    const file = path.join(process.cwd(), "public", "data", "anomaly.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
    const match =
      dvRaw === 0
        ? null
        : (raw.rows || []).find(
            (r: { dv: number; direction: string }) =>
              Math.abs(Number(r.dv) - dvRaw) < 1e-6 && r.direction === direction
          ) || null;
    return NextResponse.json({
      live: false,
      source: "verified-162-burn-snapshot",
      dv: dvRaw,
      direction,
      false_flags: raw.false_flags,
      object_days: raw.object_days,
      threshold: raw.threshold,
      window: raw.window,
      row: match,
    });
  } catch {
    return NextResponse.json(
      { live: false, source: "unavailable", dv: dvRaw, direction, row: null },
      { status: 200 }
    );
  }
}
