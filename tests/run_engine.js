// Reads {data, scenarios} from stdin (JSON), runs the browser engine and prints the results as JSON.
const E = require("../src/engine.js");
let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
  const { data, scenarios } = JSON.parse(s);
  const set = v => (v == null ? null : new Set(v));
  const out = scenarios.map(f => {
    const r = E.calculate(data, { years: set(f.years), types: set(f.types), cities: set(f.cities), segments: set(f.segments) });
    return { revenue: r.revenue, events: r.events, avgTicket: r.avgTicket, revenuePerGuest: r.revenuePerGuest,
             repeatClients: r.repeatClients, perMonth: r.perMonth, byType: r.byType, byCity: r.byCity, bySeg: r.bySeg };
  });
  process.stdout.write(JSON.stringify(out));
});
