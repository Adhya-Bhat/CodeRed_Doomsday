import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmtPc(p: number): string {
  if (!Number.isFinite(p) || p <= 0 || p < 1e-20) return "<1e-20";
  if (p >= 0.01) return p.toFixed(3);
  return p.toExponential(1);
}

export function fmtM(m: number): string {
  if (!Number.isFinite(m)) return "—";
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

export function fmtTimeUTC(iso: string): string {
  return iso.replace("T", " ").replace("Z", " UTC");
}

export function fmtShortTime(iso: string): string {
  const parts = fmtTimeUTC(iso).split(" ");
  return parts[1] ? `${parts[1]} UTC` : iso;
}

export function isProtectedAsset(name: string): boolean {
  return name.startsWith("IND-");
}

export function fmtShapValue(feature: string, value: number): string {
  switch (feature) {
    case "log10_pc":
      return value <= -19.9 ? "Pc ~0" : `Pc ${fmtPc(Math.pow(10, value))}`;
    case "miss_km":
    case "sigma_major_km":
    case "sigma_minor_km":
      return fmtM(value * 1000);
    case "mahalanobis":
      return `${value.toFixed(1)} σ`;
    case "rel_speed_kms":
      return `${value.toFixed(1)} km/s`;
    case "hours_to_tca":
    case "max_data_age_h":
      return `${value.toFixed(1)} h`;
    case "min_obs_count":
      return `${Math.round(value)} obs`;
    default:
      return value.toFixed(2);
  }
}
