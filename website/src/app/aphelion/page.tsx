import { DashboardLayout } from "@/components/MissionControl/DashboardLayout";

export const metadata = {
  title: "APHELION — Satellite Mission Control Dashboard",
  description:
    "Aerospace satellite telemetry and mission-control interface featuring interactive 3D NASA spacecraft visualization over Earth (simulated demonstration telemetry).",
};

export default function AphelionPage() {
  return <DashboardLayout />;
}
