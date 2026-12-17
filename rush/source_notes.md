# Mumbai schedule sample

The input is an aggregate of 6,032 scheduled departures across 14 local dates. The source was the day-by-day flight list on FlightsFrom, consulted on 17 December 2026. Timetables can change. These numbers describe the listed services, including any cancellations still present, rather than flights verified as operated. Date-specific lists can differ from the navigation bar totals when the publisher updates the site.

Each row of `schedule.csv` represents a 15-minute interval in India Standard Time and gives **counts of flights**, grouped by the listed destination. Preserve zero rows. Within each day, the number of unique flight designators matched the number of listed services. No flight numbers or passenger identifiers are stored.

| Local date | Domestic | International | Listed departures |
|---|---:|---:|---:|
| [2026-12-14](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-14) | 308 | 117 | 425 |
| [2026-12-15](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-15) | 314 | 106 | 420 |
| [2026-12-16](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-16) | 317 | 117 | 434 |
| [2026-12-17](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-17) | 320 | 117 | 437 |
| [2026-12-18](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-18) | 321 | 117 | 438 |
| [2026-12-19](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-19) | 313 | 117 | 430 |
| [2026-12-20](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-20) | 317 | 121 | 438 |
| [2026-12-21](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-21) | 320 | 123 | 443 |
| [2026-12-22](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-22) | 320 | 112 | 432 |
| [2026-12-23](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-23) | 323 | 118 | 441 |
| [2026-12-24](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-24) | 316 | 116 | 432 |
| [2026-12-25](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-25) | 307 | 116 | 423 |
| [2026-12-26](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-26) | 291 | 119 | 410 |
| [2026-12-27](https://www.flightsfrom.com/BOM/departures?departureDate=2026-12-27) | 309 | 120 | 429 |

The Indian destinations used for this snapshot are AIP, AMD, ATQ, AVR, BBI, BDQ, BHJ, BHO, BLR, CCJ, CCU, CJB, CNN, COK, DBR, DED, DEL, DGH, DIU, DXN, GAU, GOI, GOP, GOX, GWL, HBX, HDO, HSR, HYD, IDR, IXB, IXC, IXD, IXE, IXJ, IXM, IXR, IXU, IXZ, JAI, JDH, JGA, JLG, JLR, JSA, KLH, KNU, LKO, MAA, NAG, NMB, PAT, PBD, RDP, RJA, RPR, SXR, TRV, TRZ, UDR, VGA, VNS, VTZ. Other observed destinations were international. Classify new routes before aggregating any replacement schedule. The upload accepts counts only, with the same format as the sample file.

The monthly forecast uses the audited BOM passenger series in the parent project. A weekday average from just two winter weeks is a weak substitute for a future timetable, particularly in summer. Differences in seat count, load factor, travel events and airline relocations can all affect passenger volumes.
