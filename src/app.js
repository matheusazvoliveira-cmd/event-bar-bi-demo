// UI layer: filters, KPI cards and four SVG charts (no external libraries, no network calls).
(function () {
  const D = window.DEMO_DATA, E = window.DemoEngine;
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const asOf = (() => { const [y, m] = D.meta.as_of.split("-").map(Number); return y * 12 + m - 1; })();
  const HORIZON = 6, HOLDOUT = 6;
  const PAL = { teal:"#0b3442", rust:"#c95d43", sage:"#5f9488", sand:"#b8a898", peach:"#f4a07a", brown:"#8b3d2b" };
  const SEG_COLOR = { "Champions":PAL.teal, "At Risk":PAL.rust, "Promising New":PAL.sage, "Lost":PAL.sand };
  const TREE_COLORS = [[PAL.teal,"#fff"],[PAL.rust,"#fff"],[PAL.peach,"#1c2a26"],[PAL.sage,"#fff"],[PAL.brown,"#fff"],[PAL.sand,"#1c2a26"]];

  const n0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const n2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brl = v => v == null ? "—" : "R$ " + n0.format(v);
  const brl2 = v => v == null ? "—" : "R$ " + n2.format(v);
  const compact = v => { const s = v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(Math.round(v)); return "R$ " + s; };
  const monthLabel = idx => MONTHS[idx % 12] + "/" + String(Math.floor(idx / 12)).slice(2);

  // ---- state ---------------------------------------------------------------
  const years = [...new Set(D.events.map(e => e.y))].sort();
  const dims = {
    years:    { label: "Event year", values: years, name: v => String(v), box: "f-years" },
    types:    { label: "Event type", values: D.types.map((_, i) => i), name: i => D.types[i], box: "f-types" },
    cities:   { label: "City", values: D.cities.map((_, i) => i), name: i => D.cities[i], box: "f-cities" },
    segments: { label: "Customer segment", values: D.segments.map((_, i) => i), name: i => D.segments[i], box: "f-segments" },
  };
  const state = { years: new Set(), types: new Set(), cities: new Set(), segments: new Set(), forecast: false };
  const toFilter = skip => { const f = {}; Object.keys(dims).forEach(k => { f[k] = k !== skip && state[k].size ? state[k] : null; }); return f; };

  function toggle(dim, v) { state[dim].has(v) ? state[dim].delete(v) : state[dim].add(v); render(); }

  // ---- filter chips ----------------------------------------------------------
  Object.entries(dims).forEach(([k, d]) => {
    const box = document.getElementById(d.box);
    box.innerHTML = d.values.map(v => `<button type="button" class="chip" aria-pressed="false" data-v="${v}">${d.name(v)}</button>`).join("");
    box.addEventListener("click", ev => { const b = ev.target.closest(".chip"); if (b) toggle(k, Number(b.dataset.v)); });
  });
  document.getElementById("clear").addEventListener("click", () => { Object.keys(dims).forEach(k => state[k].clear()); render(); });
  document.getElementById("fc-toggle").addEventListener("change", ev => { state.forecast = ev.target.checked; render(); });

  // ---- tooltip -----------------------------------------------------------------
  const tip = document.getElementById("tip");
  function showTip(ev, text) { tip.textContent = text; tip.hidden = false; tip.style.left = Math.min(ev.clientX + 14, innerWidth - 250) + "px"; tip.style.top = (ev.clientY + 14) + "px"; }
  const hideTip = () => { tip.hidden = true; };
  function wire(container) {
    container.querySelectorAll("[data-tip]").forEach(el => {
      el.addEventListener("mousemove", ev => showTip(ev, el.dataset.tip));
      el.addEventListener("mouseleave", hideTip);
    });
    container.querySelectorAll("[data-dim]").forEach(el => {
      const act = () => toggle(el.dataset.dim, Number(el.dataset.v));
      el.addEventListener("click", act);
      el.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); act(); } });
    });
  }
  const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" role="img">${body}</svg>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
  const box = id => { const el = document.getElementById(id); return [el, el.clientWidth || 560, el.clientHeight || 340]; };

  // ---- chart 1: events per month (+ optional forecast) -----------------------------------
  function chartMonths(r) {
    const [el, W, H] = box("c-months");
    const L = 36, R = 8, T = 10, B = 52;
    let fc = null;
    if (state.forecast) fc = E.forecast(r.perMonth, r.firstMonth, asOf, HORIZON, HOLDOUT);
    const lastIdx = Math.max(r.firstMonth + r.perMonth.length - 1, fc ? fc.points[fc.points.length - 1].idx : 0);
    const nM = lastIdx - r.firstMonth + 1;
    const vals = r.perMonth.slice();
    const ymax = Math.max(2, ...vals, ...(fc ? fc.points.map(p => p.value) : []));
    const top = Math.ceil(ymax / 4) * 4, pw = (W - L - R) / nM, ph = H - T - B;
    const y = v => T + ph - (v / top) * ph;
    let s = "";
    for (let t = 0; t <= top; t += top / 4) s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#ece6da"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${Math.round(t * 10) / 10}</text>`;
    vals.forEach((v, i) => {
      const idx = r.firstMonth + i, future = idx >= asOf, x = L + i * pw;
      const h = (v / top) * ph;
      s += `<rect data-tip="${monthLabel(idx)}: ${v} event${v === 1 ? "" : "s"}${future ? " (booked, in the future)" : ""}" x="${x + pw * 0.12}" y="${T + ph - h}" width="${pw * 0.76}" height="${Math.max(h, 0)}" fill="${future ? PAL.sage : PAL.teal}"/>`;
    });
    for (let i = 0; i < nM; i += 4) {
      const idx = r.firstMonth + i, x = L + i * pw + pw / 2;
      s += `<text transform="translate(${x},${H - B + 14}) rotate(-45)" text-anchor="end">${monthLabel(idx)}</text>`;
    }
    if (fc) {
      const pts = fc.points.map(p => [L + (p.idx - r.firstMonth) * pw + pw / 2, y(p.value), p]);
      s += `<polyline fill="none" stroke="${PAL.rust}" stroke-width="2" stroke-dasharray="5 4" points="${pts.map(p => p[0] + "," + p[1]).join(" ")}"/>`;
      pts.forEach(([px, py, p]) => { s += `<circle data-tip="Forecast ${monthLabel(p.idx)}: ${p.value.toFixed(1)} events" cx="${px}" cy="${py}" r="4" fill="${PAL.rust}"/>`; });
    }
    s += `<text transform="translate(10,${T + ph / 2}) rotate(-90)" text-anchor="middle">Events</text>`;
    el.innerHTML = svg(W, H, s); wire(el);
    const note = document.getElementById("fc-note");
    note.textContent = !state.forecast ? "Lighter bars are future bookings already contracted."
      : fc ? `Dashed line: linear trend + yearly seasonality, next ${HORIZON} months. Hold-out check (last ${HOLDOUT} past months): mean error ${fc.mae.toFixed(2)} events vs ${fc.maeNaive.toFixed(2)} for a flat average.`
           : "Not enough history for a forecast with this selection.";
  }

  // ---- chart 2/4: horizontal bars ------------------------------------------------------------
  function hbars(id, dim, r, values, colorOf) {
    const [el, W, H] = box(id), d = dims[dim];
    const rows = d.values.map(v => ({ v, val: values[v] })).filter(x => x.val > 0 || state[dim].has(x.v)).sort((a, b) => b.val - a.val);
    if (!rows.length) { el.innerHTML = '<div class="empty">No data for this selection.</div>'; return; }
    const L = 104, R = 70, T = 8, B = 46, rh = (H - T - B) / rows.length, bh = Math.min(46, rh * 0.68);
    const max = Math.max(...rows.map(x => x.val)), sx = v => L + (v / max) * (W - L - R);
    let s = "";
    for (let i = 0; i <= 2; i++) { const v = (max / 2) * i, x = sx(v); s += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="#ece6da"/><text x="${x}" y="${H - B + 16}" text-anchor="middle">${compact(v)}</text>`; }
    rows.forEach((row, i) => {
      const yy = T + i * rh + (rh - bh) / 2, on = !state[dim].size || state[dim].has(row.v), name = d.name(row.v);
      s += `<text x="${L - 10}" y="${yy + bh / 2 + 4}" text-anchor="end">${esc(name)}</text>`;
      s += `<rect class="bar ${on ? "" : "dim"}" tabindex="0" role="button" aria-pressed="${state[dim].has(row.v)}" aria-label="${esc(name)}: ${brl(row.val)}" data-dim="${dim}" data-v="${row.v}" data-tip="${esc(name)}: ${brl(row.val)}" x="${L}" y="${yy}" width="${Math.max(sx(row.val) - L, 1)}" height="${bh}" fill="${colorOf(row.v)}"/>`;
      s += `<text class="val" x="${sx(row.val) + 6}" y="${yy + bh / 2 + 4}">${compact(row.val)}</text>`;
    });
    s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">Total Revenue (R$)</text>`;
    el.innerHTML = svg(W, H, s); wire(el);
  }

  // ---- chart 3: treemap by city ------------------------------------------------------------------
  function squarify(items, x, y, w, h) { // items sorted desc by value; returns rects
    const out = [], total = items.reduce((s, i) => s + i.val, 0);
    let rest = items.map(i => ({ ...i, area: (i.val / total) * w * h })), rx = x, ry = y, rw = w, rh = h;
    const worst = (row, side) => { const sum = row.reduce((s, i) => s + i.area, 0), mx = Math.max(...row.map(i => i.area)), mn = Math.min(...row.map(i => i.area)); return Math.max((side * side * mx) / (sum * sum), (sum * sum) / (side * side * mn)); };
    while (rest.length) {
      const side = Math.min(rw, rh); let row = [rest[0]], k = 1;
      while (k < rest.length && worst(row.concat(rest[k]), side) <= worst(row, side)) { row.push(rest[k]); k++; }
      rest = rest.slice(row.length);
      const sum = row.reduce((s, i) => s + i.area, 0);
      if (rw >= rh) { const cw = sum / rh; let cy = ry; row.forEach(i => { const ch = i.area / cw; out.push({ ...i, x: rx, y: cy, w: cw, h: ch }); cy += ch; }); rx += cw; rw -= cw; }
      else { const chh = sum / rw; let cx = rx; row.forEach(i => { const cw = i.area / chh; out.push({ ...i, x: cx, y: ry, w: cw, h: chh }); cx += cw; }); ry += chh; rh -= chh; }
    }
    return out;
  }
  function chartCities(r) {
    const [el, W, H] = box("c-cities"), dim = "cities", d = dims[dim];
    const items = d.values.map(v => ({ v, val: r.byCity[v] })).filter(i => i.val > 0).sort((a, b) => b.val - a.val);
    if (!items.length) { el.innerHTML = '<div class="empty">No data for this selection.</div>'; return; }
    const rank = new Map(items.map((i, n) => [i.v, n]));
    let s = "";
    squarify(items, 0, 0, W, H).forEach(c => {
      const [bg, fg] = TREE_COLORS[rank.get(c.v) % TREE_COLORS.length], on = !state[dim].size || state[dim].has(c.v), name = d.name(c.v);
      s += `<g class="bar ${on ? "" : "dim"}" tabindex="0" role="button" aria-pressed="${state[dim].has(c.v)}" aria-label="${esc(name)}: ${brl(c.val)}" data-dim="${dim}" data-v="${c.v}" data-tip="${esc(name)}: ${brl(c.val)}">`
         + `<rect x="${c.x + 1}" y="${c.y + 1}" width="${Math.max(c.w - 2, 0)}" height="${Math.max(c.h - 2, 0)}" fill="${bg}"/>`
         + (c.w > 70 && c.h > 34 ? `<text class="val" style="fill:${fg}" x="${c.x + 8}" y="${c.y + 20}" font-weight="700">${esc(name)}</text><text style="fill:${fg}" x="${c.x + 8}" y="${c.y + 37}">${compact(c.val)}</text>` : "")
         + `</g>`;
    });
    el.innerHTML = svg(W, H, s); wire(el);
  }

  // ---- KPIs and table ------------------------------------------------------------------------------
  const kpiBox = document.getElementById("kpis");
  const KPIS = [["revenue", "Total Revenue", brl], ["events", "Events", v => n0.format(v)], ["avgTicket", "Avg Ticket per Event", brl],
                ["revenuePerGuest", "Revenue per Guest", brl2], ["repeatClients", "Repeat Clients", v => n0.format(v)]];
  kpiBox.innerHTML = KPIS.map(([id, l]) => `<div class="kpi"><div class="l">${l}</div><div class="v" data-kpi="${id}">—</div></div>`).join("");

  function table(r) {
    const rows = KPIS.map(([id, l, f]) => `<tr><td>${l}</td><td class="n">${r[id] == null ? "—" : f(r[id])}</td></tr>`)
      .concat(D.types.map((t, i) => `<tr><td>Revenue · type · ${t}</td><td class="n">${brl(r.byType[i])}</td></tr>`))
      .concat(D.cities.map((t, i) => `<tr><td>Revenue · city · ${t}</td><td class="n">${brl(r.byCity[i])}</td></tr>`))
      .concat(D.segments.map((t, i) => `<tr><td>Revenue · segment · ${t}</td><td class="n">${brl(r.bySeg[i])}</td></tr>`));
    document.getElementById("table").innerHTML = "<table>" + rows.join("") + "</table>";
  }

  let last = null;
  function render() {
    Object.entries(dims).forEach(([k, d]) => document.querySelectorAll(`#${d.box} .chip`).forEach(b => b.setAttribute("aria-pressed", String(state[k].has(Number(b.dataset.v))))));
    const r = E.calculate(D, toFilter(null)); last = r;
    KPIS.forEach(([id, , f]) => { kpiBox.querySelector(`[data-kpi="${id}"]`).textContent = r[id] == null ? "—" : f(r[id]); });
    chartMonths(r);
    hbars("c-types", "types", E.calculate(D, toFilter("types")), E.calculate(D, toFilter("types")).byType, () => PAL.teal);
    chartCities(E.calculate(D, toFilter("cities")));
    const rs = E.calculate(D, toFilter("segments"));
    hbars("c-segments", "segments", rs, rs.bySeg, v => SEG_COLOR[D.segments[v]]);
    table(r);
  }
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(render, 120); });
  window.demo = { state, render, result: () => last };   // handy for automated checks
  render();
})();
