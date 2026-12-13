"""Local, offline command server: serves the dashboard and the scenario data. No cloud calls.

    python server.py            # then open http://localhost:8000
"""
import os
import subprocess
import sys
import threading

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "outputs", "demo")
WEB = os.path.join(ROOT, "web")

app = FastAPI(title="Indigenous SDA command server")
_job = {"running": False, "log": ""}


@app.get("/api/health")
def health():
    return {"ok": True, "data_ready": os.path.exists(os.path.join(DATA, "events.json")),
            "pipeline_running": _job["running"]}


@app.post("/api/rerun")
def rerun(quick: bool = True, seed_offset: int = 0):
    """Re-run the pipeline in the background (quick mode by default)."""
    if _job["running"]:
        return JSONResponse({"status": "already running"}, status_code=409)

    def work():
        _job["running"] = True
        cmd = [sys.executable, os.path.join(ROOT, "run_pipeline.py")] + (["--quick"] if quick else [])
        if seed_offset:
            cmd += ["--test-seeds", str(42 + seed_offset)]
        p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        _job["log"] = p.stdout[-4000:] + p.stderr[-2000:]
        _job["running"] = False

    threading.Thread(target=work, daemon=True).start()
    return {"status": "started"}


@app.get("/api/rerun/log")
def rerun_log():
    return {"running": _job["running"], "log": _job["log"]}


os.makedirs(DATA, exist_ok=True)
app.mount("/data", StaticFiles(directory=DATA), name="data")
app.mount("/", StaticFiles(directory=WEB, html=True), name="web")

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    if not os.path.exists(os.path.join(DATA, "events.json")):
        print("No scenario data yet - run:  python run_pipeline.py --quick")
    print(f"Dashboard: http://localhost:{port}")
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=port, log_level="warning")
