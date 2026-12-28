# Vercel Deployment Guide

1. Deploy **directly from `CodeRed_Doomsday_WebExperience/`** (independent Next.js App Router project — original `CodeRed_Doomsday` repo stays untouched).
2. Optional environment variables in Vercel Project Settings (all optional — site works in verified-snapshot mode with zero env vars!):
   - `NEXT_PUBLIC_CESIUM_ION_ACCESS_TOKEN` — upgrades `/mission-control` to Cesium World Terrain + ion imagery.
   - `NEXT_PUBLIC_SIMULATION_API_URL` — connects live `POST /api/anomaly` to an external `server.py` Docker host.
   - `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — enables optional RLS operator workspace tables (`supabase/migrations/001_operator_workspace.sql`).
3. Do **not** run the ~12-minute Python simulation inside a Vercel Hobby serverless function.
