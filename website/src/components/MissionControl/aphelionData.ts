export type NavTab = "Overview" | "Missions" | "Fleet" | "Ground Stations" | "Reports";
export type SatStatus = "nominal" | "warning" | "critical";
export type EventSeverity = "info" | "warning" | "critical";

export interface SatelliteProfile {
  id: string;
  name: string;
  mission: string;
  status: SatStatus;
  orbitType: string;
  altitudeKm: number;
  inclinationDeg: number;
  velocityKms: number;
  lat: number;
  lon: number;
  powerKw: number;
  prevPowerKw: number;
  batterySoc: number;
  thermalC: number;
  signalMbps: number;
  station: string;
  band: string;
  ebN0Db: number;
  elevationDeg: number;
  ber: string;
  autonomyPct: number;
  modelFile: string;
  nativeDiag: number;
  calloutTitle: string;
  calloutNote: string;
  planeDeg: number;
  phaseDeg: number;
}

export interface MissionEvent {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  satId: string;
  severity: EventSeverity;
  acknowledged: boolean;
}

export interface SubsystemItem {
  name: string;
  statusText: string;
  detail: string;
  pct: number;
  tone: SatStatus;
}

export interface GroundStation {
  id: string;
  name: string;
  region: string;
  lat: string;
  lon: string;
  band: string;
  status: SatStatus;
  utilizationPct: number;
  activePass: string;
  snrDb: number;
  nextAos: string;
}

/**
 * Internally consistent SIMULATED demonstration telemetry for the APHELION Mission Control UI.
 * Never claims live spacecraft connectivity or operational ground-station feeds.
 */
export const APHELION_SATELLITES: SatelliteProfile[] = [
  {
    id: "AP-07",
    name: "Aphelion-07",
    mission: "LEO Earth Imaging & SAR",
    status: "warning",
    orbitType: "LEO · Sun-Sync",
    altitudeKm: 547,
    inclinationDeg: 53.0,
    velocityKms: 7.59,
    lat: 68.4,
    lon: 18.9,
    powerKw: 1.98,
    prevPowerKw: 2.31,
    batterySoc: 86,
    thermalC: 2.1,
    signalMbps: 312,
    station: "Svalbard",
    band: "Ka-band",
    ebN0Db: 14.2,
    elevationDeg: 41.6,
    ber: "1.2e-9",
    autonomyPct: 84,
    modelFile: "/models/satellites/sentinel-6.glb",
    nativeDiag: 7.13,
    calloutTitle: "SOLAR ARRAY WARNING",
    calloutNote: "Performance degradation · Array B",
    planeDeg: 14,
    phaseDeg: 28,
  },
  {
    id: "SVB-3",
    name: "Svalbard Relay-3",
    mission: "Polar Ka-Band Downlink",
    status: "nominal",
    orbitType: "LEO · Polar",
    altitudeKm: 562,
    inclinationDeg: 97.6,
    velocityKms: 7.58,
    lat: 74.1,
    lon: 15.6,
    powerKw: 2.44,
    prevPowerKw: 2.46,
    batterySoc: 92,
    thermalC: -1.4,
    signalMbps: 312,
    station: "Svalbard",
    band: "Ka-band",
    ebN0Db: 15.8,
    elevationDeg: 54.2,
    ber: "6.4e-10",
    autonomyPct: 91,
    modelFile: "/models/satellites/icesat-2.glb",
    nativeDiag: 8.77,
    calloutTitle: "DOWNLINK LOCKED",
    calloutNote: "High-rate Ka-band pass active",
    planeDeg: 62,
    phaseDeg: 112,
  },
  {
    id: "AP-04",
    name: "Aphelion-04",
    mission: "Multispectral Atmospheric",
    status: "nominal",
    orbitType: "LEO · Inclined",
    altitudeKm: 545,
    inclinationDeg: 53.0,
    velocityKms: 7.59,
    lat: 21.8,
    lon: 78.4,
    powerKw: 2.28,
    prevPowerKw: 2.29,
    batterySoc: 89,
    thermalC: 1.6,
    signalMbps: 286,
    station: "Bengaluru",
    band: "X-band",
    ebN0Db: 13.4,
    elevationDeg: 36.8,
    ber: "2.1e-9",
    autonomyPct: 88,
    modelFile: "/models/satellites/suomi-npp.glb",
    nativeDiag: 10.12,
    calloutTitle: "NOMINAL PASS",
    calloutNote: "Thermal & ADCS within band",
    planeDeg: 108,
    phaseDeg: 208,
  },
  {
    id: "AP-12",
    name: "Aphelion-12",
    mission: "Precipitation & Radar",
    status: "critical",
    orbitType: "LEO · Low-Inc",
    altitudeKm: 541,
    inclinationDeg: 53.0,
    velocityKms: 7.59,
    lat: -14.2,
    lon: 114.6,
    powerKw: 1.42,
    prevPowerKw: 2.18,
    batterySoc: 54,
    thermalC: 8.7,
    signalMbps: 148,
    station: "Perth",
    band: "S-band",
    ebN0Db: 9.1,
    elevationDeg: 19.4,
    ber: "4.8e-7",
    autonomyPct: 62,
    modelFile: "/models/satellites/gpm.glb",
    nativeDiag: 41305.29,
    calloutTitle: "SAFE MODE ACTIVE",
    calloutNote: "Attitude hold · ground review required",
    planeDeg: 152,
    phaseDeg: 310,
  },
  {
    id: "AP-19",
    name: "Aphelion-19",
    mission: "Radar Calibration Node",
    status: "nominal",
    orbitType: "LEO · Sun-Sync",
    altitudeKm: 551,
    inclinationDeg: 53.0,
    velocityKms: 7.58,
    lat: 43.2,
    lon: -6.4,
    powerKw: 2.34,
    prevPowerKw: 2.33,
    batterySoc: 94,
    thermalC: 0.8,
    signalMbps: 304,
    station: "Maspalomas",
    band: "Ka-band",
    ebN0Db: 14.9,
    elevationDeg: 48.1,
    ber: "9.0e-10",
    autonomyPct: 90,
    modelFile: "/models/satellites/radarsat-1.glb",
    nativeDiag: 168.31,
    calloutTitle: "CALIBRATION NOMINAL",
    calloutNote: "Zero drift detected on SAR bus",
    planeDeg: 28,
    phaseDeg: 245,
  },
];

