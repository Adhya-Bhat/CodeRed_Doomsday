import type { Metadata } from "next";
import { IBM_Plex_Mono, Instrument_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { CursorGlowTracker } from "@/components/shared/CursorGlowTracker";
import "./globals.css";

const displayFont = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const monoFont = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const aphelionSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-aphelion-sans",
  display: "swap",
});

const aphelionMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-aphelion-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CodeRed Doomsday — Indigenous Space Domain Awareness",
  description:
    "Interactive 3D Space Domain Awareness experience and CesiumJS mission-control platform built by Team Doomsday (Sahasranshu Technologies).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${monoFont.variable} ${aphelionSans.variable} ${aphelionMono.variable}`}
    >
      <body className="min-h-screen bg-[#05070B] text-[#F2F5F7] selection:bg-[#C8F36B] selection:text-[#070A0F]">
        <CursorGlowTracker />
        {children}
      </body>
    </html>
  );
}
