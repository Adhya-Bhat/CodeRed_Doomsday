"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Maximize2, Minimize2, Search, X } from "lucide-react";
import type { MissionEvent, NavTab, SatelliteProfile } from "./aphelionData";

const TABS: NavTab[] = ["Overview", "Missions", "Fleet", "Ground Stations", "Reports"];

interface Props {
  activeTab: NavTab;
  onTabChange: (t: NavTab) => void;
  satellites: SatelliteProfile[];
  onSelectSat: (id: string) => void;
  events: MissionEvent[];
  onAcknowledge: (id: string) => void;
  framedMode: boolean;
  onToggleFrame: () => void;
}

export function TopNavigation({
  activeTab,
  onTabChange,
  satellites,
  onSelectSat,
  events,
  onAcknowledge,
  framedMode,
  onToggleFrame,
}: Props) {
  const [utcText, setUtcText] = useState("14:21:08");
  const [metText, setMetText] = useState("041:18:22");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    const startMs = Date.now();
    const tick = () => {
      const d = new Date();
      setUtcText(d.toISOString().slice(11, 19));
      const elapsed = Math.floor((Date.now() - startMs) / 1000) + 41 * 3600 + 18 * 60 + 22;
      const hh = String(Math.floor(elapsed / 3600)).padStart(3, "0");
      const mm = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0");
      const ss = String(elapsed % 60).padStart(2, "0");
      setMetText(`${hh}:${mm}:${ss}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const unackCount = events.filter((e) => !e.acknowledged).length;
  const filteredSats = satellites.filter(
    (s) =>
      s.id.toLowerCase().includes(query.toLowerCase()) ||
      s.name.toLowerCase().includes(query.toLowerCase()) ||
      s.station.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#303640]/80 bg-[#07090D]/90 px-4 py-2.5 backdrop-blur-md lg:px-5">
      {/* Left: Brand + Clocks + Status */}
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#303640] bg-[#11151B]">
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
              <ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-24 12 12)" stroke="#B7F34B" strokeWidth="1.5" />
              <circle cx="12" cy="12" r="2.2" fill="#F5F7FA" />
              <circle cx="19.3" cy="8.5" r="1.4" fill="#B7F34B" />
            </svg>
          </span>
          <div className="leading-tight">
            <div className="text-[13px] font-semibold tracking-[0.2em] text-[#F5F7FA]">APHELION</div>
            <div className="aphelion-mono flex items-center gap-1.5 text-[9.5px] text-[#6F7884]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#B7F34B]" />
              <span>SIM TELEMETRY</span>
            </div>
          </div>
        </div>

        <div className="hidden h-7 w-px bg-[#303640]/80 sm:block" />

        <div className="aphelion-mono hidden items-center gap-4 text-[10.5px] xl:flex">
          <div>
            <span className="mr-1.5 text-[#6F7884]">UTC</span>
            <span className="text-[#F5F7FA]">{utcText}</span>
          </div>
          <div>
            <span className="mr-1.5 text-[#6F7884]">MET</span>
            <span className="text-[#A0A7B1]">{metText}</span>
          </div>
        </div>
      </div>

      {/* Center: Rounded Navigation Capsule */}
      <nav
        aria-label="Mission Control navigation"
        className="order-3 flex w-full items-center gap-0.5 overflow-x-auto rounded-full border border-[#303640]/80 bg-[#0E1218] p-1 md:order-2 md:w-auto"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => onTabChange(tab)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-all duration-150 ${
                active
                  ? "bg-[#F5F7FA] text-[#050609] shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
                  : "text-[#A0A7B1] hover:bg-white/[0.06] hover:text-[#F5F7FA]"
              }`}
            >
              {tab}
            </button>
          );
        })}
      </nav>

      {/* Right: Search, Frame toggle, Notifications, Operator */}
      <div className="order-2 flex items-center gap-2 md:order-3">
        <button
          type="button"
          onClick={() => {
            setSearchOpen((v) => !v);
            setNotifOpen(false);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-[#303640]/80 bg-[#11151B] text-[#A0A7B1] transition-colors hover:border-[#4D5666] hover:text-[#F5F7FA]"
          aria-label="Search satellites"
        >
          <Search className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleFrame}
          title={framedMode ? "Expand full console" : "View presentation frame"}
          className="hidden h-8 w-8 items-center justify-center rounded-full border border-[#303640]/80 bg-[#11151B] text-[#A0A7B1] transition-colors hover:border-[#4D5666] hover:text-[#F5F7FA] lg:flex"
          aria-label={framedMode ? "Expand full console" : "Switch to floating frame"}
        >
          {framedMode ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setSearchOpen(false);
            }}
            className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[#303640]/80 bg-[#11151B] text-[#A0A7B1] transition-colors hover:border-[#4D5666] hover:text-[#F5F7FA]"
            aria-label="Open notifications"
          >
            <Bell className="h-3.5 w-3.5" />
            {unackCount > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#B7F34B] ring-2 ring-[#07090D]" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-[16px] border border-[#303640] bg-[#11151B]/96 p-3 shadow-2xl backdrop-blur-xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="aphelion-mono text-[10px] uppercase tracking-[0.12em] text-[#A0A7B1]">
                  Unacknowledged ({unackCount})
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-[#6F7884] hover:text-[#F5F7FA]"
                  aria-label="Close notifications"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {events.slice(0, 4).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-start justify-between gap-2 rounded-[10px] border border-[#303640]/60 bg-[#0A0D12] p-2.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#F5F7FA]">{e.title}</div>
                      <div className="aphelion-mono text-[9.5px] text-[#6F7884]">
                        {e.satId} · {e.timestamp}
                      </div>
                    </div>
                    {!e.acknowledged && (
                      <button
                        type="button"
                        onClick={() => onAcknowledge(e.id)}
                        className="shrink-0 rounded border border-[#B7F34B]/40 px-2 py-0.5 text-[9.5px] text-[#B7F34B] hover:bg-[#B7F34B]/10"
                      >
                        Ack
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <Link
          href="/"
          className="hidden rounded-full border border-[#303640]/80 bg-[#11151B] px-2.5 py-1 text-[10.5px] text-[#A0A7B1] transition-colors hover:border-[#4D5666] hover:text-[#F5F7FA] sm:inline-block"
        >
          CodeRed
        </Link>

        <div className="hidden items-center gap-2 border-l border-[#303640]/80 pl-2.5 sm:flex">
          <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#303640] bg-[#171C23] aphelion-mono text-[10px] font-semibold text-[#F5F7FA]">
            EV
          </div>
          <div className="hidden leading-tight 2xl:block">
            <div className="text-[11px] font-medium text-[#F5F7FA]">E. Vance</div>
            <div className="text-[9.5px] text-[#6F7884]">Flight Director</div>
          </div>
        </div>
      </div>

      {/* Inline Search Popover */}
      {searchOpen && (
        <div className="absolute top-[58px] right-4 z-40 w-72 rounded-[14px] border border-[#303640] bg-[#11151B]/96 p-2.5 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-2 rounded-lg border border-[#303640] bg-[#07090D] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#6F7884]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search satellite or station..."
              className="w-full bg-transparent text-[11.5px] text-[#F5F7FA] outline-none placeholder:text-[#6F7884]"
            />
            <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
              <X className="h-3.5 w-3.5 text-[#6F7884]" />
            </button>
          </div>
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {filteredSats.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onSelectSat(s.id);
                  setSearchOpen(false);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] hover:bg-white/[0.06]"
              >
                <span>
                  <span className="aphelion-mono text-[#F5F7FA]">{s.id}</span>{" "}
                  <span className="text-[#A0A7B1]">{s.station}</span>
                </span>
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    background:
                      s.status === "nominal" ? "#B7F34B" : s.status === "warning" ? "#F5B942" : "#F05B59",
                  }}
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