export const CONSTELLATION_NODES = Array.from({ length: 24 }, (_, idx) => {
  const num = idx + 1;
  const id = `AP-${String(num).padStart(2, "0")}`;
  const plane = idx % 3;
  const slot = Math.floor(idx / 3);
  const angleDeg = (slot * 45 + plane * 18) % 360;
  let status: SatStatus = "nominal";
  if (num === 7) status = "warning";
  if (num === 12) status = "critical";
  return { id, num, plane, angleDeg, status };
});

export const DOWNLINK_SERIES = [
  { t: "00:00", mbps: 248, ebn0: 12.1 },
  { t: "02:00", mbps: 262, ebn0: 12.7 },
  { t: "04:00", mbps: 279, ebn0: 13.1 },
  { t: "06:00", mbps: 266, ebn0: 12.6 },
  { t: "08:00", mbps: 294, ebn0: 13.8 },
  { t: "10:00", mbps: 308, ebn0: 14.0 },
  { t: "12:00", mbps: 301, ebn0: 13.9 },
  { t: "14:00", mbps: 312, ebn0: 14.2 },
];

export const SUBSYSTEM_HEALTH: SubsystemItem[] = [
  { name: "Power", statusText: "Array B", detail: "14% degradation", pct: 86, tone: "warning" },
  { name: "Thermal", statusText: "In band", detail: "+2.1 °C", pct: 94, tone: "nominal" },
  { name: "Communications", statusText: "Link up", detail: "99.1%", pct: 99, tone: "nominal" },
  { name: "ADCS", statusText: "Pointing err", detail: "0.04°", pct: 96, tone: "nominal" },
  { name: "Propulsion", statusText: "Reserve", detail: "62%", pct: 62, tone: "nominal" },
];

