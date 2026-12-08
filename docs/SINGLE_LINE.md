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
| Transformers | one ideal transformer between adjacent levels | **Estimated**: count and ratings not published |
| Generator bays | plants whose `connectsTo` is this substation | **Estimated** connection point |
| Same-site ties | `ASSUMED_TIES` in `src/sim/network.ts` | **Estimated** |
| Load | aggregated load on the lowest level, from the scenario | **Simulated** |
| Plant diagrams | one equivalent unit and one step-up transformer | **Estimated** |

## Load flow overlay

- Bay flows are the sending-end MW from the load flow. ▲ means power leaves the busbar into the bay, ▼ means it comes into the busbar.
- Line bays use the same loading colours as the map (green below 50%, red at 120% and above).
- Every level of a substation shows the same per-unit voltage, because the substation is one node in the load flow.
- Transformer flow is the running sum of the injections on the levels above it. The transformer is ideal (lossless), so the bay flows on each substation add up to zero. The tests check this.
- Sections with no supply are drawn grey and dashed.

## Switching

Clicking a line breaker adds that line to the outage list, and clicking a generator breaker adds the plant to the plant outage list. Both lists are shared with the load flow page, the map and the inspector, and the load flow reruns in the Web Worker straight away. Transformer and tie breakers are drawn but cannot be switched, because transformers are not separate branches in the model yet.

## Not modelled yet

- Real busbar arrangements (double busbar, breaker-and-a-half, bus couplers and sections)
- Individual transformers with ratings, impedances and taps
- Reactive compensation, such as shunt reactors and capacitor banks, as separate bays
- Protection and metering
