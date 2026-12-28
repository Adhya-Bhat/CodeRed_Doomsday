"""Laptop side of the ground station. Reads the ESP32 over USB and shows it live. Works offline.

    pip install pyserial
    python ground_dashboard.py            # finds the port itself
    python ground_dashboard.py COM5       # or name it
    python ground_dashboard.py --fake     # made-up data, to check the page without any hardware

Then open http://localhost:8001. Close the Arduino Serial Monitor first: only one program can use the port.
"""
import json, math, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOCK = threading.Lock()
D = {"source": "starting", "last": 0, "trk": None, "sat": {}, "log": []}
PORT = {"ser": None}


def note(text):
    D["log"] = ([{"time": time.strftime("%H:%M:%S"), "text": text}] + D["log"])[:40]


def handle(line):
    try:
        m = json.loads(line)
    except ValueError:
        return                                   # boot messages and half lines
    if not isinstance(m, dict):
        return
    with LOCK:
        D["last"] = time.time()
        if m.get("t") == "trk":
            old = D["trk"] or {"on": 0, "fine": 0}
            if m["on"] and not old["on"]:
                note("Debris detected")
            if m["on"] and m["fine"] and not old["fine"]:
                note("Second sensor tasked: track refined")
            if not m["on"] and old["on"]:
                note("Debris left the area")
            D["trk"] = m
        elif m.get("t") == "sat":
            old = D["sat"].get(str(m["id"]), {}).get("st")
            if m["st"] != old:
                extra = f", burn {m['dv']:+.2f} m/s" if m["st"] in ("ALERT", "AVOIDED") and m["dv"] else ""
                note(f"SAT{m['id']}: {m['st']}{extra}")
            D["sat"][str(m["id"])] = {**m, "seen": time.time()}
        elif m.get("t") == "msg":
            note(m["m"])


def read_serial(name):
    import serial
    from serial.tools import list_ports
    while True:
        try:
            port = name or next((p.device for p in list_ports.comports()
                                 if any(k in (p.description + p.device).upper() for k in ("CP210", "CH34", "CH910", "USB", "ACM"))), None)
            if not port:
                D["source"] = "no ESP32 found on USB"; time.sleep(2); continue
            with serial.Serial(port, 115200, timeout=1) as s:
                PORT["ser"] = s; D["source"] = port
                while True:
                    handle(s.readline().decode("utf-8", "ignore").strip())
        except (OSError, serial.SerialException) as e:
            PORT["ser"] = None; D["source"] = f"disconnected ({type(e).__name__})"; time.sleep(2)


def fake():
    D["source"] = "FAKE DATA"
    t0 = time.time()
    while True:
        t = (time.time() - t0) % 30
        on = t > 4; fine = t > 8; hit = t > 12
        x = -19 + 14 * math.cos(t / 6); C = [2.0, .4, .8] if fine else [22, -9, 4]
        handle(json.dumps(dict(t="trk", on=int(on), fine=int(fine), x=x, y=43, C=C)))
        st = "SAFE" if not on else "UNCERTAIN" if not hit else "ALERT" if t < 15 else "AVOIDED"
        handle(json.dumps(dict(t="sat", id=1, st=st, auto=0, pc=3e-2 if on else 0, miss=60, sig=36 if fine else 92,
                               dv=.03 if hit else 0, pc2=1e-9 if hit else 0, miss2=230 if hit else 9999, us=21000)))
        handle(json.dumps(dict(t="sat", id=2, st="SAFE", auto=0, pc=0, miss=700, sig=36, dv=0, pc2=0, miss2=9999, us=900)))
        time.sleep(1)


