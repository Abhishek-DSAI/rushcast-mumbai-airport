"""Monthly passenger forecasts for Mumbai (BOM). Run with Python 3.10+.

All inputs are local. Forecast functions accept only a historical prefix.
Periods use YYYY-MM to make inclusive windows explicit and sortable.
"""
import calendar
import csv
import json
from math import ceil, exp, log, sqrt
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "outputs"
SEGMENTS = ("domestic", "international")
METHODS = {
    "repeat": "Same month last year",
    "daily": "Recent daily average",
    "seasonal": "Seasonal daily rate",
    "damped": "Damped seasonal trend",
}
HORIZON = 14
SELECTION = [f"2023-{m:02d}" for m in range(7, 13)] + [f"2024-{m:02d}" for m in range(1, 7)]
TEST_ORIGIN = "2025-08"
BUCKETS = ((1, 3), (4, 6), (7, 10), (11, 14))


def shift(month, n):
    y, m = map(int, month.split("-"))
    q, rem = divmod(m - 1 + n, 12)
    return f"{y + q:04d}-{rem + 1:02d}"


def days(month):
    return calendar.monthrange(*map(int, month.split("-")))[1]


def read_data(path=ROOT / "data" / "bom_passengers.csv"):
    with path.open(encoding="utf-8-sig", newline="") as src:
        rows = [{"month": r["month"], **{s: int(r[s]) for s in (*SEGMENTS, "total")}}
                for r in csv.DictReader(src)]
    for i, r in enumerate(rows):
        if r["month"] != shift("2017-01", i):
            raise ValueError(f"Missing, duplicate or unsorted month at row {i + 2}")
        if min(r[s] for s in SEGMENTS) <= 0 or sum(r[s] for s in SEGMENTS) != r["total"]:
            raise ValueError(f"Invalid passenger split for {r['month']}")
    if not rows or rows[-1]["month"] < shift(TEST_ORIGIN, HORIZON):
        raise ValueError("Need the complete holdout ending October 2026")
    with (ROOT / "data" / "aai_checks.csv").open(encoding="utf-8-sig") as src:
        for check in csv.DictReader(src):
            if check["airport"] == "BOM":
                observed = sum(r["total"] for r in rows if check["start"] <= r["month"] <= check["end"])
                if observed != int(check["passengers"]):
                    raise ValueError(f"AAI reconciliation failed for {check}")
    return rows


def factors(history, segment):
    """Typical daily rate for each month relative to its own calendar-year mean.

    Use complete calendar years known at this origin. Exclude disruption and
    recovery years 2020-22 from the seasonal template, retaining all raw rows.
    """
    profiles = []
    for i in range(0, len(history) - 11, 12):
        year = history[i:i+12]
        if 2020 <= int(year[0]["month"][:4]) <= 2022:
            continue
        annual = sum(r[segment] for r in year) / sum(days(r["month"]) for r in year)
        profiles.append([r[segment] / days(r["month"]) / annual for r in year])
    typical = [median(month) for month in zip(*profiles)]
    return {m+1: value / mean(typical) for m, value in enumerate(typical)}


def predict_segment(history, segment, method, horizon):
    last = history[-1]["month"]
    targets = [shift(last, h) for h in range(1, horizon+1)]
    if method == "repeat":
        # Recursive seasonal naive. Month 13 uses forecast 1, never actual 1.
        return [history[-12 + (i % 12)][segment] for i in range(horizon)]
    if method == "daily":
        level = sum(r[segment] for r in history[-3:]) / sum(days(r["month"]) for r in history[-3:])
        return [round(level * days(t)) for t in targets]
    if method not in ("seasonal", "damped"):
        raise ValueError(method)
    season = factors(history, segment)

    def exposure(t):
        return days(t) * season[int(t[-2:])]

    rates = [r[segment] / exposure(r["month"]) for r in history[-6:]]
    if method == "seasonal":
        level = median(rates[-3:])
        return [round(level * exposure(t)) for t in targets]
    # OLS on six log daily rates with a damped extrapolation of the fitted slope.
    # A fixed phi in (0, 1) prevents recent growth from compounding indefinitely.
    x = [i - 2.5 for i in range(6)]
    y = [log(v) for v in rates]
    slope = sum(a*b for a, b in zip(x, y)) / sum(a*a for a in x)
    fitted = mean(y) + 2.5 * slope
    return [round(exp(fitted + slope * sum(0.8**j for j in range(1, h+1))) * exposure(t))
            for h, t in enumerate(targets, 1)]


def predict(history, method, horizon=HORIZON):
    dom, intl = [predict_segment(history, s, method, horizon) for s in SEGMENTS]
    return [dict(month=shift(history[-1]["month"], i), domestic=d, international=f, total=d+f)
            for i, (d, f) in enumerate(zip(dom, intl), 1)]


