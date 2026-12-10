#!/usr/bin/env python3
"""Parity test: the JavaScript engine used by the page must match an independent Python implementation.

Same idea as the parity tests used against Power BI in the original project, here between two
implementations of the same measures. Run:  python3 tests/test_parity.py   (needs Node 18+ on PATH).
"""
import itertools
import json
import random
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load():
    text = (ROOT / "data" / "demo_data.js").read_text(encoding="utf-8")
    return json.loads(text[len("window.DEMO_DATA = "):].rstrip().rstrip(";"))


def reference(D, f):
    sel = []
    for e in D["events"]:
        c = D["customers"][e["c"]]
        if f["years"] is not None and e["y"] not in f["years"]: continue
        if f["types"] is not None and e["t"] not in f["types"]: continue
        if f["cities"] is not None and c["city"] not in f["cities"]: continue
        if f["segments"] is not None and c["seg"] not in f["segments"]: continue
        sel.append((e, c))
    n = len(sel)
    rev = sum(e["r"] for e, _ in sel)
    guests = sum(e["g"] for e, _ in sel)
    per_client = defaultdict(int)
    by_type, by_city, by_seg = [0] * len(D["types"]), [0] * len(D["cities"]), [0] * len(D["segments"])
    for e, c in sel:
        per_client[e["c"]] += 1
        by_type[e["t"]] += e["r"]; by_city[c["city"]] += e["r"]; by_seg[c["seg"]] += e["r"]
    return {
        "revenue": rev, "events": n,
        "avgTicket": rev / n if n else None,
        "revenuePerGuest": rev / guests if guests else None,
        "repeatClients": sum(1 for v in per_client.values() if v >= 2),
        "byType": by_type, "byCity": by_city, "bySeg": by_seg,
    }


def scenarios(D, count=300):
    rnd = random.Random(7)
    years = sorted({e["y"] for e in D["events"]})
    pools = {"years": years, "types": range(len(D["types"])), "cities": range(len(D["cities"])),
             "segments": range(len(D["segments"]))}
    out = [{k: None for k in pools}]
    for k in pools:                                     # one filter at a time, every value
        for v in pools[k]:
            out.append({**{x: None for x in pools}, k: [v]})
    while len(out) < count:                             # random combinations
        f = {}
        for k, pool in pools.items():
            pool = list(pool)
            f[k] = None if rnd.random() < 0.5 else rnd.sample(pool, rnd.randint(1, len(pool)))
        out.append(f)
    return out


def main():
    D = load()
    sc = scenarios(D)
    proc = subprocess.run(["node", str(ROOT / "tests" / "run_engine.js")], input=json.dumps({"data": D, "scenarios": sc}),
                          capture_output=True, text=True, check=True)
    got = json.loads(proc.stdout)
    bad = 0
    for f, g in zip(sc, got):
        ref = reference(D, {k: (None if v is None else set(v)) for k, v in f.items()})
        for key, val in ref.items():
            gv = g[key]
            same = (gv == val) if not isinstance(val, float) else (gv is not None and abs(gv - val) < 1e-9)
            if val is None: same = gv is None
            if not same:
                bad += 1
                print("MISMATCH", f, key, "js=", gv, "py=", val)
    print(f"{len(sc)} scenarios, {len(sc) * 8} outputs compared, {bad} mismatches")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
