# Data sources

Every record in `public/data/assets.json` cites one or more source ids from [`data/sources.json`](data/sources.json). This file explains each source, how it was imported and what is known to be wrong or uncertain.

## Confidence levels

| Level | Meaning |
| --- | --- |
| `verified` | Checked against a primary record or site visit. Nothing in V1 is verified. |
| `published` | Copied from a public source as printed. |
| `estimated` | Filled in by this project, not from an official source. |
| `simulated` | Output of this project's model (Phase 2 onwards). |
| `unknown` | No value available. |

Location precision is tracked separately: `surveyed` (none in V1), `locality` (centre of the named town or site), `unknown` (not placed on the map).

## EWURA December 2025 report

*The Electricity Sub-Sector Regulatory Performance Updates – December 2025*, Energy and Water Utilities Regulatory Authority.
URL: https://www.ewura.go.tz/uploads/documents/en-1771937532-Electricty%20Sub-Sector%20Performance%20Updates_Dec_2025.pdf

The tables were transcribed by hand from the PDF on 8 Dec 2026 into CSV. The raw CSVs keep the published spelling and values.

| Source id | Annex | Printed pages | Raw file | Rows |
| --- | --- | --- | --- | --- |
| `EWURA-2025-12-A21` | Annex 21: Details of Transmission Line Infrastructure | 108–111 | `data/raw/ewura-2025-12-annex21-lines.csv` | 85 lines (7 × 400 kV, 32 × 220 kV, 39 × 132 kV, 7 × 66 kV) |
| `EWURA-2025-12-A22` | Annex 22: Details of Grid Substation Infrastructure | 111–115 | `data/raw/ewura-2025-12-annex22-substations.csv` | 72 substations |
| `EWURA-2025-12-A20` | Annex 20: Power Plants Performance Data | 102–107 | `data/raw/ewura-2025-12-annex20-plants-major.csv` | 18 of 94 plants (see below) |

Columns imported:

- **Lines:** name, voltage, outage count, outage minutes, route length (km), capacity (MW, the column headed "Capacity (MW) = A"). Columns to the right of capacity (peak demand, loading) were not transcribed in this release.
- **Substations:** name, EWURA region (TANESCO zone names such as "Kinondoni South"), installed capacity (MVA), peak load (MVA), N-1 flag (1 = yes, blank = not stated), defective capacity (MVA).
- **Plants:** only main-grid plants of about 20 MW or more plus the Mtwara off-grid gas plants. Small IPPs, own-use plants and cross-border imports are not imported yet.

Known issues:

- Annex 22's peak load total row says 3,909 MVA; the rows sum to 3,913.2 MVA. The installed total (7,877 MVA) matches. The difference is probably Kurasini, printed as 43.206.
- Line 65 (132 kV Mbagala–Gongolamboto) has no route length in the annex.
- EWURA's narrative states 8,303.87 km of transmission lines; the annex rows sum to about 8,135 km.
- Line 5 (400 kV Lemugur–Isinya) ends in Kenya. Isinya is included as an external node.

## Line endpoint mapping (project assumption)

Annex 21 names lines by town ("Iringa–Dodoma"), while Annex 22 lists substations by their own names ("Tagamenda"). `data/raw/line-endpoints.csv` maps every line to two endpoints and records each assumption in a `mapping_note` that the inspector shows. The main assumptions:

- Iringa → Tagamenda; Morogoro → Msamvu; Bukoba → Kibeta; Arusha (66 kV) → Njiro; Tanga → Majani Mapana.
- "New Chalinze" / "New CH1" → the 1,000 MVA Chalinze 400/220 kV station (Annex 22 row 4); "Old Chalinze" → the 45 MVA Chalinze 132 kV station (row 38).
- Kinyerezi lines connect to Kinyerezi I.
- "Dodoma–Singida old" and "Singida/Shinyanga old" are treated as second circuits alongside the 400 kV lines.

Endpoints that are not grid substations in Annex 22 are stored as **other nodes** (`XN-…`): Isinya (Kenya), Rusumo, Zanzibar, Jangwani, Rhino and three SGR traction substations.

## Locations (`TWIN-LOCALITY`)

`data/raw/substation-locations.csv`, `data/raw/other-nodes.csv` and the plant CSV hold one latitude/longitude per asset, placed at the approximate centre of the named town or site. They are not surveyed and can be several kilometres off. Every one is labelled **Approximate location** in the app.

Not placed (no coordinates, not drawn): Kasiga, Makuyuni, Rhino and the SGR traction substations. Lines touching them are listed in the tables but not drawn.

Corrections with a public source (OpenStreetMap power features, TANESCO project documents) are welcome. Change the CSV, cite the source in `location_note`, and run `npm run data`.

## Electrical parameters (`TWIN-TYPICAL-PARAMS`)

Annex 21 does not publish impedances. So that Phase 2 can run a load flow, each line gets typical overhead-line values for its voltage, all marked **Estimated**:

| kV | R (Ω/km) | X (Ω/km) | B (µS/km) |
| --- | --- | --- | --- |
| 400 | 0.03 | 0.32 | 3.6 |
| 220 | 0.08 | 0.41 | 2.8 |
| 132 | 0.16 | 0.40 | 2.85 |
| 66 | 0.30 | 0.40 | 2.8 |

These are rules of thumb, not conductor-specific values. The 132 kV Jangwani–NCC underground cable uses the overhead value and is therefore wrong.

## Distribution statistics (Phase 6)

- `EWURA-FY2023-24-PERF`: EWURA Electricity Sub-Sector Regulatory Performance Report FY2023/24. National customers (4,982,259), distribution line length (188,266.23 km), T&D losses (14.61%), SAIFI 14, SAIDI 554 min, CAIDI 40.8 min, and the FY2022/23 values (26, 1,536 min). Regional SAIFI/SAIDI appear only as charts and are not transcribed.
- `NAO-2020-RELIABILITY`: National Audit Office performance audit on the accessibility and reliability of electricity supply (March 2020). TZS 1374:2011 targets (SAIFI below 3, SAIDI below 650 min) and average outage counts on 33 kV and 11 kV lines.
- `DAILYNEWS-2025-OUTAGES`: press summary of the FY2023/24 reliability figures, cited for context only.
- `TWIN-SYNTHETIC-DIST`: the synthetic feeders, sections and distribution transformers generated by this project. Not real routes or assets; see [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md).

## Region boundaries (`GEOBOUNDARIES-TZA-ADM1`)

geoBoundaries gbOpen, Tanzania ADM1, simplified (build date 12 Dec 2023; source OpenStreetMap / Wambacher; boundary year 2015). Licence: Open Database License 1.0, © OpenStreetMap contributors. Raw file and metadata are in `data/raw/boundaries/`. Coordinates were rounded to 4 decimal places.

It has **30 regions**: Songwe (created in 2016) is still part of Mbeya. Replacing it with the HDX COD-AB dataset (31 regions, CC BY-IGO) is on the list.

## Basemap

OpenFreeMap `positron` style (© OpenMapTiles, data © OpenStreetMap contributors). No API key, no SLA. The app falls back to a plain background if it cannot be reached.