def backtest(data, origins, horizon, method):
    index = {r["month"]: i for i, r in enumerate(data)}
    result = []
    for origin in origins:
        end = index[origin] + 1
        predicted = predict(data[:end], method, horizon)
        actual = data[end:end+horizon]
        if len(actual) != horizon:
            raise ValueError(f"Incomplete evaluation period after {origin}")
        for h, (p, a) in enumerate(zip(predicted, actual), 1):
            assert p["month"] == a["month"]
            result.append(dict(method=method, origin=origin, h=h, month=a["month"],
                               actual=a["total"], forecast=p["total"], error=p["total"] - a["total"],
                               domestic_actual=a["domestic"], domestic_forecast=p["domestic"],
                               international_actual=a["international"], international_forecast=p["international"]))
    return result


def score(pairs):
    errors = [p["error"] for p in pairs]
    actual = sum(p["actual"] for p in pairs)
    return dict(n=len(pairs), wape=sum(map(abs, errors))/actual,
                bias=sum(errors)/actual, mae=mean(map(abs, errors)),
                rmse=sqrt(mean(e*e for e in errors)))


def bands(pairs):
    """Nearest-rank 80th percentile absolute errors relative to the forecast."""
    levels = {}
    for start, stop in BUCKETS:
        ratios = sorted(abs(p["error"])/p["forecast"] for p in pairs if start <= p["h"] <= stop)
        levels.update(dict.fromkeys(range(start, stop+1), ratios[ceil(.8*len(ratios)) - 1]))
    return levels


def with_bands(path, widths):
    return [dict(p, low=round(p["total"]*(1-widths[h])), high=round(p["total"]*(1+widths[h])))
            for h, p in enumerate(path, 1)]


def write_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def run(data):
    # 12 overlapping 14-month paths end no later than August 2025.
    # Holdout #1 fits once, holdout #2 updates after each new observed month.
    checks = {"selection": (SELECTION, HORIZON), "fixed": ([TEST_ORIGIN], HORIZON),
              "rolling": ([shift(TEST_ORIGIN, i) for i in range(HORIZON)], 1)}
    samples = {}
    metrics = {}
    for phase, (origins, h) in checks.items():
        samples[phase] = {m: backtest(data, origins, h, m) for m in METHODS}
        metrics[phase] = {m: score(rows) for m, rows in samples[phase].items()}
    selected = min(METHODS, key=lambda m: metrics["selection"][m]["wape"])
    # Simulate an additional month of publication lag. Score only step two
    # on the same targets, independently of model selection.
    earlier = [shift(TEST_ORIGIN, i-1) for i in range(HORIZON)]
    samples["lagged"] = {m: [r for r in backtest(data, earlier, 2, m) if r["h"] == 2]
                         for m in METHODS}
    metrics["lagged"] = {m: score(rows) for m, rows in samples["lagged"].items()}
    fixed = samples["fixed"][selected]
    old_widths = bands(samples["selection"][selected])
    hits = sum(abs(p["error"])/p["forecast"] <= old_widths[p["h"]] for p in fixed)

    # Only after reporting the holdout do we reuse those observations to
    # update the final fit and estimate the empirical monthly error ranges.
    complete = [r["month"] for r in data[:-HORIZON] if r["month"] >= SELECTION[0]]
    calibration = backtest(data, complete, HORIZON, selected)
    widths = bands(calibration)
    future = with_bands(predict(data, selected), widths)
    OUT.mkdir(exist_ok=True)
    write_csv(OUT / "forecast.csv", future)
    write_csv(OUT / "backtests.csv", [dict(phase=k, **row) for k, methods in samples.items()
                                      for results in methods.values() for row in results])
    write_csv(OUT / "scores.csv", [dict(phase=k, method=m, **v)
                                   for k, methods in metrics.items() for m, v in methods.items()])
    write_csv(OUT / "calibration.csv", calibration)
    payload = dict(history=data, forecast=future, methods=METHODS, selected=selected,
                   metrics=metrics, holdout={k: samples[k] for k in ("fixed", "rolling", "lagged")},
                   calibration_origins=len(complete), band_hits=hits, widths=widths,
                   seasonal_indices={s: factors(data, s) for s in SEGMENTS})
    (OUT / "model.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


if __name__ == "__main__":
    result = run(read_data())
    print("Selected by development WAPE:", result["selected"])
    for phase, metrics in result["metrics"].items():
        print(phase, " ".join(f"{m} {v['wape']:.2%}" for m, v in metrics.items()))
    print("Out-of-sample band hits:", result["band_hits"], "/", HORIZON)
    for r in result["forecast"]:
        print(*r.values())
    print("Forecast months 3-14:", sum(r["total"] for r in result["forecast"][2:]))