export const INITIAL_EVENTS: MissionEvent[] = [
  {
    id: "evt-1",
    title: "Array B output reduced",
    detail: "Solar current dropped 1.98 kW vs 2.31 kW nominal",
    timestamp: "14:18:04 UTC",
    satId: "AP-07",
    severity: "warning",
    acknowledged: false,
  },
  {
    id: "evt-2",
    title: "AOS signal acquired",
    detail: "Svalbard Ka-band lock at 41.6° elevation",
    timestamp: "14:12:41 UTC",
    satId: "SVB-3",
    severity: "info",
    acknowledged: true,
  },
  {
    id: "evt-3",
    title: "Entered safe mode",
    detail: "Reaction wheel saturation triggered attitude hold",
    timestamp: "13:57:19 UTC",
    satId: "AP-12",
    severity: "critical",
    acknowledged: false,
  },
  {
    id: "evt-4",
    title: "Command batch acknowledged",
    detail: "18 ephemeris updates verified on bus",
    timestamp: "13:41:09 UTC",
    satId: "AP-04",
    severity: "info",
    acknowledged: true,
  },
  {
    id: "evt-5",
    title: "Momentum dump complete",
    detail: "Magnetorquer cycle cleared 0.14 Nms bias",
    timestamp: "13:15:52 UTC",
    satId: "AP-19",
    severity: "info",
    acknowledged: true,
  },
];

export const POWER_WEEKLY = [
  { day: "Mon", generated: 118, consumed: 101, anomaly: false },
  { day: "Tue", generated: 121, consumed: 99, anomaly: false },
  { day: "Wed", generated: 116, consumed: 102, anomaly: false },
  { day: "Thu", generated: 119, consumed: 98, anomaly: false },
  { day: "Fri", generated: 104, consumed: 101, anomaly: true },
  { day: "Sat", generated: 122, consumed: 97, anomaly: false },
  { day: "Sun", generated: 112, consumed: 96, anomaly: false, active: true },
];
// Sum check: generated = 118+121+116+119+104+122+112 = 812 kWh
// Sum check: consumed  = 101+99+102+98+101+97+96 = 694 kWh

export const GROUND_STATIONS: GroundStation[] = [
  { id: "GS-SVB", name: "Svalbard", region: "Norway · Arctic", lat: "78.23° N", lon: "15.39° E", band: "Ka / X / S", status: "nominal", utilizationPct: 88, activePass: "SVB-3 (312 Mbps)", snrDb: 15.8, nextAos: "14:46 UTC" },
  { id: "GS-BLR", name: "Bengaluru", region: "India · South", lat: "13.03° N", lon: "77.57° E", band: "Ka / X", status: "nominal", utilizationPct: 74, activePass: "AP-04 (286 Mbps)", snrDb: 13.4, nextAos: "14:52 UTC" },
  { id: "GS-PRT", name: "Perth", region: "Australia · West", lat: "31.80° S", lon: "115.88° E", band: "S / X", status: "warning", utilizationPct: 61, activePass: "AP-12 (recovery)", snrDb: 9.1, nextAos: "15:08 UTC" },
  { id: "GS-MSP", name: "Maspalomas", region: "Spain · Atlantic", lat: "27.76° N", lon: "15.63° W", band: "Ka / X", status: "nominal", utilizationPct: 69, activePass: "AP-19 (304 Mbps)", snrDb: 14.9, nextAos: "15:19 UTC" },
];

export const ACTIVE_MISSIONS = [
  { id: "MSN-204", name: "Polar SAR Sweep", window: "14:00–16:30 UTC", lead: "AP-07", coveragePct: 78, status: "warning" as SatStatus, objective: "Arctic sea-ice backscatter corridor" },
  { id: "MSN-205", name: "Ka-Band Relay Test", window: "14:10–15:10 UTC", lead: "SVB-3", coveragePct: 96, status: "nominal" as SatStatus, objective: "Burst transfer benchmark @ 312 Mbps" },
  { id: "MSN-206", name: "Equatorial Limb Scan", window: "15:00–17:45 UTC", lead: "AP-04", coveragePct: 44, status: "nominal" as SatStatus, objective: "Aerosol optical depth calibration" },
  { id: "MSN-207", name: "Safe-Mode Recovery", window: "Immediate", lead: "AP-12", coveragePct: 22, status: "critical" as SatStatus, objective: "Wheel desaturation & beacon check" },
];
