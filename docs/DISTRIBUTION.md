# Regional distribution (Phase 6): synthetic feeders

TANESCO does not publish 33 kV or 11 kV feeder routes, feeder counts per substation, or a distribution transformer register. Everything below the grid substations is therefore **generated** and labelled **Synthetic** in the app. It exists to show scale and behaviour (how much load sits where, how feeders load up, what a fault does) and must never be read as real routes or real assets.

Code: `src/sim/distribution.ts` (generation, radial load flow, faults, reliability), `src/sim/distributionStats.ts` (published statistics and the region table), `src/state/distribution.ts`, `src/features/distribution/`. Tests: `tests/distribution.test.ts`.

## Published inputs

| Figure | Value | Source |
| --- | --- | --- |
| TANESCO customers | 4,982,259 | EWURA, Electricity Sub-Sector Regulatory Performance Report FY2023/24 |
| Distribution lines (33 kV, 11 kV and LV) | 188,266 km | same |
| T&D losses | 14.61% | same |
| SAIFI / SAIDI / CAIDI, FY2023/24 | 14 / 554 min / 40.8 min | same |
| SAIFI / SAIDI, FY2022/23 | 26 / 1,536 min | same |
| Targets (TZS 1374:2011) | SAIFI < 3, SAIDI < 650 min | NAO performance audit, March 2020 |
| Average outages per year | 1,548 on 33 kV, 489 on 11 kV | same |
| Grid substation peak loads | per substation | EWURA December 2025, Annex 22 |

Source ids and links are in `data/sources.json` (`EWURA-FY2023-24-PERF`, `NAO-2020-RELIABILITY`, `DAILYNEWS-2025-OUTAGES`, `TWIN-SYNTHETIC-DIST`). EWURA gives regional SAIFI and SAIDI only as charts (Figures 65 and 67); they are not transcribed yet.

## How the network is generated

- **Which substations:** every grid substation with a published peak load and a map position, outside Zanzibar. Generation and switching substations with no published peak (JNHPP, Kinyerezi, Mtera, NPF) get none.
- **Feeder count:** one 33 kV feeder per 8 MVA of published peak, at most 12. Dar es Salaam substations put 50% of their load on 11 kV and the large city substations (Njiro, Mwanza, Dodoma, Mbeya, Kiyungi, Majani Mapana, Msamvu) 30%, one 11 kV feeder per 3.5 MVA, at most 16.
- **Through-flow:** local MV load is capped at 1.25 × the most feeders × design load. Chalinze 400 kV (982 MVA) and Ubungo 220 kV (534 MVA) publish peaks that look like through-flow to other substations; only part of them goes on local feeders, and the page says so.
- **Shape:** rural 33 kV trunks of 30–90 km in five sections with two two-section spurs and a mid-line recloser; urban 33 kV trunks of 8–20 km; 11 kV trunks of 3–10 km in four sections with one spur. Lengths and bearings come from a random generator seeded by the feeder id, so the network is the same on every load.
- **Conductors (Estimated):** trunks ACSR 100 mm² (0.27 + j0.37 Ω/km, 300 A: 17.1 MVA at 33 kV, 5.7 MVA at 11 kV); spurs ACSR 50 mm² (0.54 + j0.39 Ω/km, 200 A).
- **Load points:** every section end carries a cluster of distribution transformers (100 kVA rural, 200 kVA urban 33 kV, 315 kVA at 11 kV, sized for 70% utilisation at peak) with a random share of the feeder's load.
- **Customers:** the national total is shared between substations by local MV load, and between load points by load.
- **Geometry:** fans out from the substation marker and is drawn at about half the electrical length. It is a sketch to give a sense of scale.

The result is about 470 feeders, 3,400 sections, 26,000 distribution transformers and 19,700 km of MV line. The published 188,266 km includes low voltage, so the synthetic MV length is not expected to match it.

## Feeder load flow

- Each feeder takes its share of the substation's load (MW and MVAr) from the transmission load flow, at the substation's lowest modelled voltage level. Substations outside the transmission model (no listed line reaches them) use published peak × demand at nominal voltage.
- The MV busbar sits behind grid transformers with tap changers: it is held at 1.03 pu while the upstream voltage is within ±10%, and follows it outside that range.
- Backward/forward sweep with constant-power loads and series losses, three passes. Section loading is apparent power over rating at the sending-end voltage.

At the default scenario (65% demand) no feeder is overloaded and four long rural feeders fall below 0.9 pu; MV losses are about 38 MW.

## Scenarios

- **Trip a feeder:** everything on it is off.
- **Take a grid substation out:** opens every transmission line into it in the load flow; all its feeders lose supply. Any transmission outage that de-energises a substation does the same.
- **Fault on a section:** three-phase fault current at the middle of the section from the grid fault level at the substation (Phase 4 short-circuit study), a grid transformer of 10% on the installed MVA, and the feeder impedance (c = 1.1). A fault beyond the recloser trips the recloser; any other fault trips the feeder breaker. After 60 minutes of switching, healthy sections upstream are back; the faulted section and everything beyond it wait for repair (240 minutes). Customers off at the trip and after switching, and customer minutes lost, are reported.

## Reliability indicators (placeholders)

The published figures are national only. The regional values in the app use one fault rate per km for the whole country, set so that the customer-weighted SAIFI over all synthetic feeders equals the published national SAIFI of 14; SAIDI uses the national ratio of SAIDI to SAIFI. Customers upstream of a recloser are not interrupted by faults beyond it. The calibrated rate comes out at about 35 faults per 100 km per year, which overstates MV fault rates because the national figures also include interruptions that start on the transmission grid. Regions differ only through feeder length and reclosers. Treat these as placeholders until regional figures are transcribed.

## Zanzibar

Zanzibar's five regions are served by the Zanzibar Electricity Corporation (ZECO), regulated by ZURA. The region explorer lists them separately and generates no feeders; the transmission model treats the Zanzibar cable as zero load.

## What would replace the synthetic layer

- Feeder lists per substation (names, voltage, length, peak) from TANESCO regional offices, even without routes.
- Regional SAIFI/SAIDI from EWURA's charts or the underlying tables.
- Routes for one pilot region, for example from a partner GIS export, loaded as real assets with provenance.
