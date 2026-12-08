# Tanzania National Grid Digital Twin (research)

An independent research and simulation platform for Tanzania's power transmission grid, built from public regulatory data.

> **Not an official TANESCO or EWURA system.** This project is not affiliated with or endorsed by the Tanzania Electric Supply Company (TANESCO) or the Energy and Water Utilities Regulatory Authority (EWURA). Positions are approximate, routes are schematic, and nothing here should be used for operational decisions.

## What V1 Phase 1 contains

The geographic twin of the transmission system, as a static frontend (no backend):

- **National map** of Tanzania with region boundaries, the 72 grid substations, 18 major power plants and 85 transmission lines from EWURA's December 2025 report. Separate layers for 400, 220, 132 and 66 kV with toggles.
- **Search** across substations, lines and plants. Selecting a result flies the map to it.
- **Asset inspector** (right-hand panel): capacity, peak load, loading, N-1 flag, connected lines, and where every number came from. Each value carries a confidence badge: Published, Estimated, Simulated, Verified or Unknown. Every position carries an "Approximate location" badge.
- **Tables** for substations, lines and plants with sorting and filters. Selecting a row opens the inspector.
- **Placeholder pages** for later phases (all since replaced by working pages).
- **Light and dark themes**: a Light / Dark / System switch at the bottom of the sidebar, saved per browser. The dark theme uses a near-black navy palette (page `#0b0f14`, cards `#121821`, borders `#1f2a37`, links `#7cc4ff`) and switches the basemap to OpenFreeMap's Dark style.
- **Shareable links**: the selected asset is kept in the URL, e.g. `#/map?asset=SS-MOR-KIDATU`.

## What Phase 2 adds: load flow

- **Network model** built in the browser from the same data: one bus per substation (one per voltage level since Phase 5), the 85 lines with Estimated per-km impedances, published substation peak loads, and the major plants as generators.
- **Solver** in plain TypeScript, running in a Web Worker: DC power flow and full AC Newton-Raphson (polar, dense Jacobian). It is checked against the IEEE 14-bus case: voltages within 0.0015 pu and angles within 0.02° of the published MATPOWER solution (`tests/powerflow.test.ts`).
- **Load flow page** (`#/load-flow`) with demand scenarios (system peak, daytime, night minimum, stress), a demand slider, AC/DC switch, power factor and generator voltage. It shows load, generation, losses, highest loading, overloaded lines, the voltage range and unserved load, with tables of line flows, bus voltages and plant dispatch.
- **Line outages**: untick a line on the page, or use "Take out of service" in the inspector. The case reruns at once, islands are detected, and load cut off from generation is reported as unserved.
- **Map**: lines coloured by loading (green to red), chevrons showing the direction of power flow, and out-of-service lines in grey. Toggle it in the layer panel.
- **Inspector**: simulated flow, loading and losses for lines; voltage, angle and load for substations; dispatch for plants.

Every result is labelled **Simulated**, and every modelling input that is not published is labelled **Estimated**. The full list of modelling assumptions is shown on the load flow page and in [docs/LOAD_FLOW.md](docs/LOAD_FLOW.md).

## What Phase 3 adds: single-line diagrams

- **Single-line page** (`#/single-line?asset=SS-DSM-KINYEREZI-1`): an SVG diagram for any grid substation, line end or major plant, generated from the model rather than drawn by hand. Pick an asset from the list, or press **Open single-line diagram** in the inspector.
- **Substations**: one busbar per voltage level (highest at the top), one bay per Annex 21 line with isolator and breaker, generator bays for plants assumed to connect there, same-site ties, transformer units between adjacent levels, shunt reactors and capacitor banks, and the aggregated load on the lowest level.
- **Plants**: one equivalent unit, generator breaker, terminal bus, step-up transformer and the connection to the substation it is assumed to feed.
- **Load flow overlay**: MW in or out of every bay, line loading coloured on the same scale as the map, bus voltage in pu and kV, transformer flow, and dead sections drawn grey and dashed.
- **Clickable breakers**: clicking (or pressing Enter on) a line or generator breaker switches that element out of service. The load flow reruns at once, and the map, load flow page and inspector all see the same outage. Plants can also be switched from the inspector, and plant outages appear on the load flow page.
- Every diagram is labelled **Estimated**: TANESCO does not publish busbar arrangements, transformer counts or ratings. See [docs/SINGLE_LINE.md](docs/SINGLE_LINE.md).

## What Phase 4 adds: power-system studies

