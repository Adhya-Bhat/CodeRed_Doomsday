import type { Metadata } from "next";
import { CursorGlowTracker } from "@/components/shared/CursorGlowTracker";
import "./globals.css";

export const metadata: Metadata = {
  title: "CodeRed Doomsday — Indigenous Space Domain Awareness",
  description:
    "Interactive 3D Space Domain Awareness experience and CesiumJS mission-control platform built by Team Doomsday (Sahasranshu Technologies).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#05070B] text-[#F2F5F7] selection:bg-[#C8F36B] selection:text-[#070A0F]">
        <CursorGlowTracker />
        {children}
      </body>
    </html>
  );
}
