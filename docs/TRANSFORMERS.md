# Transformers and reactive compensation (Phase 5)

Code: `src/sim/topology.ts` (elements), `src/sim/network.ts` (control). Tests: `tests/network.test.ts`, `tests/sld.test.ts`, `tests/contingency.test.ts`.

Until Phase 4 each substation was one bus and its voltage levels were joined by ideal transformers. Now:

## One bus per voltage level

Each substation gets one bus for each kV of the Annex 21 lines that end there (key `<id>@<kV>`). Loads sit on the lowest level and plants on the highest. A substation with lines at a single voltage stays a single bus.

## Transformers (all Estimated)

| Item | Value |
|---|---|
| Units | 2 in parallel between each pair of adjacent levels (`TR-<site>-<hv>-<lv>-<unit>`) |
| Rating | Total per pair = the larger of the published installed MVA and a typical size (400/220 kV 1,000 MVA; 400/132 kV 500; 220/132 kV 300; 220/66 or 132/66 kV 100), split evenly between the two units |
| Impedance | 14% (400 kV), 12% (220 kV) or 10% (132 kV) on the unit rating; R = 0.3% |
| Tap changer | ±10% in 1.25% steps on units feeding 132 kV and 66 kV. These hold the lower-voltage bus within 0.015 pu of 1.0, and stop raising it when the higher-voltage side is below 0.95 pu (tap-changer blocking). 400/220 kV units keep a nominal tap. |
| Ubungo | The Ubungo 220 kV and 132 kV yards, which EWURA lists as two stations, are joined by two 220/132 kV units |

Each unit can be switched out from the single-line diagram, the load flow page or the inspector, and each is screened in N-1.

## Shunt elements (all Estimated)

| Element | Size | Switching (automatic voltage control on) |
|---|---|---|
| Line reactors | At both ends of every 220 and 400 kV line over 100 km, together able to absorb the line's full charging, in 4 steps. Aggregated per bus. | Each line's share cancels the charging it is not absorbing at its present flow: `1 − (P / SIL)²`, so none at surge impedance loading. |
| Capacitor banks | 30% of the published peak MVA at each load bus, in 5 MVAr steps | Enough steps to bring the load to a 0.99 power factor |

After that, a shunt moves one more step if its bus is still below 0.93 pu or above 1.07 pu. With automatic control off, reactors stay at 90% (400 kV) or 70% (220 kV) and capacitors at 80% of the local reactive load.

If the AC load flow does not converge at full load, the solver approaches it in stages (50%, 70%, 85%, 95% and 100%), letting the controls act at each stage.

## What this changes

- Power through each transformation now costs reactive power, so voltages sag where large flows cross a substation. Chalinze is the clearest case: JNHPP's output crosses its 400/220 kV units. Losing one unit (of an assumed two) overloads the other and the AC load flow fails. The units' real ratings would settle whether that is a model artefact.
- The default generator voltage is now 1.05 pu (was 1.02) and the default load power factor is 0.95 (was 0.98, which had assumed compensation that is now modelled explicitly).
- The stress scenario (100% of all peaks at once) no longer converges in AC and falls back to DC. The single JNHPP–Chalinze circuit cannot carry the transfer.
- Fault levels now differ by voltage level within a substation.

## Not modelled

- Real transformer data, vector groups and the zero-sequence path
- SVCs and STATCOMs
- Generator reactive limits
- 132 kV line reactors: long, lightly loaded 132 kV lines in the west still run above 1.1 pu at night
