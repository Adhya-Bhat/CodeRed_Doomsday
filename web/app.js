/* Indigenous SDA - command dashboard.
 * Reads data/meta.json, events.json, baseline.json, benchmark.json, scene.czml (written by run_pipeline.py).
 */
"use strict";

const S = { meta: null, events: [], baseline: [], bench: null, viewer: null, ds: null,
            filter: "actionable", selected: null, truth: false, highlighted: [], link: null };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtPc = (p) => (p <= 0 || p < 1e-20) ? "&lt;1e-20" : p >= 0.01 ? p.toFixed(3) : p.toExponential(1).replace("e-", "e-");
const fmtM = (m) => m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m";
const fmtT = (iso) => iso.replace("T", " ").replace("Z", " UTC");
const isProt = (n) => n.startsWith("IND-");
const nm = (n) => isProt(n) ? `<span class="ind">&#9733; ${esc(n)}</span>` : esc(n);

async function getJSON(p) { const r = await fetch(p); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); }

async function init() {
  try {
    [S.meta, S.events, S.baseline] = await Promise.all([getJSON("data/meta.json"), getJSON("data/events.json"), getJSON("data/baseline.json")]);
    S.bench = await getJSON("data/benchmark.json").catch(() => null);
  } catch (e) {
    $("event-list").innerHTML = `<div class="summary">Could not load scenario data (${esc(e.message)}).<br>Run <b>python run_pipeline.py</b> first, then <b>python server.py</b>.</div>`;
    return;
  }
  renderKPIs(); renderAlerts(); renderBaseline(); renderBench(); renderAbout();
  wireUI();
}