- **N-1 contingency** (`#/contingency`): every energised line and every running plant is taken out in turn and the full AC load flow is rerun (about 100 cases in under half a second, in a Web Worker). Cases are ranked by severity and sorted into four outcomes: load lost, AC load flow fails, new overloads or voltage violations, and secure. Problems that already exist before any outage are listed separately and only counted again if an outage makes them worse. Any case can be applied to the live load flow with one click. The screening reruns whenever the load flow inputs or outages change.
- **Map overlay**: "Colour lines by outage impact" in the layer panel colours each line by what happens if it trips.
- **Fault simulation** (`#/short-circuit`): IEC 60909-style three-phase fault levels (S″k, I″k per voltage level, peak i_p) at every substation. Pick a fault location to see the retained voltage across the grid, the lines carrying the most fault current, and each plant's contribution. The engine matches pandapower 3.5.6 to within 0.001 kA on a meshed test network.
- **Inspector**: each line and plant shows what happens if it trips; each substation shows its fault level, with a link to simulate a fault there.

Everything is labelled **Simulated**; machine data, limits and the severity score are **Estimated**. See [docs/CONTINGENCY.md](docs/CONTINGENCY.md) and [docs/SHORT_CIRCUIT.md](docs/SHORT_CIRCUIT.md).

## What Phase 5 adds: transformers and reactive compensation

- **One bus per voltage level**: multi-voltage substations are split, and each pair of levels is joined by two **Estimated** transformer units (rated from the published installed MVA or a typical size, with typical impedance). Units feeding 132 and 66 kV have on-load tap changers with blocking.
- **Shunt elements**: switchable line reactors on long 220/400 kV lines and a capacitor bank at every load bus, all **Estimated**, switched from the operating point when "Automatic voltage control" is on.
- **Switchable everywhere**: transformer and shunt breakers can be opened on the single-line diagrams, in the new Transformers and Compensation tabs of the load flow page, and from the inspector.
- **N-1** now screens every transformer unit too (135 cases).
- **Loading**: transformer loading and taps appear in the inspector, the load flow tables and the diagrams. Fault levels now differ by voltage level.

Details and caveats: [docs/TRANSFORMERS.md](docs/TRANSFORMERS.md).

## What Phase 6 adds: regional distribution (synthetic)

TANESCO does not publish feeder routes or registers, so this layer is **generated** and labelled **Synthetic** everywhere. It shows scale and behaviour, not real routes or real assets.

- **Synthetic 33 kV and 11 kV feeders** under each grid substation with a published peak load: one 33 kV feeder per 8 MVA, plus 11 kV feeders in Dar es Salaam and the large city substations. Each feeder has a trunk, spurs, a mid-line recloser on rural feeders and clusters of distribution transformers. Generation is deterministic (seeded by substation id).
- **Customers** (4,982,259, EWURA FY2023/24) are shared between substations by load.
- **Feeder loading and voltage** from the transmission load flow: each feeder takes its share of the substation's load and voltage, solved radially with losses.
- **Scenarios**: trip or restore a feeder, put a fault on any section (fault current, which device trips, customers off before and after switching, customer minutes lost), or take a whole grid substation out.
- **Region explorer** (`/distribution?region=`): every region, its substations and feeders, published national SAIFI/SAIDI/CAIDI with sources, and **placeholder** regional SAIFI/SAIDI calibrated to the national figure. Zanzibar's five regions are shown separately as ZECO's network, with no feeders generated.
- **Map**: feeders appear from zoom 8 and transformer clusters from zoom 10, coloured by loading, with a toggle. Clicking one opens it in the inspector.

Details and caveats: [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md).

## What Phase 7 adds: protection, frequency response and interconnections

- **Estimated protection schemes**:
  - distance (21) on lines of 132 kV and above, with teleprotection on 220/400 kV;
  - overcurrent (51) on 66 kV lines;
  - transformer differential and backup overcurrent;
  - busbar differential on 132 kV and above;
  - generator backup and under/over-frequency relays.
  
  Settings are shown in the inspector, and relay tags are drawn on the single-line diagrams.
- **Fault-clearing sequence** on the Faults and protection page: put a fault on a busbar or along a line, and step through which relays pick up, operate and reset, and which breakers open, in time order. The network is solved again after every breaker opens. You can switch busbar protection and teleprotection off, and apply the resulting trips to the load flow.
- **Frequency response** (`/frequency`): an aggregate swing-equation model with governors, load relief and five under-frequency load-shedding stages. It shows the frequency, nadir and recovery after any generator trip, including one JNHPP unit or the whole plant. ECharts plots and a ranking of every single-plant trip are included.
- **International interconnections** (`/interconnections`): each link is labelled Operational, Under construction, Planned, Proposed or Not yet verified, with dated sources. Simulated imports and exports feed the load flow.

Details and caveats: [docs/PROTECTION_DYNAMICS.md](docs/PROTECTION_DYNAMICS.md).

## What Phase 8 adds: control-room view with simulated live readings

There is no SCADA feed, so the "live" readings are **simulated**: the latest load flow with small, slowly varying fluctuations (system demand drift plus a separate term per line, transformer, load and plant), refreshed every second. Every live value carries a "Simulated live" label.

