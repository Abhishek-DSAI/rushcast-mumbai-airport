"""Run with python -m unittest -v. All input mutations and outputs stay in memory."""

import csv
import io
import math
import unittest
from unittest.mock import Mock, patch

import forecast as f


def evaluate(rows):
    """Exercise the full selection and forecasting pipeline without replacing exports."""
    with patch.object(f, "OUT"), patch.object(f, "write_csv"):
        return f.run(rows)


class ForecastTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Keep the original case study reproducible if later observations are appended.
        cls.rows = [r for r in f.read_data() if r["month"] <= "2026-10"]
        cls.result = evaluate(cls.rows)

    def test_source_snapshot(self):
        self.assertEqual(len(self.rows), 118)
        self.assertEqual(self.rows[0]["month"], "2017-01")
        self.assertEqual(self.rows[-1], dict(month="2026-10", domestic=2911333,
                                             international=1289564, total=4200897))
        fy26 = [r["total"] for r in self.rows if "2025-04" <= r["month"] <= "2026-03"]
        self.assertEqual(sum(fy26), 55_290_095)

    def test_invalid_sources_rejected(self):
        first, second, *rest = self.rows
        last = self.rows[-1]
        cases = {
            "gap": [first, *rest],
            "duplicate": [first, first, *rest],
            "unsorted": [second, first, *rest],
            "incomplete holdout": self.rows[:-1],
            "bad total": [dict(first, total=1), second, *rest],
            "zero segment": [dict(first, domestic=0, total=first["international"]), second, *rest],
            "AAI mismatch": self.rows[:-1] + [dict(last, total=last["total"] + 1,
                                                   domestic=last["domestic"] + 1)],
        }
        for case, rows in cases.items():
            with self.subTest(case=case):
                buf = io.StringIO()
                writer = csv.DictWriter(buf, fieldnames=list(first))
                writer.writeheader()
                writer.writerows(rows)
                buf.seek(0)
                source = Mock()
                source.open.return_value = buf
                with self.assertRaises(ValueError):
                    f.read_data(source)

    def test_calendar_and_daily_exposure(self):
        self.assertEqual(f.shift("2026-01", -1), "2025-12")
        self.assertEqual(f.shift("2026-10", 14), "2027-12")
        self.assertEqual((f.days("2024-02"), f.days("2025-02")), (29, 28))
        flat = [dict(month=m, domestic=d * 100) for m, d in
                [("2023-11", 30), ("2023-12", 31), ("2024-01", 31)]]
        self.assertEqual(f.predict_segment(flat, "domestic", "daily", 2), [2900, 3100])

    def test_seasonal_baseline_recurses_beyond_one_year(self):
        path = f.predict(self.rows, "repeat", 14)
        for field in ("domestic", "international", "total"):
            self.assertEqual([r[field] for r in path],
                             [r[field] for r in self.rows[-12:] + self.rows[-12:-10]])

    def test_seasonal_profile_excludes_disruption_and_incomplete_years(self):
        stable = [r for r in self.rows if r["month"][:4] not in {"2020", "2021", "2022", "2026"}]
        for segment in f.SEGMENTS:
            profile = f.factors(self.rows, segment)
            self.assertEqual(profile, f.factors(stable, segment))
            self.assertAlmostEqual(sum(profile.values()), 12)

    def test_holdout_alignment_and_reconciliation(self):
        expected = [r["month"] for r in self.rows[-14:]]
        self.assertEqual((expected[0], expected[-1]), ("2025-09", "2026-10"))
        for phase, models in self.result["holdout"].items():
            for method, rows in models.items():
                with self.subTest(phase=phase, method=method):
                    self.assertEqual([r["month"] for r in rows], expected)
                    for i, r in enumerate(rows, 1):
                        self.assertEqual(r["h"], {"fixed": i, "rolling": 1, "lagged": 2}[phase])
                        self.assertEqual(f.shift(r["origin"], r["h"]), r["month"])
                        self.assertEqual(r["forecast"], r["domestic_forecast"] + r["international_forecast"])
                        self.assertEqual(r["error"], r["forecast"] - r["actual"])
        with self.assertRaises(ValueError):
            f.backtest(self.rows[:-1], ["2025-08"], 14, "repeat")

    def test_future_actuals_cannot_change_prior_predictions_or_selection(self):
        altered = [r.copy() for r in self.rows]
        for r in altered:
            if r["month"] > "2025-08":
                for field in ("domestic", "international", "total"):
                    r[field] *= 2
        changed = evaluate(altered)
        self.assertEqual(changed["metrics"]["selection"], self.result["metrics"]["selection"])
        self.assertEqual(changed["selected"], self.result["selected"])
        for method in f.METHODS:
            original = self.result["holdout"]["fixed"][method]
            perturbed = changed["holdout"]["fixed"][method]
            for a, b in zip(original, perturbed):
                self.assertEqual(2 * a["actual"], b["actual"])
                for field in ("forecast", "domestic_forecast", "international_forecast"):
                    self.assertEqual(a[field], b[field])

    def test_scores_use_total_actual_traffic_and_signed_bias(self):
        scores = f.score([dict(actual=100, error=10), dict(actual=300, error=-30)])
        self.assertEqual(scores["n"], 2)
        self.assertAlmostEqual(scores["wape"], 0.10)
        self.assertAlmostEqual(scores["bias"], -0.05)
        self.assertEqual(scores["mae"], 20)
        self.assertAlmostEqual(scores["rmse"], math.sqrt(500))

    def test_delayed_report_uses_two_month_old_cutoff(self):
        delayed = self.result["holdout"]["lagged"]["seasonal"]
        self.assertEqual(delayed[0]["origin"], "2025-07")
        self.assertEqual(delayed[-1]["origin"], "2026-08")
        self.assertAlmostEqual(f.score(delayed)["wape"], 0.04974979355)

    def test_selection_locked_before_holdout(self):
        self.assertEqual(len(f.SELECTION), 12)
        self.assertEqual(f.shift(max(f.SELECTION), f.HORIZON), "2025-08")
        scores = self.result["metrics"]
        self.assertEqual(self.result["selected"], "seasonal")
        self.assertEqual(scores["selection"]["seasonal"]["n"], 168)
        self.assertAlmostEqual(scores["selection"]["seasonal"]["wape"], 0.0437938872)
        self.assertAlmostEqual(scores["fixed"]["seasonal"]["wape"], 0.0558221374)
        self.assertLess(scores["fixed"]["damped"]["wape"], scores["fixed"]["seasonal"]["wape"])

    def test_empirical_ranges_and_coverage(self):
        # In each bucket the fourth smallest of five absolute errors is the 80th percentile.
        sample = [dict(h=start, forecast=100, error=e * start)
                  for start in (1, 4, 7, 11) for e in (5, -2, 3, 1, -4)]
        widths = f.bands(sample)
        self.assertEqual([widths[h] for h in range(1, 15)],
                         [0.04] * 3 + [0.16] * 3 + [0.28] * 4 + [0.44] * 4)
        self.assertEqual(self.result["band_hits"], 11)
        self.assertEqual(self.result["calibration_origins"], 26)
        for r in self.result["forecast"]:
            self.assertTrue(0 < r["low"] < r["total"] < r["high"])
            self.assertEqual(r["domestic"] + r["international"], r["total"])

    def test_calendar_year_headline_excludes_bridge_months(self):
        path = self.result["forecast"]
        self.assertEqual([r["month"] for r in path], ["2026-11", "2026-12"] +
                         [f"2027-{m:02d}" for m in range(1, 13)])
        self.assertEqual(sum(r["total"] for r in path if r["month"].startswith("2027-")),
                         50_123_648)


if __name__ == "__main__":
    unittest.main()