/* ------------------------------------------------------------------ KPIs */
function renderKPIs() {
  const sc = S.meta.scores, b = sc.baseline, f = sc.full || sc.fusion_pc_lidar;
  const red = b.false_alerts ? Math.round(100 * (1 - f.false_alerts / b.false_alerts)) : 0;
  $("kpis").innerHTML = [
    ["Objects tracked", S.meta.n_objects.toLocaleString(), ""],
    ["Baseline alerts / 24 h", b.alerts, "bad"],
    ["Our alerts / 24 h", f.alerts, "good"],
    ["False alerts cut", red + "%", "good"],
    ["Collisions caught", `${f.collisions_caught}/${f.collisions}`, ""],
  ].map(([l, v, c]) => `<div class="kpi ${c}"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
}

/* ------------------------------------------------------------------ our alerts list */
function filtered() {
  const f = S.filter;
  return S.events.filter((e) =>
    f === "all" ? true :
    f === "actionable" ? e.status !== "CLEAR" :
    f === "ALERT" ? e.status === "ALERT" :
    f === "tasked" ? e.tasked :
    f === "protected" ? e.protected : true);
}

function renderAlerts() {
  const sc = S.meta.scores, f = sc.full || sc.fusion_pc_lidar;
  const nA = S.events.filter((e) => e.status === "ALERT").length;
  const nW = S.events.filter((e) => e.status === "WATCH").length;
  const nT = S.events.filter((e) => e.tasked).length;
  $("alerts-summary").innerHTML =
    `Screened <b>${S.meta.n_screened_fused}</b> close approaches in the next 24 h. ` +
    `<b>${nA}</b> need action, <b>${nW}</b> on watch. LiDAR re-observed <b>${S.meta.n_tasked}</b> uncertain objects ` +
    `(${nT} events re-assessed).` +
    (S.truth ? `<br>Ground truth: ${f.false_alerts} false alert(s); ${f.collisions_caught}/${f.collisions} collisions caught.` : "");
  const rows = filtered().map((e) => {
    const st = e.status === "CLEAR" && e.tasked ? "CLEAR" : e.status;
    const label = st === "CLEAR" ? "CLEARED" : st;
    const tr = S.truth ? `<span class="truth t-${e.truth.category}">${e.truth.category} ${fmtM(e.truth.miss_m)}</span>` : "";
    return `<div class="row ${S.selected && S.selected.id === e.id ? "selected" : ""}" data-id="${e.id}">
      <span class="status s-${st}">${label}</span>
      <div class="names">${nm(e.name_i)} &times; ${nm(e.name_j)}</div>
      <div class="pc">${e.status === "ALERT" && e.after.pc < S.meta.cfg.pc_alert && e.ai_prob != null
          ? `AI-flagged ${(100 * e.ai_prob).toFixed(0)}%` : `Pc ${fmtPc(e.after.pc)}`}</div>
      <div class="meta">TCA ${fmtT(e.tca).slice(11, 20)} (+${e.hours_to_tca.toFixed(1)} h) &middot; miss ${fmtM(e.after.miss_m)} &middot; ` +
      `&sigma; ${fmtM(e.after.sig_major_m)}${e.ai_prob != null ? ` &middot; AI ${(100 * e.ai_prob).toFixed(0)}%` : ""}` +
      `${e.tasked ? " &middot; LiDAR" : ""}${tr}</div></div>`;
  });
  $("event-list").innerHTML = rows.join("") || `<div class="summary">No events in this filter.</div>`;
}

/* ------------------------------------------------------------------ baseline list */
function renderBaseline() {
  const b = S.meta.scores.baseline;
  $("baseline-summary").innerHTML =
    `The catalogue-only approach (TLE orbits, alert if predicted miss &lt; 5 km) raises <b>${b.alerts}</b> alerts in the same 24 h.` +
    (S.truth ? `<br>Ground truth: <b>${b.false_alerts}</b> of them were false alarms (true miss &gt; 200 m).`
             : `<br>Tick <i>Reveal simulation ground truth</i> to see how many were real.`);
  $("baseline-list").innerHTML = S.baseline.map((e) => {
    const tr = S.truth ? `<span class="truth t-${e.truth.category}">${e.truth.category} ${fmtM(e.truth.miss_m)}</span>` : "";
    return `<div class="row" style="cursor:default"><span class="status s-BASE">TLE</span>
      <div class="names">${nm(e.name_i)} &times; ${nm(e.name_j)}</div><div class="pc">${e.miss_km.toFixed(2)} km</div>
      <div class="meta">TCA ${fmtT(e.tca).slice(11, 20)} &middot; predicted miss ${e.miss_km.toFixed(2)} km${tr}</div></div>`;
  }).join("");
}

/* ------------------------------------------------------------------ benchmark */
const SYS = [["baseline", "Baseline: TLE + 5 km rule"], ["fusion_pc", "Fusion + Pc"],
             ["fusion_pc_lidar", "+ LiDAR tasking"], ["full", "Full system (+ AI)"]];

function renderBench() {
  if (!S.bench) { $("bench").innerHTML = `<div class="summary">benchmark.json not found.</div>`; return; }
  const A = S.bench.aggregate, n = S.bench.test_seeds.length;
  const keys = SYS.filter(([k]) => A[k]);
  const b = A.baseline, f = A.full || A.fusion_pc_lidar;
  const red = Math.round(100 * (1 - f.false_alerts_per_day / b.false_alerts_per_day));
  const maxFA = Math.max(...keys.map(([k]) => A[k].false_alerts_per_day));
  const bars = keys.map(([k, l]) => `<div class="bar-row"><div>${l}</div>
      <div class="bar-track"><div class="bar-fill ${k === "baseline" ? "base" : ""}" style="width:${Math.max(0.6, 100 * A[k].false_alerts_per_day / maxFA)}%"></div></div>
      <div style="text-align:right">${A[k].false_alerts_per_day.toFixed(1)}</div></div>`).join("");
  const pct = (x) => x == null ? "-" : Math.round(100 * x) + "%";
  const rows = keys.map(([k, l]) => `<tr class="${k === "baseline" ? "base" : "ours"}"><td>${l}</td>
      <td>${A[k].alerts_per_day.toFixed(1)}</td><td>${A[k].false_alerts_per_day.toFixed(1)}</td>
      <td>${A[k].collisions_caught}/${A[k].collisions}</td><td>${A[k].dangerous_caught}/${A[k].dangerous}</td><td>${pct(A[k].precision)}</td></tr>`).join("");
  const acc = S.bench.accuracy_demo, ss = S.bench.screen_stats_demo;
  $("bench").innerHTML = `
    <div class="note">${n} held-out simulated 24-hour scenarios &middot; ~${S.bench.n_objects} objects each</div>
    <div class="headline"><span>${red}%</span> fewer false alerts</div>
    <div class="note">${b.false_alerts_per_day.toFixed(0)} &rarr; ${f.false_alerts_per_day.toFixed(1)} per day, catching ${f.collisions_caught}/${f.collisions} collisions (baseline ${b.collisions_caught}/${b.collisions}).</div>
    <h3>False alerts per day</h3><div class="bars">${bars}</div>
    <h3>Full results</h3>
    <table class="bench"><thead><tr><th>System</th><th>Alerts/day</th><th>False/day</th><th>Collisions</th><th>&lt;200 m</th><th>Precision</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>Orbit accuracy (demo scenario, median)</h3>
    <div class="kv">
      <div>Position error now: fused</div><div>${Math.round(1000 * acc.median_err_now_fused_km)} m</div>
      <div>Position error now: catalogue</div><div>${Math.round(1000 * acc.median_err_now_catalog_km)} m</div>
      <div>24 h ahead: fused</div><div>${Math.round(1000 * acc.median_err_24h_fused_km)} m</div>
      <div>24 h ahead: catalogue</div><div>${Math.round(1000 * acc.median_err_24h_catalog_km)} m</div>
      <div>Objects inside their 3&sigma; bound</div><div>${(100 * acc.frac_within_3sigma_now).toFixed(1)}%</div>
    </div>
    <h3>KD-tree screening</h3>
    <div class="kv"><div>Brute-force pair checks</div><div>${ss.brute_force_pairs.toLocaleString()}</div>
      <div>KD-tree pair checks</div><div>${ss.kdtree_pairs.toLocaleString()}</div>
      <div>Work avoided</div><div>${(100 - 100 * ss.kdtree_pairs / ss.brute_force_pairs).toFixed(3)}%</div></div>
    <h3>Definitions</h3>
    <div class="note"><b>Collision</b>: true miss &lt; 20 m (hard-body radius), must be alerted. <b>Dangerous</b>: true miss &lt; 200 m, an alert is fair.
    <b>False alert</b>: alert on a pass that truly missed by 200 m or more. All numbers above come from simulation with known ground truth.</div>
    <div id="esa-bench"></div>`;
  getJSON("data/esa_summary.json").then((e) => {
    const r = e.rule_1e6, m = e.model_own_thr, eq = e.model_top_178;
    const ci = e.f2_diff_95ci;
    const escPct = (100 * e.transitions_esa.escalation_rate_given_init_low).toFixed(2);
    const synEscPct = (100 * e.transitions_syn.escalation_rate_given_init_low).toFixed(2);
    const el = $("esa-bench"); if (!el) return;
    el.innerHTML = `
      <h3 style="margin-top:16px">Real-data check &middot; <span style="color:#5eead4">ESA 2015&ndash;2019</span> (separate domain)</h3>
      <div class="note">Held-out <b>${e.test_events.toLocaleString()}</b> real conjunction events (${e.test_high} ended log10(Pc)&ge;&minus;6; base rate ${(100 * e.test_high / e.test_events).toFixed(1)}% vs ${(100 * e.train_high / e.train_events).toFixed(2)}% train = <b>${e.prior_shift_ratio}&times; shift</b>). Predictions use CDMs &ge;2 d before TCA. Do not pool with simulated miss&lt;200 m metrics.</div>
      <table class="bench"><thead><tr><th>System</th><th>Alerts</th><th>Caught</th><th>False</th><th>Prec</th><th>F2</th></tr></thead><tbody>
        <tr class="base"><td>Pc &ge; 1e-6 rule</td><td>${r.alerts}</td><td>${r.caught}/${e.test_high}</td><td>${r.false_alerts}</td><td>${Math.round(100 * r.precision)}%</td><td>${r.f2.toFixed(3)}</td></tr>
        <tr class="ours"><td>XGB (thr=0.08)</td><td>${m.alerts}</td><td>${m.caught}/${e.test_high}</td><td>${m.false_alerts}</td><td>${Math.round(100 * m.precision)}%</td><td>${m.f2.toFixed(3)}</td></tr>
        <tr class="ours"><td>XGB (top-${eq.alerts})</td><td>${eq.alerts}</td><td>${eq.caught}/${e.test_high}</td><td>${eq.false_alerts}</td><td>${Math.round(100 * eq.precision)}%</td><td>${eq.f2.toFixed(3)}</td></tr>
      </tbody></table>
      <div class="kv" style="margin-top:6px">
        <div>PR-AUC (model / rule)</div><div>${e.pr_auc_model.toFixed(3)} / ${e.pr_auc_rule.toFixed(3)}</div>
        <div>F2 gain 95% CI (equal alerts)</div><div>${ci.lo >= 0 ? "+" : ""}${ci.lo.toFixed(3)} to ${ci.hi >= 0 ? "+" : ""}${ci.hi.toFixed(3)}</div>
        <div>Brier (raw / Bayes shift*)</div><div>${e.brier_raw.toFixed(4)} / ${e.brier_bayes_oracle.toFixed(4)}</div>
        <div>Low&rarr;high @1e-6 (ESA / sim)</div><div>${escPct}% / ${synEscPct}%</div>
      </div>
      <div class="note" style="margin-top:4px">Source: ESA Collision Avoidance Challenge (doi:${esc(e.doi)}, ${esc(e.license)}). *Oracle prior-shift diagnostic only; raw CDMs not bundled.</div>`;
  }).catch(() => {});
}

/* ------------------------------------------------------------------ scenario info */
function renderAbout() {
  const m = S.meta, sc = m.sensor_counts;
  const sites = m.sites.map((s) => `<div>${esc(s.name)} <span style="color:var(--ink-3)">(${s.kind})</span></div><div>${(sc[s.name] || 0).toLocaleString()} obs</div>`).join("");
  $("about").innerHTML = `
    <div class="summary">Simulated scenario (seed ${m.seed}). Sensors observe from <b>${fmtT(m.epoch)}</b> to <b>${fmtT(m.t_now)}</b>;
    the system then predicts and screens the next 24 h to <b>${fmtT(m.window_end)}</b>. Catalogue source: <b>${esc(m.source)}</b>.</div>
    <h3>Catalogue</h3><div class="kv">${Object.entries(m.n_by_type).map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("")}
      <div>Indian assets (protected)</div><div>${m.n_protected}</div><div>Objects observed while tracking</div><div>${m.n_observed}</div></div>
    <h3>Sensor network (all in India)</h3><div class="kv">${sites}</div>
    <h3>Closed-loop tasking</h3><div class="kv"><div>Uncertain events</div><div>${m.n_uncertain}</div>
      <div>Objects re-observed by LiDAR</div><div>${m.n_tasked}</div><div>Requested but no pass before TCA</div><div>${m.n_task_no_pass}</div></div>
    <h3>Decision rules</h3><div class="kv"><div>Hard-body radius</div><div>${m.cfg.hbr_km * 1000} m</div>
      <div>Alert if Pc &ge;</div><div>${m.cfg.pc_alert}</div><div>AI triage threshold</div><div>${(+m.threshold).toFixed(2)}</div>
      <div>Baseline alert if TLE miss &lt;</div><div>${m.cfg.baseline_alert_km} km</div></div>
    <p class="note">3-D globe: ${esc(window.__cesiumSource || "loading")}. Positions shown are the system's fused predictions.</p>`;
}

/* ------------------------------------------------------------------ detail drawer */
function ellipse(C) {
  const a = C[0][0], b = C[0][1], c = C[1][1];
  const t = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  const l1 = (a + c) / 2 + t, l2 = Math.max((a + c) / 2 - t, 0);
  return { rx: Math.sqrt(l1), ry: Math.sqrt(l2), ang: 0.5 * Math.atan2(2 * b, a - c) * 180 / Math.PI };
}

function planeSVG(st, scaleM, hbr) {
  const W = 250, H = 210, cx = W / 2, cy = H / 2, k = (Math.min(W, H) / 2 - 12) / scaleM;
  const el = ellipse(st.C2);
  const mx = cx + st.m2[0] * k, my = cy - st.m2[1] * k;
  const e = (n, op) => `<ellipse cx="${mx}" cy="${my}" rx="${Math.max(el.rx * n * k, 1.5)}" ry="${Math.max(el.ry * n * k, 1.5)}"
      transform="rotate(${-el.ang} ${mx} ${my})" fill="rgba(51,140,237,${op})" stroke="#338ced" stroke-width="1"/>`;
  const tick = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((t) => t <= scaleM * 0.6) || 10;
  return `<svg class="plane" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="#1d2840"/><line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="#1d2840"/>
    ${e(3, 0.10)}${e(1, 0.28)}
    <line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="#9aa7bd" stroke-dasharray="3 3"/>
    <circle cx="${cx}" cy="${cy}" r="${Math.max(hbr * k, 2)}" fill="rgba(235,77,77,.35)" stroke="#eb4d4d"/>
    <circle cx="${mx}" cy="${my}" r="2.5" fill="#e8edf6"/>
    <line x1="10" y1="${H - 12}" x2="${10 + tick * k}" y2="${H - 12}" stroke="#9aa7bd" stroke-width="2"/>
    <text x="10" y="${H - 17}">${tick >= 1000 ? tick / 1000 + " km" : tick + " m"}</text>
    <text x="${W - 6}" y="14" text-anchor="end">encounter plane</text>
    <text x="${cx + 6}" y="${cy + 14}" fill="#eb4d4d">20 m collision zone</text></svg>`;
}

function fmtFeat(f, v) {
  switch (f) {
    case "log10_pc": return v <= -19.9 ? "Pc ~0" : "Pc " + fmtPc(Math.pow(10, v));
    case "miss_km": return fmtM(v * 1000);
    case "mahalanobis": return v.toFixed(1) + " σ";
    case "sigma_major_km": case "sigma_minor_km": return fmtM(v * 1000);
    case "rel_speed_kms": return v.toFixed(1) + " km/s";
    case "hours_to_tca": return v.toFixed(1) + " h";
    case "max_data_age_h": return v.toFixed(1) + " h";
    case "min_obs_count": return Math.round(v) + " obs";
  }
  return v.toFixed(2);
}

function shapHTML(e) {
  if (!e.shap || !e.shap.length) return "";
  const mx = Math.max(...e.shap.map((s) => Math.abs(s.shap)), 1e-6);
  return e.shap.map((s) => {
    const w = 50 * Math.abs(s.shap) / mx, pos = s.shap > 0;
    return `<div class="shap-row"><div class="lab" title="${esc(s.label)}">${esc(s.label)}</div>
      <div class="shap-track"><div class="shap-bar" style="${pos ? `left:50%` : `left:${50 - w}%`};width:${w}%;background:var(${pos ? "--raise" : "--lower"})"></div></div>
      <div class="val">${fmtFeat(s.feature, s.value)}</div></div>`;
  }).join("") + `<div class="shap-key"><span>&larr; pushes toward safe</span><span>pushes toward threat &rarr;</span></div>`;
}

function statsHTML(st, rel) {
  return `<div class="stats">
    <div class="stat"><div class="l">Probability of collision</div><div class="v" data-k="pc">${fmtPc(st.pc)}</div></div>
    <div class="stat"><div class="l">Predicted miss</div><div class="v" data-k="miss">${fmtM(st.miss_m)}</div></div>
    <div class="stat"><div class="l">Uncertainty (1&sigma; major)</div><div class="v" data-k="sig">${fmtM(st.sig_major_m)}</div></div>
    <div class="stat"><div class="l">Relative speed</div><div class="v">${rel.toFixed(1)} <small>km/s</small></div></div></div>`;
}

const planeScale = (st) => Math.max(3 * st.sig_major_m, Math.hypot(st.m2[0], st.m2[1]), 60) * 1.15;

function openDetail(e) {
  S.selected = e;
  const scale = planeScale(e.after);
  const hbr = S.meta.cfg.hbr_km * 1000;
  const showAfter = true;
  const st = showAfter ? e.after : e.before;
  const lid = e.lidar.map((l) => l.status === "tasked"
      ? `<div>&#128308; <b>${esc(l.object)}</b>: ${l.n} laser returns from ${esc(l.site)} at ${fmtT(l.time).slice(11, 20)}</div>`
      : `<div>&#9675; <b>${esc(l.object)}</b>: ${esc(l.status)}</div>`).join("");
  const aiOnly = e.status === "ALERT" && e.after.pc < S.meta.cfg.pc_alert;
  const verdict = aiOnly ? "Alert raised by AI triage: Pc is low but the pattern matches past dangerous passes. Re-observe and review."
               : e.status === "ALERT" ? "Action recommended: plan avoidance manoeuvre"
               : e.status === "WATCH" ? "Keep watching: re-assess with next observations"
               : e.tasked ? "Cleared after LiDAR re-observation" : "No action";
  const tr = S.truth ? `<span class="truth t-${e.truth.category}">TRUTH: ${e.truth.category}, true miss ${fmtM(e.truth.miss_m)}</span>` : "";
  $("detail-body").innerHTML = `
    <div class="d-head"><span class="status s-${e.status}">${e.status === "CLEAR" ? "CLEARED" : e.status}</span>
      <div class="d-title">${nm(e.name_i)} &times; ${nm(e.name_j)}</div></div>
    <div class="d-sub">TCA ${fmtT(e.tca)} &middot; in ${e.hours_to_tca.toFixed(1)} h &middot; ${esc(e.type_i)} vs ${esc(e.type_j)}
      ${e.in_baseline_alerts ? "&middot; also flagged by baseline" : "&middot; not flagged by baseline"} ${tr}</div>
    <div class="d-grid">
      <div id="plane-wrap">${planeSVG(st, scale, hbr)}</div>
      <div>
        <div id="stats-wrap">${statsHTML(st, e.rel_speed_kms)}</div>
        <div class="section-h">Decision</div>
        <div class="lidar-box"><b>${verdict}</b>${e.ai_prob != null ? `<br>AI triage threat probability: <b>${(100 * e.ai_prob).toFixed(0)}%</b>` : ""}</div>
      </div>
    </div>
    ${e.tasked || e.lidar.length ? `<div class="section-h">Closed-loop LiDAR tasking</div>
      <div class="lidar-box">${e.tasked ? `System judged this event <b>uncertain</b> (Pc ${fmtPc(e.before.pc)}, &sigma; ${fmtM(e.before.sig_major_m)}) and ordered laser ranging:` : "LiDAR was requested:"}
        ${lid}
        ${e.tasked ? `<button class="btn primary" id="replay">&#9654; Replay tasking: before &rarr; after</button>` : ""}</div>` : ""}
    <div class="section-h">Why the AI rated it this way (SHAP)</div>
    ${shapHTML(e)}
    <button class="btn" id="fly">&#127757; Show encounter on globe</button>`;
  $("detail").classList.remove("hidden");
  if ($("replay")) $("replay").onclick = () => replay(e, hbr);
  $("fly").onclick = () => flyTo(e);
  document.querySelectorAll("#event-list .row").forEach((r) => r.classList.toggle("selected", +r.dataset.id === e.id));
  flyTo(e);
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpC(A, B, t) { return [[lerp(A[0][0], B[0][0], t), lerp(A[0][1], B[0][1], t)], [lerp(A[1][0], B[1][0], t), lerp(A[1][1], B[1][1], t)]]; }

function replay(e, hbr) {
  const s0 = Math.log(planeScale(e.before)), s1 = Math.log(planeScale(e.after));
  const t0 = performance.now(), D = 2200;
  const lp = (p) => Math.log10(Math.max(p, 1e-20));
  const frame = (now) => {
    const u = Math.min(1, Math.max(0, (now - t0 - 500) / D));
    const t = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const st = { C2: lerpC(e.before.C2, e.after.C2, t), m2: [lerp(e.before.m2[0], e.after.m2[0], t), lerp(e.before.m2[1], e.after.m2[1], t)] };
    $("plane-wrap").innerHTML = planeSVG(st, Math.exp(lerp(s0, s1, t)), hbr);
    const pc = Math.pow(10, lerp(lp(e.before.pc), lp(e.after.pc), t));
    const q = (k) => document.querySelector(`#stats-wrap [data-k="${k}"]`);
    q("pc").innerHTML = fmtPc(pc < 1.01e-20 ? 0 : pc);
    q("miss").innerHTML = fmtM(lerp(e.before.miss_m, e.after.miss_m, t));
    q("sig").innerHTML = fmtM(lerp(e.before.sig_major_m, e.after.sig_major_m, t));
    if (u < 1) requestAnimationFrame(frame);
  };
  // show "before" state first
  $("plane-wrap").innerHTML = planeSVG(e.before, planeScale(e.before), hbr);
  $("stats-wrap").innerHTML = statsHTML(e.before, e.rel_speed_kms);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ globe */
function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) { return false; }
}

function showNoWebGL() {
  const m = $("globe-msg");
  m.classList.remove("hidden");
  m.style.pointerEvents = "auto";
  m.innerHTML = `<div class="nogl"><b>3D globe needs WebGL (graphics acceleration)</b>
    <p>Your browser has it turned off, so the globe can't be drawn. Everything in the right-hand panel still works.</p>
    <p>To fix it in Chrome or Edge: Settings &rarr; System &rarr; turn on <i>Use graphics acceleration when available</i>, then relaunch the browser.
    You can check it at <code>chrome://gpu</code> or <code>edge://gpu</code> (WebGL should say "Hardware accelerated").</p></div>`;
}

function initGlobe() {
  const C = window.Cesium;
  if (!webglOK()) { showNoWebGL(); return; }
  try {
    S.viewer = new C.Viewer("globe", {
      baseLayer: C.ImageryLayer.fromProviderAsync(C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl("Assets/Textures/NaturalEarthII"))),
      baseLayerPicker: false, geocoder: false, homeButton: true, sceneModePicker: false, navigationHelpButton: false,
      fullscreenButton: false, infoBox: false, selectionIndicator: true, animation: true, timeline: true,
      terrain: undefined, shouldAnimate: true, showRenderLoopErrors: false,
    });
  } catch (err) {
    document.querySelectorAll(".cesium-widget-errorPanel").forEach((e) => e.remove());
    showNoWebGL();
    return;
  }
  const v = S.viewer;
  v.scene.globe.enableLighting = false;
  v.scene.backgroundColor = C.Color.fromCssColorString("#05070c");
  v.scene.globe.baseColor = C.Color.fromCssColorString("#0b1424");
  if (v.scene.skyAtmosphere) v.scene.skyAtmosphere.show = true;
  v.camera.setView({ destination: C.Cartesian3.fromDegrees(78, 18, 2.6e7) });
  C.CzmlDataSource.load("data/scene.czml").then((ds) => {
    S.ds = ds;
    v.dataSources.add(ds);
    v.clock.multiplier = 60;
    v.clock.shouldAnimate = true;
    $("globe-msg").classList.add("hidden");
    if (S.selected) flyTo(S.selected);
  }).catch((e) => { $("globe-msg").textContent = "Could not load scene.czml: " + e; });
  v.selectedEntityChanged.addEventListener((ent) => {
    if (!ent || !ent.id || !String(ent.id).startsWith("obj-")) return;
    const idx = +String(ent.id).slice(4);
    const ev = S.events.find((e) => (e.i === idx || e.j === idx) && e.status !== "CLEAR") || S.events.find((e) => e.i === idx || e.j === idx);
    if (ev && (!S.selected || S.selected.id !== ev.id)) openDetail(ev);
  });
  renderAbout();
}

