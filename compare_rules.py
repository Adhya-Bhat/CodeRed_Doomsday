"""Does the AI beat simple rules? Uses the scenarios cached by run_pipeline.py, so run that first.

    python run_pipeline.py            # once, fills outputs/cache
    python compare_rules.py           # writes outputs/report/rules.md

The miss-distance cut-off is chosen on the TRAINING scenarios only, then scored once on the held-out ones.
"""
import glob
import os
import pickle
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(ROOT, "outputs", "cache")


def load(seeds, tag):
    out = []
    for s in seeds:
        hits = [f for f in glob.glob(os.path.join(CACHE, f"seed{s}_*_{tag}*.pkl"))]
        if not hits:
            sys.exit(f"No cached result for seed {s}. Run: python run_pipeline.py")
        out.append(pickle.load(open(max(hits, key=os.path.getmtime), "rb")))
    return out


def score(runs, rule):
    caught = danger = false = coll = ncoll = 0
    for r in runs:
        a, t = rule(r), r["fused_true_miss"]
        caught += int((a & (t < .2)).sum()); false += int((a & (t >= .2)).sum()); coll += int((a & (t < .02)).sum())
        danger += int((r["truth_events"]["miss_km"] < .2).sum()); ncoll += int((r["truth_events"]["miss_km"] < .02).sum())
    return caught, danger, coll, ncoll, false / len(runs)


pc = lambda r: r["features"]["log10_pc"] >= -4
near = lambda T: (lambda r: pc(r) | (r["features"]["miss_km"] < T))
train, test = load(range(1, 7), "nomodel"), load(range(42, 46), "model")
# smallest cut-off that catches as many dangerous training passes as any cut-off up to 1 km does
grid = [round(.1 + .05 * k, 2) for k in range(19)]
n_danger = sum(int((r["fused_true_miss"] < .2).sum()) for r in train)
best = max(score(train, near(T))[0] for T in grid)
cut = next(T for T in grid if score(train, near(T))[0] == best)
ai = lambda r: pc(r) | (r["ai_prob"] >= r["threshold"])
for T in grid:
    c, _, _, _, f = score(train, near(T)); print(f"  training: miss < {T:.2f} km catches {c}/{n_danger}, {f:.1f} false/day")
L = ["# Rule or AI?", "", "| System | Dangerous passes caught | Collisions caught | False alerts / day |", "|---|---:|---:|---:|"]
for name, rule in (("Pc >= 1e-4 only", pc), (f"Pc >= 1e-4 or miss < {cut} km (cut-off from training)", near(cut)), ("Pc >= 1e-4 or AI", ai)):
    c, d, k, nk, f = score(test, rule); L.append(f"| {name} | {c}/{d} | {k}/{nk} | {f:.2f} |")
open(os.path.join(ROOT, "outputs", "report", "rules.md"), "w").write("\n".join(L) + "\n")
print("\n".join(L))
