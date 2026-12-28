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

export async function runLiveAnomalyDemo(
  dv: number,
  direction: "along" | "cross" | "radial"
): Promise<{ live: true; result: AnomalyDemoResult } | { live: false; reason: string }> {
  if (!API_BASE) {
    return {
      live: false,
      reason:
        "Snapshot mode active — live NIS burn simulation requires NEXT_PUBLIC_SIMULATION_API_URL pointing to a running server.py instance.",
    };
  }
  try {
    const res = await fetch(
      `${API_BASE}/api/anomaly?dv=${encodeURIComponent(dv)}&direction=${encodeURIComponent(direction)}`,
      { method: "POST" }
    );
    if (!res.ok) return { live: false, reason: `Live API returned HTTP ${res.status}` };
    const result = (await res.json()) as AnomalyDemoResult;
    return { live: true, result };
  } catch (err) {
    return {
      live: false,
      reason: err instanceof Error ? err.message : "Could not reach live simulation server.",
    };
  }
}
