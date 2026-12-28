import type {
  AnomalyDemoResult,
  AnomalyTableData,
  BaselineAlert,
  BenchmarkData,
  ConjunctionEvent,
  DataSourceMode,
  EsaSummaryData,
  LoadedSdaBundle,
  MetaData,
} from "@/types/sda";

const API_BASE =
  typeof process !== "undefined" ? (process.env.NEXT_PUBLIC_SIMULATION_API_URL || "").replace(/\/$/, "") : "";

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return (await res.json()) as T;
}

export function getLiveApiBase(): string {
  return API_BASE;
}

export async function loadSdaBundle(): Promise<LoadedSdaBundle> {
  let mode: DataSourceMode = "verified-snapshot";
  let dataPrefix = "/data";

  if (API_BASE) {
    try {
      const h = await fetchJSON<{ ok?: boolean; data_ready?: boolean }>(`${API_BASE}/api/health`);
      if (h.ok && h.data_ready) {
        mode = "live-api";
        dataPrefix = `${API_BASE}/data`;
      }
    } catch {
      // Gracefully fall back to verified local snapshot
    }
  }

  const [meta, events, baseline, benchmark, esa, anomaly] = await Promise.all([
    fetchJSON<MetaData>(`${dataPrefix}/meta.json`),
    fetchJSON<ConjunctionEvent[]>(`${dataPrefix}/events.json`),
    fetchJSON<BaselineAlert[]>(`${dataPrefix}/baseline.json`),
    fetchJSON<BenchmarkData>(`${dataPrefix}/benchmark.json`),
    fetchJSON<EsaSummaryData>("/data/esa_summary.json").catch(() => null),
    fetchJSON<AnomalyTableData>("/data/anomaly.json").catch(() => null),
  ]);

  return { mode, meta, events, baseline, benchmark, esa, anomaly };
}

export interface AnomalySnapshotFallback {
  dv: number;
  direction: string;
  false_flags: number;
  object_days: number;
  threshold: number;
  window: number;
  row: { dv: number; direction: string; burns: number; detected: number; median_delay_h: number | null } | null;
}

export async function runLiveAnomalyDemo(
  dv: number,
  direction: "along" | "cross" | "radial"
): Promise<
  | { live: true; result: AnomalyDemoResult }
  | { live: false; fallback: AnomalySnapshotFallback }
  | { live: false; reason: string }
> {
  const endpoint = `/api/anomaly?dv=${encodeURIComponent(dv)}&direction=${encodeURIComponent(direction)}`;
  try {
    const res = await fetch(endpoint, { method: "POST" });
    if (!res.ok) return { live: false, reason: `Simulation endpoint returned HTTP ${res.status}` };
    const payload = await res.json();
    if (payload.live && payload.result) {
      return { live: true, result: payload.result as AnomalyDemoResult };
    }
    if (payload.source === "verified-162-burn-snapshot") {
      return {
        live: false,
        fallback: {
          dv: Number(payload.dv),
          direction: String(payload.direction),
          false_flags: Number(payload.false_flags ?? 1),
          object_days: Number(payload.object_days ?? 1200),
          threshold: Number(payload.threshold ?? 4.0),
          window: Number(payload.window ?? 8),
          row: payload.row ?? null,
        },
      };
    }
  } catch {
    // Fall through to client-side direct fetch against API_BASE if configured
  }

  if (API_BASE) {
    try {
      const res = await fetch(
        `${API_BASE}/api/anomaly?dv=${encodeURIComponent(dv)}&direction=${encodeURIComponent(direction)}`,
        { method: "POST" }
      );
      if (res.ok) {
        return { live: true, result: (await res.json()) as AnomalyDemoResult };
      }
    } catch {
      // ignore
    }
  }

  return { live: false, reason: "Start `python server.py` locally to run a fresh EKF burn simulation." };
}
