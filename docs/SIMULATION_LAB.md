# Simulation lab (Phase 9)

`/lab` lets you disturb the twin on purpose and watch the whole system respond. Everything is **simulated**
and every parameter is Estimated; nothing here reflects a real TANESCO event or setting.

## How events reach the rest of the twin

The lab does not keep a separate model. Each event changes the same inputs that the rest of the app uses
(`src/state/sim.ts`): outages, generator outages, demand, plant availability by fuel (`SimInputs.fuelDerate`)
and cross-border exchange. The load flow reruns, the simulated telemetry (Phase 8) follows, and the map,
overview, status bar, single-line diagrams, tables, alarms and event log update. Lab actions are written to the
event log with a "Lab:" prefix.

| Event | What it does |
|---|---|
| Trip / restore line, transformer, generator | Adds or removes it from the outage lists |
| Busbar fault, line fault | Builds the short-circuit network for the current state, runs the Estimated protection (`clearFault`), logs the fault current and clearing time, and leaves every element it opened out of service |
| Set demand | Changes the demand scenario; a step up of more than 20 MW is also treated as a sudden loss of balance |
| Derate fuel | Limits the available capacity of all plants of that fuel (for example hydro in a drought) |
| Set exchange, interconnector trips | Sets the scheduled exchange; a trip opens the line and any import over it is lost |
| Overload protection | While on, a line above 115% for 6 s, or a transformer above 130% for 6 s, trips (one per second) |

Sudden losses (generator trips, a lost import, a demand step) replay the Phase 7 frequency model in the live
frequency. During a lab session, the load shed by under-frequency relays is then taken off the demand, and a
frequency collapse trips every generator (a simulated blackout).

**Stop** cancels the remaining scripted events and keeps their effects. **Reset to normal** restores the inputs
from before the first lab event and clears the frequency transient.

## Predefined scenarios

Defined in `src/sim/lab.ts` (`SCENARIOS`); `tests/lab.test.ts` checks that every asset they name exists.
Scenario time is compressed: a drought or an evening ramp plays out in seconds.

| Scenario | Events |
|---|---|
| JNHPP trips | whole plant at t+3 s |
| Kinyerezi I trips | 335 MW gas plant at t+2 s |
| Drought | hydro available 75% → 60% → 45% |
| Evening peak surge | demand 72% → 80% → 88% → 95% |
| 400 kV Iringa–Dodoma trips | with overload protection on |
| Chalinze 400/220 kV transformer fails | one Estimated unit, overload protection on |
| Tagamenda 220 kV busbar fault | cleared by busbar differential |
| Same fault, busbar protection out | cleared by remote distance zones |
| Ubungo–Kinyerezi 220 kV line fault | 30% along the line |
| Kenya import lost | 200 MW import, then the 400 kV Isinya line trips |
| Cascading outage under stress | demand ramp to 82%, Kidatu–Iringa 220 kV and Kinyerezi I trip, overload protection on |