PAGE = r"""<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Ground station</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#e8ecf5;font:16px system-ui,sans-serif}header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;padding:14px 20px;border-bottom:1px solid #263050}
h1{font-size:20px;margin:0}main{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr);gap:16px;padding:16px 20px}@media(max-width:850px){main{grid-template-columns:minmax(0,1fr)}}
.c{background:#131a30;border:1px solid #263050;border-radius:10px;padding:14px}svg{width:100%;display:block}.s{font-size:26px;font-weight:700}.m{color:#a9b4cf;font-size:14px}
.SAFE{color:#5fd68b}.UNCERTAIN{color:#ffce54}.ALERT{color:#ff7b7b}.AVOIDED{color:#7fc4ff}.r{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #263050;padding:5px 0}.r b{font-variant-numeric:tabular-nums}
#side{display:grid;gap:16px;align-content:start}#log div{padding:3px 0}button{margin-left:auto;background:#22305c;color:#fff;border:1px solid #42548c;border-radius:8px;padding:9px 14px;font:inherit;cursor:pointer}text{fill:#a9b4cf;font:2.4px system-ui}
</style><header><h1>Ground station</h1><span class=m id=src></span><button id=cal>Calibrate (remove debris first)</button></header>
<main><div class=c><svg id=map viewBox="-42 -62 84 68" role=img aria-label="Map of the table: sensors, satellites and debris"></svg><div class=m>1 cm on the table = 20 m at closest approach. The ellipse is the 2-sigma uncertainty.</div></div><div id=side></div></main>
<script>
const S={1:[-19,44],2:[19,44]},W={SAFE:"Safe",UNCERTAIN:"Uncertain: asking for a better track",ALERT:"Alert: planning a burn",AVOIDED:"Burn done, risk removed"},col={SAFE:"#5fd68b",UNCERTAIN:"#ffce54",ALERT:"#ff7b7b",AVOIDED:"#7fc4ff"};
const pc=v=>v<=0?"0":v<1e-12?"< 1e-12":v.toExponential(1),row=(a,b)=>`<div class=r><span class=m>${a}</span><b>${b}</b></div>`,esc=s=>String(s).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
function draw(d){const now=d.now,live=now-d.last<4;src.textContent=(live?"Live: ":"No data: ")+d.source;
let g="";for(const r of[20,40,60])g+=`<circle cx=-25 cy=0 r=${r} fill=none stroke=#263050 stroke-width=.3 />`;
const t=d.trk,on=live&&t&&t.on;
g+=`<rect x=-27 y=-1.5 width=4 height=3 fill=#5fd68b /><text x=-25 y=5 text-anchor=middle>Radar A</text><rect x=23 y=-1.5 width=4 height=3 fill=${on&&t.fine?"#ff9d5c":"#66708c"} /><text x=25 y=5 text-anchor=middle>Sensor B${on&&t.fine?" (tasked)":""}</text>`;
if(on&&t.fine)g+=`<line x1=25 y1=-1.5 x2=${t.x} y2=${-t.y} stroke=#ff9d5c stroke-width=.4 stroke-dasharray="1 1" />`;
for(const i of[1,2]){const s=d.sat[i],ok=s&&now-s.seen<4,c=ok?col[s.st]:"#66708c",[x,y]=S[i];g+=`<rect x=${x-2} y=${-y-2} width=4 height=4 fill=${c} /><rect x=${x-7} y=${-y-1} width=4 height=2 fill=${c} opacity=.6 /><rect x=${x+3} y=${-y-1} width=4 height=2 fill=${c} opacity=.6 /><text x=${x} y=${-y-5.5} text-anchor=middle>SAT${i}</text>`}
if(on){const[a,b,c]=t.C,m=(a+c)/2,q=Math.hypot((a-c)/2,b),r1=2*Math.sqrt(m+q),r2=2*Math.sqrt(Math.max(m-q,.01)),an=-Math.atan2(2*b,a-c)/2*57.2958;
g+=`<ellipse cx=${t.x} cy=${-t.y} rx=${r1} ry=${r2} transform="rotate(${an} ${t.x} ${-t.y})" fill=#ff7b7b22 stroke=#ff7b7b stroke-width=.4 /><circle cx=${t.x} cy=${-t.y} r=1.3 fill=#ff7b7b />`}
map.innerHTML=g;let h="";for(const i of[1,2]){const s=d.sat[i],ok=s&&now-s.seen<4;h+=`<div class=c><div class=m>Satellite ${i}</div>`+(ok?`<div class="s ${s.st}">${W[s.st]}</div>`+row("Collision probability",pc(s.pc))+row("Predicted miss",s.miss>9000?"-":s.miss+" m")+row("Uncertainty",s.sig?s.sig+" m":"-")+(s.dv?row("Burn chosen on board",(s.dv>0?"+":"")+s.dv.toFixed(2)+" m/s")+row("After the burn",pc(s.pc2)+", "+s.miss2+" m"):"")+row("Computed on the ESP32 in",(s.us/1000).toFixed(1)+" ms"):`<div class=s>No link</div>`)+"</div>"}
h+=`<div class=c id=log><div class=m>Events</div>${d.log.slice(0,9).map(e=>`<div><span class=m>${e.time}</span> ${esc(e.text)}</div>`).join("")}</div>`;side.innerHTML=h}
const src=document.getElementById("src"),map=document.getElementById("map"),side=document.getElementById("side");
document.getElementById("cal").onclick=()=>fetch("/calibrate",{method:"POST"});
setInterval(()=>fetch("/state").then(r=>r.json()).then(draw).catch(()=>src.textContent="Dashboard program stopped"),400);
</script>"""


class H(BaseHTTPRequestHandler):
    def send(self, body, kind):
        self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Cache-Control", "no-store")
        self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        if self.path == "/state":
            with LOCK:
                body = json.dumps({**D, "now": time.time()}).encode()
            self.send(body, "application/json")
        else:
            self.send(PAGE.encode(), "text/html; charset=utf-8")

    def do_POST(self):
        if self.path == "/calibrate" and PORT["ser"]:
            PORT["ser"].write(b"c")
        self.send(b"{}", "application/json")

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--fake" in args:
        threading.Thread(target=fake, daemon=True).start()
    else:
        try:
            import serial  # noqa: F401
        except ImportError:
            sys.exit("Run this first:  pip install pyserial")
        threading.Thread(target=read_serial, args=(args[0] if args else None,), daemon=True).start()
    print("Ground station: http://localhost:8001   (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", 8001), H).serve_forever()
