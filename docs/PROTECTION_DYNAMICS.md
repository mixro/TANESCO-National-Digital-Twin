# Protection, frequency response and interconnections (Phase 7)

Live SCADA integration needs TANESCO data and a backend, so Phase 7 builds the remaining engineering layers in the browser instead. Everything here is **Estimated** (parameters) or **Simulated** (results): TANESCO publishes no relay settings, machine inertia, governor data or load-shedding schedule.

Code: `src/sim/protection.ts`, `src/sim/frequency.ts`, `src/sim/interconnections.ts`, `src/features/studies/ClearingSection.tsx`, `src/features/dynamics/`. Tests: `tests/protection.test.ts`.

## Protection schemes (Estimated)

| Element | Relays | Settings |
| --- | --- | --- |
| Lines 132 kV and above | Distance (21, mho) at both ends | Zone 1 80% instantaneous (25 ms); zone 2 120–150% at 400 ms; zone 3 the line + 120% of the longest next line at 1 s. Directional. |
| Lines 220/400 kV | + permissive overreach teleprotection | Both ends in zone 2 → both trip in 40 ms |
| Lines 66 kV | Overcurrent (51) | 120% of the published line rating, IEC standard inverse, TMS 0.15 |
| Transformers | Differential (87T) + HV backup overcurrent (51) | 87T 25 ms, internal faults only; 51 at 120% of rated current, standard inverse, TMS 0.3, trips both sides |
| Busbars 132 kV and above | Busbar differential (87B) | 25 ms, trips every breaker on the bus |
| Generators | Backup overcurrent (51V), frequency (81U/81O) | 51V at 130% of rated current, 1.2 s; trip below 47.5 Hz for 1 s or above 51.5 Hz for 0.5 s |
| Synthetic MV feeders | 50/51, 51N, auto-reclose | Display only |

Breakers open in 50 ms at 220 kV and above, 70 ms below. Settings appear in the inspector (lines, substations, plants, feeders), and relay tags are drawn on the single-line diagrams.

Earth-fault elements (67N, 51N) are listed but not simulated: the fault studies are three-phase.

## Fault-clearing sequence

On the Faults and protection page, pick a busbar (any voltage level) or a point along a line connected to the selected substation, and choose whether busbar protection and teleprotection are in service.

1. The faulted line is split at the fault point, and the fault is solved with the bus impedance matrix (the same IEC 60909-style network as the short-circuit study).
2. Every relay measures: distance relays compute the apparent impedance V/I and test it against their mho zones, with a directional check. Overcurrent relays apply their inverse-time curve.
3. The earliest relay to operate trips its breakers. After each breaker opens, the network is solved again: relays that no longer see the fault reset, and new ones may pick up.
4. The sequence ends when no source feeds the fault, or reports "not cleared" if no modelled relay can act.

The outcome lists every pickup, operation, breaker opening and reset in time order, with an ECharts timing chart. A button applies the resulting trips to the load flow.

Examples at the default case:
- A Tagamenda 220 kV busbar fault is cleared in 75 ms by busbar protection.
- Without busbar protection, the same fault is cleared in about 1.05 s: remote zone 2 at Kidatu, Kihansi and Mtera, then zone 3 at Dodoma.
- A 66 kV line fault relies on inverse-time overcurrent and generator backup, so it takes about 1.3 s.

## Frequency response

- **Model.** One aggregate swing equation for the synchronous grid: df/dt = f0 · (Pm − Pe) / (2 ΣH·S).
- **Inertia.** Only plants dispatched in the current load flow contribute. H is 3 s for hydro, 4 s for gas and 1.5 s for diesel, on rated MVA at 0.85 power factor.
- **Governors.** 5% droop (4% diesel). First-order response of 6 s for hydro, 2.5 s for gas and 1 s for diesel. ±0.05 Hz deadband. At most 10% of capacity, within each unit's headroom.
- **Load.** Falls 1.5% for every 1% fall in frequency. There is no AGC within the 30 s window.
- **Under-frequency load shedding (Estimated).** Five stages of 10% of load each, at 49.0, 48.8, 48.6, 48.4 and 48.2 Hz, each acting in 200 ms including the breaker.
- **Collapse.** Generators trip if frequency stays below 47.5 Hz for 1 s, and the model then reports a collapse.

At 65% demand, JNHPP carries about 1,390 of 2,460 MW. Tripping the whole plant gives a RoCoF of about −4.6 Hz/s and a nadir of about 47.7 Hz. All five shedding stages operate (about 1,230 MW), and the system recovers to about 49.7 Hz. One JNHPP unit (one ninth of its dispatch) rides through on governors alone, with a nadir of about 49.6 Hz.

The page also ranks every single-plant trip by nadir.

Tanzania's 2011 grid interconnection guidelines for small power producers (Part B, Table B1) set generator trips at 47 Hz and 52 Hz within 0.5 s. The national Grid Code's own under-frequency schedule has not been read yet, so the stages above are typical values.

## International interconnections

| Link | Status | Status date | Source |
| --- | --- | --- | --- |
| Kenya–Tanzania 400 kV (Isinya–Arusha–Singida) | Operational | Dec 2024 | KETRACO; Construction Review (power exchange agreement, 100 → 200 MW) |
| Tanzania–Zambia 400 kV (TAZA) | Under construction (92%) | Oct 2026 | Energy Ministry via Rio Times; EU factsheet |
| Rusumo 220 kV (Rwanda, Burundi) | Operational | Dec 2025 | EWURA Annex 20 (26.67 MW share) |
| Uganda–Tanzania 220 kV (Masaka–Mwanza) | Planned (procurement) | undated | UETCL via Daily Monitor; AU-PIDA |
| Tanzania–Malawi 400 kV (Kyela–Songwe) | Proposed | undated | AU-PIDA |
| Uganda supply to Kagera, Zambia supply to Rukwa, Tanzania–Mozambique | Not yet verified | — | none read yet |

A simulated exchange (±500 MW) can be set wherever the twin has a connection point. It is placed at unity power factor:
- Kenya: at Isinya.
- Rusumo: at the Rusumo node.
- TAZA: at Mbeya 220 kV, because its 400 kV substations are not in the EWURA annexes. It flows over the Makambako–Mbeya 220 kV line, which limits it.
- Uganda: at Mwanza 220 kV.

The load flow reports domestic load and the exchange separately. N-1 and the frequency model use the resulting dispatch.
