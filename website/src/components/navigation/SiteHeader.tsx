"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Radar } from "lucide-react";

export function SiteHeader() {
  const pathname = usePathname();
  const isDashboard = pathname === "/mission-control";
  const isAiGuide = pathname === "/ai-validation";

  return (
    <header className="fixed top-0 right-0 left-0 z-40 flex h-16 items-center justify-between border-b border-white/10 bg-[#070A0F]/80 px-5 backdrop-blur-md lg:px-8">
      <Link href="/" className="flex items-center gap-3 text-[#F2F5F7] transition-opacity hover:opacity-85">
        <span className="flex h-8 w-8 items-center justify-center rounded border border-[#C8F36B]/40 bg-[#C8F36B]/10 text-[#C8F36B]">
          <Radar className="h-4 w-4" />
        </span>
        <div className="leading-tight">
          <div className="font-mono-tech text-xs font-semibold tracking-[0.14em] text-[#F2F5F7]">
            CODERED <span className="text-[#C8F36B]">/</span> DOOMSDAY
          </div>
          <div className="text-[10px] tracking-[0.06em] text-[#93A2B1]">Indigenous Space Domain Awareness</div>
        </div>
      </Link>

      {!isDashboard && (
        <nav className="hidden items-center gap-6 text-xs text-[#93A2B1] md:flex">
          <a href={isAiGuide ? "/#overview" : "#overview"} className="transition-colors hover:text-[#F2F5F7]">
            Overview
          </a>
          <a href={isAiGuide ? "/#debris" : "#debris"} className="transition-colors hover:text-[#F2F5F7]">
            Debris
          </a>
          <a href={isAiGuide ? "/#sensors" : "#sensors"} className="transition-colors hover:text-[#F2F5F7]">
            Methodology
          </a>
          <a href={isAiGuide ? "/#benchmarks" : "#benchmarks"} className="transition-colors hover:text-[#F2F5F7]">
            Benchmarks
          </a>
          <Link
            href="/ai-validation"
            className={`transition-colors ${isAiGuide ? "font-semibold text-[#C8F36B]" : "text-[#69D8EA] hover:text-[#F2F5F7]"}`}
          >
            Dual AI
          </Link>
          <a href={isAiGuide ? "/#achievements" : "#achievements"} className="transition-colors hover:text-[#F2F5F7]">
            Built
          </a>
        </nav>
      )}

      <div className="flex items-center gap-3">
        {isDashboard ? (
          <>
            <Link
              href="/ai-validation"
              className="hidden rounded border border-[#69D8EA]/35 bg-[#69D8EA]/10 px-3 py-1.5 text-xs text-[#69D8EA] transition-colors hover:border-[#69D8EA]/60 sm:inline-block"
            >
              Dual AI Guide
            </Link>
            <Link
              href="/"
              className="rounded border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-[#F2F5F7] transition-colors hover:border-[#C8F36B]/40 hover:text-[#C8F36B]"
            >
              ← Experience
            </Link>
          </>
        ) : (
          <Link
            href="/mission-control"
            className="whitespace-nowrap rounded bg-[#C8F36B] px-3.5 py-1.5 text-xs font-semibold text-[#070A0F] transition-opacity hover:opacity-90"
          >
            Mission Control
          </Link>
        )}
      </div>
    </header>
  );
}