function clearHighlight() {
  const C = window.Cesium;
  S.highlighted.forEach(({ ent, px, col }) => { ent.path = undefined; ent.point.pixelSize = px; ent.point.color = col; });
  S.highlighted = [];
  if (S.link) { S.viewer.entities.remove(S.link); S.link = null; }
}

function flyTo(e) {
  const C = window.Cesium;
  if (!S.viewer || !S.ds) return;
  clearHighlight();
  const a = S.ds.entities.getById("obj-" + e.i), b = S.ds.entities.getById("obj-" + e.j);
  if (!a || !b) return;
  const col = e.status === "ALERT" ? C.Color.fromCssColorString("#ff5a5a") : e.status === "WATCH" ? C.Color.fromCssColorString("#ffc94d") : C.Color.fromCssColorString("#6fe39a");
  [[a, C.Color.WHITE], [b, col]].forEach(([ent, c]) => {
    S.highlighted.push({ ent, px: ent.point.pixelSize, col: ent.point.color });
    ent.point.pixelSize = 10; ent.point.color = c;
    ent.path = new C.PathGraphics({ leadTime: 1500, trailTime: 1500, width: 2, resolution: 30, material: c.withAlpha(0.8) });
  });
  S.link = S.viewer.entities.add({ polyline: { positions: new C.CallbackProperty((t) => {
      const p = a.position.getValue(t), q = b.position.getValue(t); return p && q ? [p, q] : []; }, false),
    width: 1.5, material: col } });
  const tca = C.JulianDate.fromIso8601(e.tca);
  S.viewer.clock.currentTime = C.JulianDate.addSeconds(tca, -240, new C.JulianDate());
  S.viewer.clock.multiplier = 8;
  S.viewer.clock.shouldAnimate = true;
  S.viewer.trackedEntity = undefined;
  const pos = a.position.getValue(tca);
  if (pos) {
    S.viewer.camera.flyToBoundingSphere(new C.BoundingSphere(pos, 400000), { duration: 1.6,
      offset: new C.HeadingPitchRange(0, -0.6, 1600000) });
  }
}

