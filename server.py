"""Local, offline command server: serves the dashboard and the scenario data. No cloud calls.

    python server.py            # then open http://localhost:8000
"""
import os
import subprocess
import sys
import threading

from fastapi import Body, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "outputs", "demo")
WEB = os.path.join(ROOT, "web")

app = FastAPI(title="Indigenous SDA command server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)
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


@app.post("/api/anomaly")
def anomaly_demo(dv: float = 0.5, direction: str = "along"):
    """Live: simulate one unannounced burn among 60 tracked objects and try to detect it (a few seconds)."""
    from sda import anomaly
    if direction not in ("along", "cross", "radial") or not 0 <= dv <= 20:
        return JSONResponse({"error": "direction must be along, cross or radial; dv 0 to 20 m/s"}, status_code=400)
    return anomaly.demo(dv, direction)


@app.get("/api/anomaly/table")
def anomaly_table():
    path = os.path.join(ROOT, "outputs", "report", "anomaly.json")
    if not os.path.exists(path):
        return JSONResponse({"error": "run: python -m sda.anomaly"}, status_code=404)
    return FileResponse(path)


# ---------------------------------------------------------------------------
# Indigenous SDA Dual Real-World AI Endpoints (MAD-LEO + ESA + Orbital Intelligence)
# ---------------------------------------------------------------------------

def _oi_layer():
    from models.orbital_intelligence import OrbitalIntelligenceLayer
    return OrbitalIntelligenceLayer()


@app.get("/api/models/madleo/status")
def madleo_status():
    return _oi_layer().status()["models"]["madleo"]


@app.get("/api/models/madleo/metrics")
def madleo_metrics():
    path = os.path.join(ROOT, "results", "madleo_results", "metrics.json")
    if not os.path.exists(path):
        return JSONResponse({"error": "run: python models/madleo_model.py"}, status_code=404)
    return FileResponse(path)


@app.post("/api/models/madleo/predict")
def madleo_predict(payload: dict = Body(...)):
    from models.madleo_model import predict_madleo
    art = os.path.join(ROOT, "results", "madleo_results", "model_artifacts")
    if not os.path.exists(os.path.join(art, "madleo_xgboost.json")):
        return JSONResponse({"error": "MAD-LEO model artifacts missing"}, status_code=503)
    feats = payload.get("features", payload)
    if not isinstance(feats, dict):
        return JSONResponse({"error": "features must be a JSON object"}, status_code=400)
    try:
        return predict_madleo(feats, art)
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


@app.get("/api/models/esa/status")
def esa_status():
    return _oi_layer().status()["models"]["esa"]


@app.get("/api/models/esa/metrics")
def esa_metrics():
    path = os.path.join(ROOT, "results", "esa_results", "metrics.json")
    if not os.path.exists(path):
        return JSONResponse({"error": "run: python models/esa_model.py"}, status_code=404)
    return FileResponse(path)


@app.post("/api/models/esa/predict")
def esa_predict(payload: dict = Body(...)):
    from models.esa_model import predict_esa
    art = os.path.join(ROOT, "results", "esa_results", "model_artifacts")
    if not os.path.exists(os.path.join(art, "esa_model.json")):
        return JSONResponse({"error": "ESA model artifacts missing"}, status_code=503)
    feats = payload.get("features", payload)
    if not isinstance(feats, dict):
        return JSONResponse({"error": "features must be a JSON object"}, status_code=400)
    try:
        return predict_esa(feats, art)
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


@app.get("/api/orbital-intelligence/status")
def oi_status():
    return _oi_layer().status()


@app.post("/api/orbital-intelligence/assess")
def oi_assess(payload: dict = Body(...)):
    try:
        sat_id = payload.get("satellite_id")
        return _oi_layer().assess(
            satellite_id=sat_id,
            tle_features=payload.get("tle_features"),
            cdm_features=payload.get("cdm_features"),
            post_maneuver_state_available=bool(payload.get("post_maneuver_state_available", False)),
            observation_window=payload.get("observation_window"),
        )
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=500)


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
