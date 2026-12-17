# Rushcast | Mumbai airport passenger simulator

Open [CSMIA_Rush_Simulator.html](../output/CSMIA_Rush_Simulator.html) in a browser. It works locally, needs no installation and has no external runtime dependencies. All dates and times use India Standard Time. A timetable and a passenger forecast drive the simulation. Reading live airport data would require an authorised operational feed.

## A 45-second demonstration

1. Pick **18 December 2026**. The base model estimates 152,226 airport passenger movements. It places the busiest entry hour at 05:00–06:00 IST. The figure covers both directions of travel. Only a portion of departing traffic enters the queue.
2. Select **Wait time** and press play. At the standard playback speed one second advances 30 simulated minutes. Scrub the chart to inspect the queue below. **Today** or **Follow IST** switches to a simulated view at Mumbai's current time.
3. Select **Peak day**. An illustrative 8% demand increase takes the maximum queue wait from about 5 to 15 minutes with 26 gates open. Increasing open gates to 28 reduces the peak wait to about 6 minutes. The number of travellers stays the same.
4. Open **30-day outlook** and sort by longest wait. Select any day to see its 15-minute profile. The gate count column gives the lowest constant staffing level that meets the example ten-minute wait target under the simulation assumptions. It is a planning illustration. Actual staffing requires terminal-specific records.

## What the model knows

- The [monthly Python model](../forecast.py) uses 118 consecutive months of [airport traffic data](https://biharinfratales.com/airports/mumbai) through October 2026. See the [AAI report](https://www.aai.aero/sites/default/files/traffic-news/Oct2k26Annex3.pdf#page=5) for the distinction between Mumbai MIAL and Navi Mumbai NMIAL. The local forecast covers November 2026 to December 2027.
- The [timetable notes](source_notes.md) document 6,032 scheduled departures from 14–27 December 2026 and link each dated listing. Other days use the mean of two matching weekdays. The model allocates monthly domestic and international counts by the corresponding daily flight counts. Largest-remainder rounding preserves each segment's monthly sum under normal demand.
- The [airport's sustainability report, page 14](https://csmia-mumbai.adaniairports.com/-/media/Images/AdaniAirMumbai/Latest-Images/Enviroment_And_Sustainability/Report-FY-2025.pdf#page=14) gives FY2025 departing shares of 19.88/39.52 domestic and 8.04/15.60 international. The schedule determines each segment's distribution of departures within the day. No individual flight booking or seat records are available.
- For terminal entries, the model centres lead times on [the airport's departure guide](https://csmia-mumbai.adaniairports.com/en/passenger-guide/departure-guide). Two hours for domestic and four for international flights are reference points. It assumes a truncated normal shape with a 45-minute spread and support from 15 to 345 minutes before takeoff. Passengers on early flights may enter on the preceding day. At the edge of the forecast, the adjacent day uses the nearest month's average volume.
- The default assumption sends 90% of departures through terminal entry. The remainder represents transfers or bypasses. This is adjustable under **Model & data**. Terminal 1 and 2 share one simulated queue. The initial rate of 140 people per gate per hour is close to the blended scale in [a June 2024 capacity report](https://indianexpress.com/article/cities/mumbai/mumbai-airport-entry-points-9386349/lite/). Gate counts and active staffing are illustrative.
- The **Peak day** and **Fewer gates** presets are stress tests. They respectively apply +8% demand and 23 open gates. Changing any setting applies it throughout the selected scenario and the previous day's warm-up. For a rolling comparison the same settings apply to all dates.
- Only the monthly model has historical error scores. The fixed 14-month holdout WAPE was 5.58%. Updating monthly with the preceding month's data produced 4.28% WAPE. Neither result measures daily, hourly or queue accuracy. A dated schedule may change, and the short weekday template cannot capture seasonal timetable changes, variable load factors or holidays reliably.

## Queue model

For every quarter-hour, the simulated terminal entrance can handle open gates × hourly gate rate ÷ 4. Entrants in excess of capacity carry into the next interval. Each day's opening queue uses one full preceding day of warm-up, starting empty. Each date is an independent scenario. Under prolonged overload, the warm-up can understate a multi-day backlog. Extremely long waits indicate infeasible settings.

The chart displays entries at an equivalent hourly rate, sampled every 15 minutes. A clock hour's total is the sum of four bins. The cursor estimates a queue at intermediate times assuming uniform arrivals during each bin. Estimated waiting time equals backlog divided by throughput per minute. Dots illustrate group movement. They do not track individual travellers. The model excludes security, check-in, immigration, baggage and transit times. It cannot tell someone how late they can leave for a flight.

## Replace schedule inputs or export results

Under **Model & data**, download the sample file. Keep the header `date,time,domestic,international` and supply 96 chronological bins per date from 00:00 through 23:45 IST. Values are whole counts of scheduled departures, including zero bins. Use one or more complete days within the forecast period. Importing a file replaces the current set of overrides. Clearing it or reloading restores the original snapshot. A changed day reallocates that month's forecast in proportion to the new counts.

**Export CSV** saves all 96 bins for the chosen day. In **30-day outlook**, it saves the requested period instead. The day export repeats daily passenger totals on each row for reference. Sum only the flow columns, never the daily totals or backlog.

## Rebuild and test

Use Python 3.10+ and Node.js 20+ from the top level of the project. The first two commands rebuild the forecast and the simulator. The last two run independent suites for the monthly forecast and the simulation.

```sh
python forecast.py
python rush/build.py
python -m unittest -q test_forecast
node --test rush/test.cjs
```

The simulator source is split into `engine.js` for calculations, `ui.js` for interaction, `style.css` and `page.html`. The [illustration prompt](artwork.txt) documents the built-in ImageGen artwork used in [the banner](banner.png).
