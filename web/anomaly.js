/* Anomalies tab: inject a manoeuvre into a live simulation and watch the filter notice it. Uses $ and esc from app.js. */
"use strict";
(() => {
  const css = document.createElement("style");
  css.textContent = `#tab-anomaly .an-form{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}#tab-anomaly label{font-size:12px;display:grid;gap:4px}
  #tab-anomaly select{background:#101a2c;color:#e8eefc;border:1px solid #33456b;border-radius:6px;padding:7px;font:inherit}#tab-anomaly svg{width:100%;height:auto;display:block;margin:10px 0}
  #tab-anomaly svg text{fill:#b6c2da;font-size:12px}#tab-anomaly .an-res{font-size:16px;margin:10px 0;line-height:1.5}#tab-anomaly table{width:100%;border-collapse:collapse;font-size:13px}
  #tab-anomaly td,#tab-anomaly th{padding:5px 4px;border-top:1px solid #26344f;text-align:left}`;
  document.head.append(css);
  $("tab-anomaly").innerHTML = `<div class="summary">A satellite burns its engine without telling anyone. The filter notices because new measurements stop matching its predictions.</div>
    <div class="an-form"><label>Burn size<select id="an-dv"><option value="0.1">0.1 m/s</option><option value="0.5" selected>0.5 m/s</option><option value="1">1 m/s</option><option value="0">No burn (control)</option></select></label>
    <label>Direction<select id="an-dir"><option value="along">Along track</option><option value="cross">Cross track</option><option value="radial">Radial</option></select></label>
    <button class="btn primary" id="an-go">Inject manoeuvre</button></div><div id="an-out" aria-live="polite"></div><div id="an-table"></div>`;
  const km = (m) => m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m";

  function chart(d) {
    const W = 420, H = 210, L = 34, B = 26, T = 18, top = Math.max(10, d.threshold * 2);
    const x = (h) => L + (W - L - 20) * h / 24, y = (v) => H - B - (H - B - T) * Math.min(v, top) / top;
    const dots = d.series.map(([h, v]) => `<circle cx="${x(h).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.5" fill="#5aaaff"/>`).join("");
    const grid = [0, 6, 12, 18, 24].map((h) => `<text x="${x(h)}" y="${H - 8}" text-anchor="middle">${h} h</text>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mismatch between measurements and predictions over 24 hours">
      <line x1="${L}" x2="${W - 8}" y1="${y(0)}" y2="${y(0)}" stroke="#33456b"/>${grid}
      <text x="${L - 6}" y="${y(0) + 4}" text-anchor="end">0</text><text x="${L - 6}" y="${y(d.threshold) + 4}" text-anchor="end">${d.threshold}</text>
      <line x1="${L}" x2="${W - 8}" y1="${y(d.threshold)}" y2="${y(d.threshold)}" stroke="#ffc94d" stroke-dasharray="5 4"/><text x="${L + 4}" y="${y(d.threshold) - 6}">Flag level</text>
      ${d.dv ? `<line x1="${x(d.burn_h)}" x2="${x(d.burn_h)}" y1="${T}" y2="${y(0)}" stroke="#b6c2da" stroke-dasharray="2 3"/><text x="${x(d.burn_h) - 5}" y="${T + 8}" text-anchor="end">Burn</text>` : ""}
      ${dots}
      ${d.flag_h !== null ? `<circle cx="${x(d.flag_h)}" cy="${y(d.threshold)}" r="5" fill="#ff5a5a"/>` : ""}</svg>`;
  }

  $("an-go").onclick = async () => {
    const b = $("an-go"), out = $("an-out"); b.disabled = true; out.innerHTML = `<div class="an-res">Tracking 60 objects for 24 simulated hours...</div>`;
    try {
      const r = await fetch(`/api/anomaly?dv=${$("an-dv").value}&direction=${$("an-dir").value}`, { method: "POST" });
      if (!r.ok) throw new Error("server answered " + r.status);
      const d = await r.json();
      const msg = !d.dv ? (d.flag_h === null ? "No burn, no flag. Correct." : "Flagged with no burn: a false flag.")
        : d.detected ? `<b>${esc(d.name)}</b> flagged ${d.delay_h.toFixed(1)} h after the burn.` : `<b>${esc(d.name)}</b> burned but was not flagged within 12 h.`;
      out.innerHTML = `<div class="an-res">${msg}<br>False flags on the other ${d.n_objects - 1} objects: ${d.dv ? d.false_flags : d.false_flags - (d.flag_h !== null && d.flag_h < d.burn_h ? 1 : 0)}</div>${chart(d)}
        <div class="summary">Blue: how badly measurements disagree with predictions (about 1 is normal, points at the top edge are off the scale). Gaps are times when no Indian sensor could see it.${d.dv ? ` Position error of the old orbit grew from ${km(d.err_before_m)} to ${km(d.err_end_m)}, so its collision predictions can no longer be trusted.` : ""} Seed ${d.seed}.</div>`;
    } catch (e) { out.innerHTML = `<div class="an-res">Could not run it: ${esc(e.message)}. Is server.py running?</div>`; }
    b.disabled = false;
  };

  fetch("/api/anomaly/table").then((r) => r.ok ? r.json() : null).then((t) => {
    if (!t) return;
    $("an-table").innerHTML = `<h3>Measured over ${t.rows.reduce((a, r) => a + r.burns, 0)} simulated burns</h3><table><tr><th>Burn</th><th>Direction</th><th>Detected</th><th>Median delay</th></tr>` +
      t.rows.map((r) => `<tr><td>${r.dv} m/s</td><td>${r.direction}</td><td>${r.detected}/${r.burns}</td><td>${r.median_delay_h === null ? "-" : r.median_delay_h.toFixed(1) + " h"}</td></tr>`).join("") +
      `</table><div class="summary">False flags: ${t.false_flags} in ${t.object_days} objects tracked for 24 h each.</div>`;
  }).catch(() => {});
})();