- **Control-room shell**: a status bar with system frequency, demand, generation, losses, net exchange, spinning reserve and the most loaded line (each with a short trend), the time in Tanzania (EAT), alarm counters, an event log and a pause button. A footer shows the newest unacknowledged alarm and the disclaimer.
- **Alarms and events**: alarms are raised from limits on line and transformer loading, busbar voltage, frequency and unserved load, with hysteresis so they do not chatter. Unacknowledged alarms blink until acknowledged. Breaker operations, generator trips and scenario changes go to a time-stamped event log.
- **System overview** (`/overview`, the new start page): KPI tiles with one-minute change and trends, demand and generation over the last minutes, a frequency trend with the normal band, generation by fuel and plant, the most loaded lines, active alarms and a 400/220 kV busbar voltage board.
- **Moving power flow**: dots travel along every energised line on the map in the direction of flow (faster when more loaded), and alarmed substations pulse. On the single-line diagrams, dashes move along each bay and transformer, and overloaded or out-of-limit values blink.
- **Live values everywhere**: the inspector shows live readings with a 5-minute trend; the substation, line and plant tables gain live columns.
- **Generator trips replay frequency**: switching a plant off (from a diagram or the inspector) replays the Phase 7 frequency-response trace in the live frequency, logs the nadir and any load-shedding stages, then AGC brings it back to 50 Hz.
- Motion stops for people who ask their system for reduced motion.

Details: [docs/SCADA_VIEW.md](docs/SCADA_VIEW.md).

## What Phase 9 adds: simulation lab

- **Simulation lab** (`/lab`): eleven predefined scenarios (JNHPP trip, Kinyerezi I trip, drought, evening peak surge, 400 kV Iringa–Dodoma trip, Chalinze transformer failure, Tagamenda busbar fault with and without busbar protection, Ubungo–Kinyerezi line fault, Kenya import loss and a cascading outage) and a panel to inject your own events: trip or restore any line, transformer or generator, a busbar or line fault, a demand change, a fuel derate, an exchange schedule, an interconnector trip, or overload protection on or off.
- Events act on the shared twin, so the map, overview, status bar, single-line diagrams, tables, alarms and event log all respond. Faults run the Estimated protection model; generation, import and demand steps replay the frequency model; load shedding and collapse feed back into the load flow; with overload protection on, overloaded lines and transformers trip and cascades develop.
- A violet banner on every page shows that the lab has disturbed the system, with Stop and **Reset to normal** (restores the inputs from before the first lab event).

Details: [docs/SIMULATION_LAB.md](docs/SIMULATION_LAB.md).

## User guide

The in-app **Documentation** page (`/docs`, last item in the sidebar) explains every page and component, gives step-by-step guides (exploring assets, switching, load flow, N-1, faults and protection, generator trips, lab scenarios and custom events, cross-border exchange, alarms, distribution), and covers confidence labels, alarm limits, limitations, a glossary and troubleshooting.

## Share previews

`index.html` carries Open Graph and Twitter card tags, a description, theme colour, an SVG favicon, an Apple touch icon and a web manifest. The preview image is `public/og-image.jpg` (1200×630, under 100 KB, a dark map of the grid with the title).

WhatsApp, Facebook, LinkedIn, X and Telegram only show the image when its URL is absolute, so build with the public address of the deployed site:

```bash
SITE_URL=https://your-domain.example/ npm run build
# on a sub-path, set both:
VITE_BASE=/TANESCO-National-Digital-Twin/ SITE_URL=https://mixro.github.io/TANESCO-National-Digital-Twin/ npm run build
```

Without `SITE_URL` the build prints a warning and the tags point to relative paths. After deploying, check a link with the Facebook Sharing Debugger (WhatsApp uses the same tags) and re-scrape after changes; WhatsApp caches previews for a while.

## Honesty rules for the data

- Nothing is invented. Values come from the EWURA annexes as printed; see [DATA_SOURCES.md](DATA_SOURCES.md).
- No coordinates are surveyed. Each substation and plant is placed at the centre of its named town or site and labelled **Approximate location**. Where the town could not be identified (Kasiga, Makuyuni, Rhino, the SGR traction substations) the asset has **no** map position rather than a guessed one.
- Lines are straight **schematic** links between endpoint markers, drawn dashed.
- Line impedances are not published. Typical per-km values by voltage are filled in so a load flow can run later, and are marked **Estimated** everywhere.

## Getting started

