import { SiteHeader } from "@/components/navigation/SiteHeader";
import { DualAiValidationView } from "@/components/ai-validation/DualAiValidationView";

export const metadata = {
  title: "Dual Real-World ML Validation — Indigenous SDA / CodeRed Doomsday",
  description:
    "Beginner-friendly, evidence-backed guide to the MAD-LEO real maneuver detector, ESA conjunction-risk predictor, SHAP explainability, leakage prevention, and shared orbital intelligence layer.",
};

export default function AiValidationPage() {
  return (
    <div className="min-h-screen bg-[#05070B] text-[#F2F5F7]">
      <SiteHeader />
      <main>
        <DualAiValidationView />
      </main>
    </div>
  );
}
