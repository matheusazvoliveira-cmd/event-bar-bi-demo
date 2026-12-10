# BI dashboard for an event bar — fictional-data demo

> **All data in this repository is synthetic.** It is produced by a seeded random generator
> (`pipeline/generate_fictional_data.py`). No client, event, contract or amount is real, and no real
> file was used to build it.

An interactive, static web dashboard (plain HTML + JavaScript, no framework, no build step, no network
calls) that shows the kind of analytics I built for a small events business: revenue KPIs,
seasonality, revenue by event type and city, RFM + K-Means customer segments and a monthly forecast.

**Live demo:** `https://matheusazvoliveira-cmd.github.io/event-bar-bi-demo/` (GitHub Pages, served from the repository root).

## The problem

The client — a bar that serves private events (weddings, birthdays, corporate parties) — ran on an
ERP and spreadsheets. The manual export only contained **313 of the 1,455 sales** that actually existed,
so any report built on it was wrong before analysis started. Contracts (Word files) held information the
ERP did not, such as guest counts and insurance clauses.

The fix was to stop exporting by hand: pull the full history through the ERP's API, rebuild the
"event" entity (a sale is not an event), and model it for analysis.

## Architecture (the real project)

```
ERP API ──► Python ETL ──► star schema ──► RFM + K-Means ──► Power BI / web dashboard
(read-only)  (extract,      (customers,     (k = 4,           (+ monthly forecast,
              clean, link    events, sales,   fixed seed)       parity tests)
              to contracts)  charge groups)
```

- **ETL in Python** over the ERP API (read-only), including a contract reader that links Word contracts to sales.
- **Star schema**: dimensions for customers and events, a fact table of sales split by charge group
  (base contract vs. extras such as extra guests, overtime, breakage).
- **Customer segmentation**: RFM (recency, frequency, monetary) scores clustered with K-Means (k = 4),
  with clusters named from their centroids (Champions, At Risk, Promising New, Lost).
- **Forecast**: monthly event counts modelled with linear trend + yearly sine/cosine seasonality (OLS),
  checked on a 6-month hold-out against a flat-average baseline.
- **Parity tests**: every dashboard measure is implemented twice (originally DAX for Power BI, plus
  independent Python and JavaScript versions) and compared on many filter scenarios.

## What is in this repo

The production ETL touches client data and credentials, so it is **not** published. This repository
contains a faithful, fully synthetic version of the last three stages:

| Path | What it is |
| --- | --- |
| `index.html`, `src/` | The dashboard (SVG charts written by hand, no libraries) |
| `src/engine.js` | Measures + forecast, pure JavaScript, no DOM |
| `pipeline/generate_fictional_data.py` | Generates the fictional data, runs RFM and K-Means (NumPy only) |
| `data/demo_data.js` | Generated output loaded by the page |
| `tests/test_parity.py` | Compares `engine.js` with an independent Python implementation |

### Dashboard features

- Five KPIs: total revenue, events, average ticket per event, revenue per guest, repeat clients.
- Filters by event year, event type, city and customer segment; click bars / treemap cells to filter.
- Events per month with optional forecast (6 months ahead) and a visible hold-out error.
- "View the numbers as a table" for accessibility; keyboard-operable charts.
- US number formatting; currency shown as R$ because the original project was Brazilian.

## Run it

```bash
# open locally (any static server works)
python3 -m http.server 8000      # then visit http://localhost:8000

# regenerate the fictional data (deterministic: same seed, same output)
pip install numpy
python3 pipeline/generate_fictional_data.py

# run the parity tests (needs Node 18+)
python3 tests/test_parity.py
```

To publish on GitHub Pages: *Settings → Pages → Deploy from a branch → `main` / root*.

## Status and next steps

This is a living project, not a finished product. Planned improvements include a web dashboard with
login, more dashboard tabs (tactical, operational and customer views), and better extraction of data
from contracts. I am still working with the client so the BI can be adopted in their day-to-day
operation.

## License

MIT — see [LICENSE](LICENSE). Author: [@matheusazvoliveira-cmd](https://github.com/matheusazvoliveira-cmd).
