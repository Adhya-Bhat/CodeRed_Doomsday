# Phase 0 Bundle Manifest (`C:\Users\abhid\Downloads\Person1_simulation`)

*(Evidence level: Verified file listing)*

Note: The supplied path `C:\Users\abhid\Downloads\Person1_simulation` is an extracted directory containing a nested wrapper folder `Person1_simulation\`, not a `.zip` file. Original files were left untouched.

| Member Path (relative to `C:\Users\abhid\Downloads\Person1_simulation\`) | Size (bytes) | Modified | Collision vs Repo | Phase 1 Action |
|---|---:|---|---|---|
| `Person1_simulation\compare_rules.py` | 2,463 | 2026-12-28 13:40:15 | None (new) | Copied to repo root `compare_rules.py` |
| `Person1_simulation\server.py` | 2,856 | 2026-12-28 13:40:15 | Yes (`server.py`) | Diffed with `git diff --no-index --ignore-cr-at-eol`: zero branch-specific edits lost; clean strict superset adding `FileResponse`, `POST /api/anomaly`, `GET /api/anomaly/table` |
| `Person1_simulation\sda\anomaly.py` | 6,611 | 2026-12-28 13:40:15 | None (new) | Copied to `sda/anomaly.py` (root resolution verified) |
| `Person1_simulation\web\anomaly.js` | 5,179 | 2026-12-28 13:40:15 | None (new) | Copied to `web/anomaly.js` |
| `Person1_simulation\web\index.html` | 4,093 | 2026-12-28 13:40:15 | Yes (`web/index.html`) | Diffed with `git diff --no-index --ignore-cr-at-eol`: zero branch-specific edits lost; clean strict superset adding `Anomalies` tab button, `#tab-anomaly`, and `<script src="anomaly.js"></script>` after `app.js` |
| `Person1_simulation\outputs\report\anomaly.json` | 1,204 | 2026-12-28 13:40:15 | Reference baseline | **NOT copied** — retained outside repo for Phase 3 comparison |
| `Person1_simulation\outputs\report\anomaly.md` | 495 | 2026-12-28 13:40:15 | Reference baseline | **NOT copied** — retained outside repo for Phase 3 comparison |
| `Person1_simulation\outputs\report\rules.md` | 281 | 2026-12-28 13:40:15 | Reference baseline | **NOT copied** — retained outside repo for Phase 3 comparison |

## Phase 1 Static Validation
- `py_compile server.py compare_rules.py sda/anomaly.py` → exit `0`
- `import server, sda.anomaly` → OK; `dirname(dirname(abspath(sda.anomaly.__file__)))` resolved to `C:\Users\abhid\Downloads\CodeRed_Doomsday-main\CodeRed_Doomsday` (`matches cwd: True`).
