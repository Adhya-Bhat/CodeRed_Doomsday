# 3-D Satellite Asset Inventory

Source directory (kept **100% untouched**): `C:\Users\abhid\Downloads\3d models`  
Total audited: **32 files** (`30` `.glb`, `2` `.usdz`), `112.94 MB`.

## Bundled for Browser Delivery (`public/models/satellites/` — 18 GLBs, 12.64 MB)
`radarsat-1.glb` (0.06 MB), `sac-c.glb` (0.07 MB), `tdrs-a.glb` (0.09 MB), `swas.glb` (0.14 MB), `trmm.glb` (0.19 MB), `tess-a.glb` (0.20 MB), `cloudsat-a.glb` (0.26 MB), `hinode.glb` (0.26 MB), `aim.glb` (0.31 MB), `goes.glb` (0.32 MB), `cubesat-mirata.glb` (0.42 MB), `ssl-1300.glb` (0.49 MB), `calipso.glb` (0.51 MB), `icesat-2.glb` (1.43 MB), `cygnss.glb` (1.55 MB), `sentinel-6.glb` (2.01 MB), `gpm.glb` (2.15 MB), `suomi-npp.glb` (2.18 MB).

## Kept in Source Folder (Excluded from Vercel Bundle for Fast Load)
- `ISS_stationary.glb` (`42.43 MB`), `ISS_stationary.usdz` (`15.97 MB`) — oversized for initial web delivery.
- `moon_small.glb` (`13.16 MB`), `Moon_NASA_LRO_Flat_Small.usdz` (`12.03 MB`).
- Secondary variants (`TDRS B/C/D/E`, `TESS B`, `ICESat A/B`, `QuikSCAT 4.26 MB`, `POES`, `ACRIMSAT`).

## Procedural Debris (`src/lib/three/debris-geometry.ts`)
540 tumbling `InstancedMesh` objects across 6 distinct silhouettes:
1. Aluminum shards (artificial)
2. Torn solar-panel fragments (artificial)
3. Structural beams (artificial)
4. Hexagonal fasteners / bolts (artificial)
5. Crinkled MLI thermal foil (artificial)
6. Rough silicate micrometeoroids (natural — **classified separately**)
