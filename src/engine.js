// Calculation engine for the demo dashboard. Pure JavaScript, no DOM, so the same file runs in the
// browser and under Node (tests/test_parity.py compares it with an independent Python implementation).
//
// D = payload from data/demo_data.js:
//   events:    [{y, m, t, c, g, r}]  year, month, type index, customer index, guests, revenue
//   customers: [{city, seg}]         city index, RFM segment index
// F = filters: {years, types, cities, segments}, each a Set of values or null (= no filter).
(function (root) {
  function keep(D, F, e) {
    if (F.years && !F.years.has(e.y)) return false;
    if (F.types && !F.types.has(e.t)) return false;
    const c = D.customers[e.c];
    if (F.cities && !F.cities.has(c.city)) return false;
    if (F.segments && !F.segments.has(c.seg)) return false;
    return true;
  }

  function monthIndex(D) {
    // continuous list of months between the first and the last event, extended by `pad` months
    const ev = D.events;
    let lo = Infinity, hi = -Infinity;
    ev.forEach(e => { const k = e.y * 12 + e.m - 1; if (k < lo) lo = k; if (k > hi) hi = k; });
    return { lo, hi };
  }

  function calculate(D, F) {
    const sel = D.events.filter(e => keep(D, F, e));
    const { lo, hi } = monthIndex(D);
    const perMonth = new Array(hi - lo + 1).fill(0);
    const byType = new Array(D.types.length).fill(0);
    const byCity = new Array(D.cities.length).fill(0);
    const bySeg = new Array(D.segments.length).fill(0);
    const eventsByClient = new Map();
    let revenue = 0, guests = 0;
    sel.forEach(e => {
      revenue += e.r; guests += e.g;
      perMonth[e.y * 12 + e.m - 1 - lo] += 1;
      byType[e.t] += e.r;
      const c = D.customers[e.c];
      byCity[c.city] += e.r;
      bySeg[c.seg] += e.r;
      eventsByClient.set(e.c, (eventsByClient.get(e.c) || 0) + 1);
    });
    let repeat = 0;
    eventsByClient.forEach(n => { if (n >= 2) repeat += 1; });
    const n = sel.length;
    return {
      revenue, events: n,
      avgTicket: n ? revenue / n : null,
      revenuePerGuest: guests ? revenue / guests : null,
      repeatClients: repeat,
      firstMonth: lo, perMonth, byType, byCity, bySeg,
    };
  }

  // ---- forecast: linear trend + yearly sine/cosine, ordinary least squares ---------------------
  function features(t) {
    const w = 2 * Math.PI * (t % 12) / 12;
    return [1, t, Math.sin(w), Math.cos(w)];
  }
  function solve(A, b) { // Gaussian elimination with partial pivoting
    const n = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      [M[i], M[p]] = [M[p], M[i]];
      if (Math.abs(M[i][i]) < 1e-12) return null;
      for (let r = i + 1; r < n; r++) {
        const f = M[r][i] / M[i][i];
        for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c];
      x[i] = s / M[i][i];
    }
    return x;
  }
  function fit(ys, t0) {
    const k = 4;
    const A = Array.from({ length: k }, () => new Array(k).fill(0));
    const b = new Array(k).fill(0);
    ys.forEach((y, i) => {
      const f = features(t0 + i);
      for (let r = 0; r < k; r++) { b[r] += f[r] * y; for (let c = 0; c < k; c++) A[r][c] += f[r] * f[c]; }
    });
    for (let r = 0; r < k; r++) A[r][r] += 1e-9; // keeps the system solvable for sparse selections
    return solve(A, b);
  }
  const predict = (beta, t) => Math.max(0, features(t).reduce((s, v, i) => s + v * beta[i], 0));

  // history = monthly counts up to the month before `asOfIdx`; horizon = months to project after it.
  function forecast(perMonth, firstMonth, asOfIdx, horizon, holdout) {
    const nTrain = asOfIdx - firstMonth;               // months fully in the past
    const hist = perMonth.slice(0, nTrain);
    if (hist.length < holdout + 12) return null;
    const trainOnly = hist.slice(0, hist.length - holdout);
    const test = hist.slice(hist.length - holdout);
    const b1 = fit(trainOnly, 0);
    if (!b1) return null;
    const mean = trainOnly.reduce((s, v) => s + v, 0) / trainOnly.length;
    let mae = 0, maeNaive = 0;
    test.forEach((y, i) => { mae += Math.abs(y - predict(b1, trainOnly.length + i)); maeNaive += Math.abs(y - mean); });
    mae /= holdout; maeNaive /= holdout;
    const b2 = fit(hist, 0);
    if (!b2) return null;
    const out = [];
    for (let h = 0; h < horizon; h++) out.push({ idx: asOfIdx + h, value: predict(b2, nTrain + h) });
    return { points: out, mae, maeNaive };
  }

  const api = { calculate, forecast, keep };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DemoEngine = api;
})(typeof self !== "undefined" ? self : this);
