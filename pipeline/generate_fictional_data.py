#!/usr/bin/env python3
"""Generate the 100% fictional dataset used by the web demo.

Everything here comes from a seeded random number generator: there is no input file,
no API call and no real customer, event or amount. Running it twice gives the same output.

Pipeline mimicked (the real project ran the same steps on an ERP API):
  1. extract      -> here: simulated sales / events / customers
  2. model        -> star schema (customers, events) flattened for the browser
  3. segment      -> RFM scores + K-Means (k=4), implemented with NumPy
  4. publish      -> data/demo_data.js (loaded by index.html)

Usage:  python3 pipeline/generate_fictional_data.py
Needs:  Python 3.9+ and NumPy.
"""
import json
import math
from datetime import date
from pathlib import Path

import numpy as np

SEED = 20260101
N_CUSTOMERS = 420
START = (2023, 1)          # first month with events
END = (2027, 1)            # last month with (already contracted) events
TODAY = date(2026, 12, 1)  # fictional "as of" date; later events are future bookings

EVENT_TYPES = {
    # name: (weight, guests mean, guests sigma, price per guest mean)
    "Wedding": (0.24, 140, 0.35, 135.0),
    "Birthday": (0.30, 70, 0.40, 105.0),
    "Corporate": (0.16, 90, 0.45, 95.0),
    "Graduation": (0.10, 110, 0.40, 80.0),
    "Sweet 15": (0.08, 100, 0.30, 100.0),
    "Other": (0.12, 60, 0.50, 85.0),
}
CITIES = {
    "Springfield": 0.32,
    "Riverton": 0.24,
    "Lakeside": 0.14,
    "Hillcrest": 0.10,
    "Port Alba": 0.08,
    "Not informed": 0.12,
}
SEGMENTS = ["Champions", "At Risk", "Promising New", "Lost"]


def month_list():
    y, m = START
    out = []
    while (y, m) <= END:
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def month_weights(months):
    """Upward trend + year-end seasonality (more events in Sep-Dec)."""
    w = []
    for i, (_, m) in enumerate(months):
        season = 1.0 + 0.55 * math.sin(2 * math.pi * (m - 6.5) / 12)
        trend = 1.0 + 0.025 * i
        w.append(season * trend)
    w = np.array(w)
    return w / w.sum()