/* ------------------------------------------------------------------ wiring */
function wireUI() {
  document.querySelectorAll(".tab").forEach((t) => t.onclick = () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    document.querySelectorAll(".tab-body").forEach((b) => b.classList.toggle("hidden", b.id !== "tab-" + t.dataset.tab));
  });
  document.querySelectorAll("#filters .chip").forEach((c) => c.onclick = () => {
    S.filter = c.dataset.f;
    document.querySelectorAll("#filters .chip").forEach((x) => x.classList.toggle("active", x === c));
    renderAlerts();
  });
  $("event-list").onclick = (ev) => {
    const r = ev.target.closest(".row"); if (!r) return;
    openDetail(S.events.find((e) => e.id === +r.dataset.id));
  };
  $("detail-close").onclick = () => {
    $("detail").classList.add("hidden"); S.selected = null; clearHighlight(); renderAlerts();
    if (S.viewer) { S.viewer.clock.multiplier = 60; S.viewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(78, 18, 2.6e7), duration: 1.5 }); }
  };
  $("truth-toggle").onchange = (ev) => { S.truth = ev.target.checked; renderAlerts(); renderBaseline(); if (S.selected) openDetail(S.selected); };
}

window.addEventListener("cesium-ready", initGlobe);
if (window.Cesium && window.__cesiumSource) initGlobe();   // Cesium finished loading before this script
window.addEventListener("cesium-failed", () => { $("globe-msg").textContent = "3-D globe library not found (run scripts/setup_offline_cesium.py or connect to the internet). Tables still work."; });
init();
