# Phase 0 Environment Audit

*(Evidence level: Verified command output)*

- **OS:** Microsoft Windows 11 Home (10.0.26300, 64-bit)
- **Shell:** Windows PowerShell 5.1
- **Repository path:** `C:\Users\abhid\Downloads\CodeRed_Doomsday-main\CodeRed_Doomsday`
- **Python executable:** `C:\Users\abhid\Downloads\CodeRed_Doomsday-main\CodeRed_Doomsday\.venv\Scripts\python.exe`
- **Python version:** Python 3.15.2
- **Node.js version:** v24.21.0
- **Free disk space (`C:`):** 27.23 GB (230.16 GB used)
- **Offline Cesium bundle (`web/vendor/cesium/Cesium.js`):** Present (`True`)
- **Playwright availability:** System Python has `playwright` installed (`channel="chrome"` used with local Google Chrome; `.venv` does not have `playwright`).
- **Port status:** During initial Phase 2 verification, `127.0.0.1:8000` was occupied by an older pre-integration `server.py` (PID `29928`), so Phase 2 testing ran on `PORT=8001`. After the server restart at 15:07 IST, both `8000` and `8001` are free.
- **Orchestration capability note:** `invoke_subagent` is not declared in this session's toolset (after server restart). Per operating rules, specialist engineering roles are executed as clearly separated workstreams using parallel independent file reads and shell commands rather than pretending separate sub-agents were spawned. (Note: an earlier Chrome `browser` sub-agent attempt prior to restart failed because Chrome remote debugging was not enabled on `DevToolsActivePort`.)

## Key Package Versions (`.venv`)

| Package | Version |
|---|---|
| `numpy` | 2.5.5 |
| `scipy` | 1.18.1 |
| `sgp4` | 2.27 |
| `scikit-learn` | 1.10.0 |
| `xgboost` | 3.5.0 |
| `shap` | 0.54.1 |
| `matplotlib` | 3.11.2 |
| `fastapi` | 0.169.1 |
| `uvicorn` | 0.58.0 |
| `pandas` | 3.1.2 |
| `pillow` | 13.0.0 |
| `pydantic` | 2.14.4 |
| `starlette` | 1.11.2 |
