# Rushcast · Mumbai airport

How many entry gates would Mumbai airport need if passenger demand rose by 8%? Rushcast combines a Python passenger forecast with a JavaScript queue simulator for Chhatrapati Shivaji Maharaj International Airport (BOM). Explore a 30-day outlook, play through a day in 15-minute intervals and test staffing changes.

[Download the offline app](https://github.com/Abhishek-DSAI/rushcast-mumbai-airport/raw/HEAD/output/CSMIA_Rush_Simulator.html) · [Model guide](rush/README.md) · [Flight schedule sources](rush/source_notes.md) · [Forecast results](outputs/scores.csv)

![Rushcast showing the morning rush in Mumbai on 18 December 2026, with a chart of terminal entries and controls for passenger demand, gates and processing rate](docs/simulator.png)

## Try a morning rush

Save [CSMIA_Rush_Simulator.html](output/CSMIA_Rush_Simulator.html) using GitHub's **Download raw file** button and open it in a browser. The app runs offline without installation.

1. Select **18 December 2026** and **Wait time**. The model puts the busiest entry hour at 05:00–06:00 IST.
2. Select **Peak day** to increase passenger demand by 8%. Press **Play** to watch the queue build.
3. Increase **Open entry gates** from 26 to 28. Check the maximum wait against a ten-minute target.

| Scenario | Open gates | Longest simulated entry wait |
| --- | ---: | ---: |
| Base demand | 26 | 5 min |
| Demand up 8% | 26 | 15 min |
| Demand up 8% | 28 | 6 min |

In this scenario, opening two extra gates brings the longest wait below ten minutes. The calculation assumes each gate handles 140 people per hour and 90% of departing passengers use the entrance queue. Both settings are adjustable.

## How the estimates work

- **Monthly forecast** — [Python](forecast.py) compares four forecasting methods on [118 months of passenger traffic](data/bom_passengers.csv), then forecasts domestic and international movements separately through December 2027.
- **Daily traffic** — [6,032 scheduled departures](rush/source_notes.md) from 14–27 December 2026 provide the date and time patterns. Other dates use averages for the corresponding weekday. Users can import an updated schedule under **Model & data**.
- **Queue simulation** — [JavaScript](rush/engine.js) estimates when passengers reach the terminal, applies gate capacity and carries the remaining queue into each new interval. The simulation can follow Mumbai time. It has no connection to live airport sensors.
- **Validation** — The monthly model had 5.58% weighted absolute percentage error on a fixed 14-month holdout. Refreshing it each month reduced that error to 4.28%. These scores cover monthly passenger volumes only. The daily profiles and queue waits are scenario estimates.

## Reproduce the project

From the repository root, run the following commands with Python 3.10+ and Node.js 20+. The project uses standard libraries and has no package installation step.

```sh
python forecast.py
python rush/build.py
python -m unittest -q test_forecast
node --test rush/test.cjs
```

See the [model guide](rush/README.md) for data sources, assumptions, CSV import and export instructions, and limitations. Rushcast is an independent portfolio project. It models terminal entry queues and excludes check-in, security and immigration.
