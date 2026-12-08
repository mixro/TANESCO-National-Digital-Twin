# Single-line diagrams (Phase 3)

Diagrams are generated in the browser from the asset model and the current load flow result. Nothing is drawn by hand, so adding a line to `data/raw` adds a bay to both of its substations.

Code: `src/features/sld/layout.ts` (pure layout, tested in `tests/sld.test.ts`), `SldDiagram.tsx` (SVG symbols) and `SingleLinePage.tsx` (route `#/single-line?asset=<id>`).

## What is drawn

| Element | Source | Confidence |
|---|---|---|
| Voltage levels | kV of the lines ending at the substation (Annex 21) | Published |
| Line bays | one per Annex 21 line and circuit | Published |
| Busbar arrangement | one single busbar per level | **Estimated** (typical) |
| Isolators and breakers | one of each per bay | **Estimated** (typical) |
| Transformers | two units between adjacent levels, with rating, tap and loading | **Estimated**: count, ratings and impedances not published |
| Shunts | line reactors and capacitor banks below the busbar, with steps in service and MVAr | **Estimated** |
| Generator bays | plants whose `connectsTo` is this substation | **Estimated** connection point |
| Same-site links | Kinyerezi tie; Ubungo 220/132 kV transformers drawn as bays to the other yard | **Estimated** |
| Load | aggregated load on the lowest level, from the scenario | **Simulated** |
| Plant diagrams | one equivalent unit and one step-up transformer | **Estimated** |

## Load flow overlay

- Bay flows are the sending-end MW from the load flow. ▲ means power leaves the busbar into the bay, ▼ means it comes into the busbar.
- Line bays use the same loading colours as the map (green below 50%, red at 120% and above).
- Each level shows its own per-unit voltage.
- Each transformer unit shows its flow, loading and tap. The bay flows on each substation add up to the transformer losses, which the tests check.
- Sections with no supply are drawn grey and dashed.

## Switching

Clicking a line, transformer or shunt breaker adds that element to the outage list, and clicking a generator breaker adds the plant to the plant outage list. Both lists are shared with the load flow page, the map and the inspector, and the load flow reruns in the Web Worker straight away.  The Kinyerezi tie and the plant step-up transformers are drawn but cannot be switched.

## Not modelled yet

- Real busbar arrangements (double busbar, breaker-and-a-half, bus couplers and sections)
- Real transformer data and bus couplers
- Protection and metering
