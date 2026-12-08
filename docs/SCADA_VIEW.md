# Control-room view (Phase 8)

The twin has no connection to TANESCO's SCADA or EMS. Everything that looks "live" is **simulated** from the
load flow, so the interface behaves like a control-room display while staying honest about its source. Every
live value is labelled "Simulated live" (or "Simulated").

## How the readings are made

`src/sim/telemetry.ts` (pure, seeded, tested in `tests/telemetry.test.ts`):

| Quantity | Model | Size |
|---|---|---|
| System demand | Ornstein–Uhlenbeck drift on a factor applied to all loads, flows and generation | ±1.2% (1 σ), correlation time 90 s |
| Each line, transformer, load, plant | its own OU term on top | ±0.8%, 25 s |
| Busbar voltage | OU term per level, plus −0.04 pu per unit of demand drift | ±0.0025 pu, 15 s |
| Frequency | OU around 50 Hz | ±0.022 Hz, 8 s |
| Scheduled cross-border exchange | OU on the set point | ±1%, 30 s |

Generation always equals demand + losses + exchange in each snapshot. The base values change only when the
load flow reruns (scenario, outage or exchange change). A tick happens every second (`TICK_MS`), and five
minutes of trends are kept in ring buffers (`History`); the first four minutes are back-filled on load so the
charts are not empty.

When a plant's breaker is opened, `src/state/telemetry.ts` runs the Phase 7 frequency-response model for that
plant and replays its trace in the live frequency, logs the nadir and any load-shedding stages, and then
returns the frequency to 50 Hz with an AGC time constant of 40 s.

## Alarms

| Alarm | Warning | Alarm |
|---|---|---|
| Line and transformer loading | > 90% | > 100% |
| Busbar voltage | outside 0.95–1.05 pu | outside 0.90–1.10 pu |
| Frequency | outside 49.8–50.2 Hz | outside 49.5–50.5 Hz |
| Substation in the model de-energised, load not supplied | | always |

These limits are typical values, **not** the Tanzania Grid Code's. An active alarm clears only once the value is
back inside the limit by a deadband (2 points of loading, 0.003 pu, 0.02 Hz), so values at a limit do not
chatter. New alarms are unacknowledged and blink until acknowledged. Raised and cleared alarms, breaker
operations, generator trips and scenario changes are written to the event log (last 300 entries).

## Animation

- Map: dots travel along each energised line in the direction of active power, at three speeds by loading,
  drawn on a canvas over the map. Substations with an active alarm pulse (red for alarm, amber for warning).
  Line MW labels appear from zoom 6.6 when the basemap (and its fonts) is reachable.
- Single-line diagrams: dashes move along each bay and transformer in the direction of flow; faster means more
  heavily loaded. Overloads and voltages outside 0.90–1.10 pu blink.
- All motion stops when the operating system asks for reduced motion. The status bar's pause button freezes
  the readings.

MapLibre reloads a source whenever `line-dasharray` changes, so the common "ant path" technique (stepping the
dash array every frame) stalls the map; the dots are drawn on a separate canvas instead.
