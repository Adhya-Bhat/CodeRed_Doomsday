"use client";

import { useEffect } from "react";

/**
 * Lightweight zero-re-render cursor tracker (inspired by ieeesjce.org tile shadows &
 * motion-primitives Spotlight/Tilt). Drives pure CSS custom properties (--mx, --my, --rx, --ry,
 * --sx, --sy, --spot-active) on the hovered tile inside a single passive rAF-throttled listener.
 * Automatically disabled on touch devices and when prefers-reduced-motion is enabled.
 */
const TILE_SELECTOR = ".spot-tile, .motion-card-lift";

function resetTile(el: HTMLElement) {
  el.style.setProperty("--spot-active", "0");
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
  el.style.setProperty("--sx", "0px");
  el.style.setProperty("--sy", "4px");
}

export function CursorGlowTracker() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    let activeEl: HTMLElement | null = null;
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    const update = () => {
      raf = 0;
      const target = document.elementFromPoint(lastX, lastY) as HTMLElement | null;
      const tile = target ? (target.closest(TILE_SELECTOR) as HTMLElement | null) : null;

      if (activeEl && activeEl !== tile) {
        resetTile(activeEl);
      }
      activeEl = tile;
      if (!tile) return;

      const rect = tile.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const x = lastX - rect.left;
      const y = lastY - rect.top;
      const nx = Math.max(-1, Math.min(1, (x / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, (y / rect.height) * 2 - 1));

      tile.style.setProperty("--mx", `${x.toFixed(1)}px`);
      tile.style.setProperty("--my", `${y.toFixed(1)}px`);
      tile.style.setProperty("--spot-active", "1");

      // Subtle restrained 3D tilt (stronger on small tiles, gentler on wide benchmark cards)
      const scaleTilt = rect.width > 520 ? 1.1 : rect.width > 300 ? 1.8 : 2.6;
      tile.style.setProperty("--ry", `${(nx * scaleTilt).toFixed(2)}deg`);
      tile.style.setProperty("--rx", `${(-ny * scaleTilt).toFixed(2)}deg`);

      // Directional shadow cast AWAY from the cursor (tactile floating tile feel)
      const sx = (-nx * 9).toFixed(1);
      const sy = (-ny * 9 + 5).toFixed(1);
      tile.style.setProperty("--sx", `${sx}px`);
      tile.style.setProperty("--sy", `${sy}px`);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const onLeave = () => {
      if (activeEl) {
        resetTile(activeEl);
        activeEl = null;
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      if (activeEl) resetTile(activeEl);
    };
  }, []);

  return null;
}