Requires Node 22.18 or newer (the data script uses Node's built-in TypeScript support).

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run data` | Rebuilds `public/data/*` from `data/raw/*` and validates every record with zod. Fails on a bad row or a dangling reference. |
| `npm run typecheck` | TypeScript, strict mode |
| `npm test` | Vitest: data checks, IEEE 14-bus solver validation, and national-grid load flow checks |
| `npm run build` | data + typecheck + production build into `dist/` |
| `npm run preview` | Serves the production build |

The build is plain static files and uses hash routing, so `dist/` can be served from GitHub Pages, Netlify or Cloudflare Pages. For a sub-path such as GitHub Pages project sites, build with `VITE_BASE=/TANESCO-National-Digital-Twin/ npm run build`.

The basemap is OpenFreeMap (no API key, no SLA). If it cannot be reached, the map falls back to a plain background and the grid still draws.

## Stack

React 19, Vite 8, TypeScript 7 (strict), Tailwind CSS 4, MapLibre GL JS 6 via `react-map-gl`, TanStack Router (hash history), TanStack Query, TanStack Table 9, Zustand and zod 4. Small shadcn-style UI components live in `src/components/ui`.

## Repository layout

```
data/
  raw/                    hand-transcribed EWURA tables, location and endpoint mappings, boundary download
  sources.json            source registry: every record cites one of these ids
docs/ID_SCHEME.md         asset ID rules
scripts/build-data.ts     CSV -> validated GeoJSON/JSON in public/data
public/data/              GENERATED by `npm run data` (committed so `npm run dev` works straight away)
src/
  app/                    layout and router
  routes/                 pages (map, tables, about)
  schemas/                zod: provenance, confidence, substation, line, plant, node, region
  data/                   api.ts is the only file that knows where data comes from
  state/                  Zustand UI store (selection, layer toggles)
  features/map            MapView, layer panel, basemap fallback
  features/inspector      inspector panel and confidence badges
  features/tables         substation, line and plant tables
  features/search         asset search
  features/simulation     load flow page, loading colours, flow arrows
  features/sld            single-line layout (pure), SVG diagram, single-line page
  features/studies        N-1 contingency and fault simulation pages
  features/distribution   region explorer page and feeder map geometry
  features/dynamics       frequency response and interconnections pages
  features/scada          status bar, alarm panel and ticker, system overview page
  features/lab            simulation lab page and lab banner
  features/docs           in-app user guide
  sim/                    pure TS: topology.ts (buses per kV, transformers, shunts), powerflow.ts (DC + AC NR), network.ts (model build, dispatch, islands), contingency.ts,
                          shortcircuit.ts (IEC 60909-style), distribution.ts (synthetic feeders, radial load flow, feeder faults),
                          distributionStats.ts (published statistics, region table), protection.ts (relays, fault clearing),
                          frequency.ts (aggregate frequency response), interconnections.ts, telemetry.ts (simulated live readings, alarms, trends), lab.ts (scenarios and events),
                          worker.ts and studiesWorker.ts
scripts/validation/       pandapower script that produces the short-circuit test fixture
  components/ui           badge, button
  components/scada        sparkline, live badge, severity styles
tests/                    Vitest: data, IEEE 14-bus load flow, national model, single-line layout, N-1, short circuit (pandapower fixture), synthetic distribution, protection, frequency response, cross-border exchange, simulated telemetry and alarms, simulation lab scenarios
```

## Roadmap

1. **Phase 1:** data foundation and geographic twin.
2. **Phase 2:** DC and AC load flow in a Web Worker, validated on IEEE 14-bus. Lines coloured by loading, line outage what-ifs.
3. **Phase 3:** generated single-line diagrams for substations and plants, with the load flow overlaid and switchable breakers.
4. **Phase 4:** N-1 contingency screening of lines and plants, and IEC 60909-style fault levels with a fault simulator.
5. **Phase 5:** one bus per voltage level, Estimated transformers with tap changers, capacitor banks and switchable line reactors.
6. **Phase 6:** synthetic 33 kV and 11 kV feeders by region with loading, faults, outages and placeholder reliability indices.
7. **Phase 7:** Estimated protection with fault-clearing sequences, aggregate frequency response with load shedding, and international interconnections with simulated exchange.
8. **Phase 8:** control-room view: simulated live readings, alarms and event log, system overview, moving power flow on the map and diagrams.
9. **Phase 9 (this release):** simulation lab with predefined scenarios and event injection acting on the whole twin.
10. **Next:** real SCADA integration needs TANESCO data and a backend (only `src/data/api.ts` and `src/state/telemetry.ts` would change). Before that: the Grid Code's own load-shedding schedule, single-phase faults and earth-fault protection, regional SAIFI/SAIDI from EWURA's charts, generator reactive limits.

A FastAPI + PostGIS backend can replace the static files later by changing `src/data/api.ts` only.

## Licence and attribution

Grid data: EWURA, *The Electricity Sub-Sector Regulatory Performance Updates – December 2025*. Region boundaries: geoBoundaries (ODbL, © OpenStreetMap contributors). Basemap: © OpenMapTiles, © OpenStreetMap contributors, served by OpenFreeMap.