def kmeans(X, k, rng, n_init=10, iters=100):
    best = None
    for _ in range(n_init):
        centers = X[rng.choice(len(X), k, replace=False)]
        for _ in range(iters):
            d = ((X[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
            labels = d.argmin(axis=1)
            new = np.array([X[labels == j].mean(axis=0) if (labels == j).any() else centers[j] for j in range(k)])
            if np.allclose(new, centers):
                break
            centers = new
        inertia = ((X - centers[labels]) ** 2).sum()
        if best is None or inertia < best[0]:
            best = (inertia, labels, centers)
    return best[1], best[2]


def main():
    rng = np.random.default_rng(SEED)
    months = month_list()
    mw = month_weights(months)

    # --- customers ----------------------------------------------------------
    city_names = list(CITIES)
    city_p = np.array(list(CITIES.values()))
    cust_city = rng.choice(len(city_names), N_CUSTOMERS, p=city_p / city_p.sum())
    # heavy-tailed propensity so a minority books more than one event
    propensity = rng.pareto(2.2, N_CUSTOMERS) + 1.0

    # --- events -------------------------------------------------------------
    n_events = 175
    type_names = list(EVENT_TYPES)
    type_p = np.array([EVENT_TYPES[t][0] for t in type_names])
    events = []
    for _ in range(n_events):
        mi = int(rng.choice(len(months), p=mw))
        y, m = months[mi]
        t = int(rng.choice(len(type_names), p=type_p))
        _, gmu, gsig, ppg = EVENT_TYPES[type_names[t]]
        guests = int(max(20, rng.lognormal(math.log(gmu), gsig * 0.6)))
        base = guests * ppg * rng.normal(1.0, 0.08)
        extras = 0.0
        if rng.random() < 0.35:                      # extra guests
            extras += rng.integers(3, 25) * ppg * 0.9
        if rng.random() < 0.30:                      # overtime
            extras += rng.integers(1, 4) * rng.normal(900, 150)
        if rng.random() < 0.22:                      # beverage consumption above the package
            extras += rng.gamma(2.0, 700)
        if rng.random() < 0.28:                      # breakage / damages charge
            extras += rng.gamma(1.6, 180)
        events.append({"y": y, "m": m, "t": t, "g": guests, "r": int(round(base + extras))})

    # assign customers: first-time customers dominate, repeat customers follow the propensity weights
    p = propensity / propensity.sum()
    order = sorted(range(n_events), key=lambda i: (events[i]["y"], events[i]["m"]))
    seen = []
    for i in order:
        if seen and rng.random() < 0.14:
            pool = np.array(seen)
            pw = p[pool] / p[pool].sum()
            c = int(rng.choice(pool, p=pw))
        else:
            fresh = [c for c in range(N_CUSTOMERS) if c not in set(seen)]
            c = int(rng.choice(fresh))
        events[i]["c"] = c
        seen.append(c)

    used = sorted(set(e["c"] for e in events))
    remap = {old: new for new, old in enumerate(used)}
    for e in events:
        e["c"] = remap[e["c"]]
    customers = [{"city": int(cust_city[old])} for old in used]
    n_cust = len(customers)

    # --- RFM + K-Means (past events only) ---------------------------------------
    R = np.full(n_cust, np.nan)
    F = np.zeros(n_cust)
    Mo = np.zeros(n_cust)
    for e in events:
        d = date(e["y"], e["m"], 15)
        if d <= TODAY:
            c = e["c"]
            gap = (TODAY - d).days
            R[c] = gap if np.isnan(R[c]) else min(R[c], gap)
            F[c] += 1
            Mo[c] += e["r"]
    scored = ~np.isnan(R)
    X = np.column_stack([np.log1p(R[scored]), np.log1p(F[scored]), np.log1p(Mo[scored])])
    X = (X - X.mean(axis=0)) / X.std(axis=0)
    labels, centers = kmeans(X, 4, rng)

    # name clusters from centroid shape (z-scores of log recency, log frequency, log monetary)
    left = list(range(4))
    names = {}
    champ = max(left, key=lambda j: centers[j][1] + centers[j][2] - centers[j][0]); names[champ] = "Champions"; left.remove(champ)
    lost = max(left, key=lambda j: centers[j][0]); names[lost] = "Lost"; left.remove(lost)
    promising = min(left, key=lambda j: centers[j][0] + 0.5 * centers[j][2]); names[promising] = "Promising New"; left.remove(promising)
    names[left[0]] = "At Risk"

    seg = np.full(n_cust, SEGMENTS.index("Promising New"))   # customers with only future bookings
    idx = np.where(scored)[0]
    for pos, c in enumerate(idx):
        seg[c] = SEGMENTS.index(names[int(labels[pos])])
    for c in range(n_cust):
        customers[c]["seg"] = int(seg[c])

    payload = {
        "meta": {
            "seed": SEED, "as_of": TODAY.isoformat(), "currency": "R$",
            "note": "Synthetic data. No client, event or amount is real.",
        },
        "types": type_names,
        "cities": city_names,
        "segments": SEGMENTS,
        "customers": customers,
        "events": [{"y": e["y"], "m": e["m"], "t": e["t"], "c": e["c"], "g": e["g"], "r": e["r"]} for e in order_events(events)],
    }
    out = Path(__file__).resolve().parent.parent / "data" / "demo_data.js"
    out.write_text("window.DEMO_DATA = " + json.dumps(payload, separators=(",", ":")) + ";\n", encoding="utf-8")
    total = sum(e["r"] for e in events)
    print(f"wrote {out}  events={len(events)} customers={n_cust} revenue={total:,}")


def order_events(events):
    return sorted(events, key=lambda e: (e["y"], e["m"]))


if __name__ == "__main__":
    main()
