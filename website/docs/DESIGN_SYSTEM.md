# Design System — CodeRed Doomsday Web Experience

## Creative Direction
Aerospace mission-control aesthetic blending **cinematic planetary depth** (`/`) with **dense, calm, optical-grade telemetry panels** (`/mission-control`). No generic SaaS cards, no neon purple/cyan glow, no decorative blur blobs, no fake status controls.

## Colour Tokens
| Token | Hex | Role |
|---|---|---|
| `--bg-void` | `#05070B` | Deep space canvas |
| `--bg-primary` | `#070A0F` | Primary page surface |
| `--bg-secondary` | `#0D131B` | Panels / elevated surfaces |
| `--bg-elevated` | `#141D27` | Hover / active cards / drawers |
| `--ink-primary` | `#F2F5F7` | Primary headings & data |
| `--ink-secondary` | `#93A2B1` | Body copy & descriptions |
| `--ink-muted` | `#5C6B7A` | Micro-labels & axis ticks |
| `--accent-lime` | `#C8F36B` | Primary actions, positive state, selection |
| `--accent-cyan` | `#69D8EA` | Telemetry, sensor rays, optical/LiDAR |
| `--status-warn` | `#FFB454` | Watch / uncertain / `IND-*` assets |
| `--status-crit` | `#FF626A` | Critical collision alert (`ALERT`) |
| `--border-hair` | `rgba(210, 224, 240, 0.11)` | Crisp 1 px structural rules |

## Typography
- **Display / UI:** `Space Grotesk` / `Inter`? **No** — avoid `Inter`/`Space Grotesk` monoculture per design-craft rule! Use **`Instrument Sans`** (crisp architectural neo-grotesk, wide tracking control) + **`IBM Plex Mono`** (authentic aerospace/engineering tabular telemetry, coordinates, timestamps, `Pc`, `TCA`).
- **Tabular numbers:** `font-variant-numeric: tabular-nums` enforced on all KPIs, tables, coordinates, and countdowns.

## Motion Grammar
- **Smooth scroll:** `Lenis` synchronized cleanly with `GSAP ScrollTrigger` on `/` only.
- **3-D camera choreography:** Single master WebGL `<Canvas>` fixed behind scroll chapters (`0` → `1` progress mapped across 11 narrative acts — Earth intro, orbital shells, real NASA GLB fleet, procedural debris field + natural micrometeoroids, collision encounter, Indian sensor beams, closed-loop LiDAR retask, AI explainability, scientific comparison, architecture, CTA).
- **Reduced motion:** Full `prefers-reduced-motion` fallback disables scroll camera sweeps and orbital rotation while keeping content readable.
- **UI transitions:** `140–220 ms`, `cubic-bezier(0.23, 1, 0.32, 1)`, GPU-only (`transform`, `opacity`).
