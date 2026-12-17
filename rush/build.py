"""Build the self-contained simulator from the local forecast and timetable."""
import base64
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DEST = ROOT / "output" / "CSMIA_Rush_Simulator.html"


def build():
    with (ROOT / 'outputs' / 'forecast.csv').open(encoding='utf-8-sig') as file:
        months = [{"month": r["month"], **{k: int(r[k]) for k in ["total", "domestic", "international"]}}
                  for r in csv.DictReader(file)]
    if (len(months), months[0]['month'], months[-1]['month']) != (14, '2026-11', '2027-12'):
        raise ValueError('Update the timing and source notes for the new forecast before building.')
    assert all(m["total"] == m["domestic"] + m["international"] for m in months)
    def read(name):
        return (HERE / name).read_text(encoding="utf-8")

    inputs = dict(months=months, schedule=read('schedule.csv'))
    html = read("page.html").replace("{{CSS}}", read("style.css"))
    html = html.replace("{{DATA}}", json.dumps(inputs, separators=(',', ':')).replace('</', r'<\/'))
    html = html.replace("{{ENGINE}}", read("engine.js")).replace("{{APP}}", read("ui.js"))
    assert html.count("{{BANNER}}") == 1
    html = html.replace("{{BANNER}}", base64.b64encode((HERE/'banner.png').read_bytes()).decode())
    DEST.parent.mkdir(exist_ok=True)
    DEST.write_text(html, encoding="utf-8")
    print('Saved', DEST)


if __name__ == '__main__':
    build()
