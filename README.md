# CodeRed_Doomsday – Indigenous Space Domain Awareness

Our project for CODERED'26 (Startup Track, Sahasranshu Technologies), by Team Doomsday.

**Live demo:** https://adhya-bhat.github.io/CodeRed_Doomsday/

The idea is simple: India should have its own system that keeps track of satellites and debris in Low Earth Orbit, warns when two objects are actually going to collide, and doesn't flood the operators with false alarms. It also shouldn't depend on another country's catalogue. Think of it as air traffic control, but for LEO.

Getting real tracking data isn't possible for us, so we built the whole thing on a simulated sky. That turned out to be useful, because we know the ground truth. We can count exactly how many false alarms each method raises and how many real collisions it misses.

## Screenshots

The main view: every tracked object around the globe, and our ranked alerts for the next 24 hours on the right.

![Dashboard](images/dashboard.jpg)

Clicking an alert flies the globe to the encounter. This one is one of our Indian satellites against a debris piece. The small plot shows the 20 m collision zone (red) and where the debris could be (blue). This event was flagged as uncertain at first, so the system booked LiDAR passes by itself, and the uncertainty dropped from about 469 m to 23 m. The bars at the bottom are the SHAP reasons behind the AI's call.

![Alert detail with LiDAR tasking](images/alert_detail.jpg)

The same day using the old TLE + 5 km rule, with the simulation's ground truth switched on. Almost every one of its 240 alerts turns out to be a pass that was actually safe.

![Baseline alerts with ground truth](images/baseline_truth.jpg)

The benchmark tab, with results averaged over 4 test days.

![Benchmark](images/benchmark_tab.jpg)

## What it does

1. Creates a sky of around 1,270 objects (payloads, debris, rocket bodies) with realistic orbits: J2, atmospheric drag, all of it. We also add a handful of planned close encounters so we have something to catch: 8 actual collisions, 8 dangerous near misses and a bunch of "looks scary but is fine" passes.
2. Simulates our own sensors in India observing that sky for 12 hours: 2 radars, 2 optical telescopes and 2 LiDAR stations.
3. Combines all the measurements with a Kalman filter. Each object gets a position, a velocity and an uncertainty, and the filter also corrects the drag value, which is what makes catalogue predictions drift.
4. Looks 24 hours ahead and finds close approaches. A KD-tree means we don't have to check every pair. Then it calculates the probability of collision for each one.
5. If the system isn't sure about an event, it schedules a LiDAR pass on those objects before the close approach and recalculates. We call this the closed loop.
6. An XGBoost model ranks the events, and SHAP shows why each alert was raised, so the operator isn't just trusting a black box.
7. Everything shows up on a 3D globe dashboard (CesiumJS) that runs completely offline.

## Results

We trained on 6 simulated days and tested on 4 different ones. The "old way" here is what's mostly done today: take the TLE catalogue and alert if the predicted miss distance is under 5 km.

| | Alerts/day | False alerts/day | Collisions caught |
|---|---|---|---|
| Old way (TLE + 5 km rule) | 242 | 226.5 | 31 / 32 |
| Our full system | 21 | 4.8 | 32 / 32 |

That's roughly 98% fewer false alerts, and we didn't miss a single collision (the TLE method missed one). Some other numbers we got:

- The fused orbits are about 12x more accurate than the catalogue: ~109 m vs ~1.3 km median error.
- 99.6% of objects were inside their own 3-sigma uncertainty, so the filter isn't lying about how confident it is.
- The KD-tree only checked about 0.02% of the pairs a brute-force search would.

A "false alert" here means an alert on a pass that actually missed by more than 200 m. A "collision" means the objects came within 20 m.

To be clear, all of these numbers are from simulation. The full breakdown is in `outputs/report/benchmark.md`.

One thing we noticed: with just the LiDAR re-check and the probability, false alerts go down to 0.5 a day, but it stays quiet on a few dangerous near misses. Adding the AI brings those back for about 4 extra alerts a day. We felt that trade was worth it.

## Running it yourself

You need Python 3.10 or newer. No GPU and no internet needed once it's installed.

```bash
git clone https://github.com/Adhya-Bhat/CodeRed_Doomsday.git
cd CodeRed_Doomsday
python -m venv .venv
.venv\Scripts\activate          # on Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
python server.py
```

Then open http://localhost:8000.

The results are already in the `outputs` folder, so the dashboard works straight away. If you want to run the simulation again:

```bash
python run_pipeline.py --quick    # small version, takes ~3 min
python run_pipeline.py            # full version, ~12 min
```

Note: `--quick` overwrites the demo data with a smaller run, so the numbers will be different from the ones above.

On Windows, if activating the venv gives a "running scripts is disabled" error, run this once:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

We also added a Dockerfile, since the plan is to run this on local servers with no cloud:

```bash
docker compose up --build
```

### If the 3D globe doesn't load

The globe uses WebGL, so it needs graphics acceleration turned on in your browser. If it's off, you'll see a message where the globe should be (older versions showed an "Error constructing CesiumWidget" popup). The alerts, baseline and benchmark panels still work either way.

To fix it in Chrome or Edge:

1. Go to Settings → System and turn on "Use graphics acceleration when available".
2. Relaunch the browser.
3. Open `chrome://gpu` (or `edge://gpu`) and check that WebGL says "Hardware accelerated".

If it still doesn't work, try updating your graphics driver or using a different browser. On laptops with two GPUs it can also help to set the browser to "High performance" in Windows Settings → System → Display → Graphics.

### Using real TLE data

You can download a TLE file from CelesTrak and run:

```bash
python run_pipeline.py --tle yourfile.tle
```

The real orbits become the background population (Indian satellites like CARTOSAT and RISAT get flagged automatically). The planned encounters are still added on top so there's something to score against.

## Folder structure

```
sda/            the main code
  dynamics.py     orbit propagation (J2 + drag)
  catalog.py      synthetic catalogue, TLE loader, planned encounters
  sensors.py      radar / optical / LiDAR models
  fusion.py       Kalman filter
  screening.py    KD-tree close approach search
  pc.py           probability of collision
  simulate.py     runs one full scenario, including LiDAR tasking
  triage.py       XGBoost + SHAP
  metrics.py      scoring against ground truth
  export.py       data for the dashboard
web/            dashboard (HTML/JS + CesiumJS bundled for offline use)
outputs/        results, trained model, demo data
run_pipeline.py simulate -> train -> test -> export
server.py       local FastAPI server
```

## Tech stack

Python, NumPy, SciPy, sgp4, scikit-learn, XGBoost, SHAP, FastAPI, CesiumJS and Docker. GitHub Pages hosts the live demo.

## What's still missing / next steps

- Track association. Right now every simulated measurement already knows which object it belongs to. A real system has to work that out itself (gating + assignment).
- A physics-informed neural network that learns the leftover orbit errors. At the moment the physics does most of the work and the ML only ranks.
- Better sensor models: weather, real site locations and proper angles-only optical processing.
- Comparing catalogues automatically (Space-Track, CelesTrak, NETRA).
- A planner that suggests the avoidance manoeuvre using the least fuel.
- A Kessler-cascade simulation, to see how bad a chain reaction could get.

## Team

Team Doomsday: Adhya Bhat M, Thejas S, Amruth S, Hemanth B Kumar
