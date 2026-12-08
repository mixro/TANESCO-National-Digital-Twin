# N-1 contingency screening (Phase 4)

Code: `src/sim/contingency.ts`, run in `src/sim/studiesWorker.ts`. Page: `#/contingency`. Tests: `tests/contingency.test.ts`.

## Method

1. Solve the current operating state, with the method, demand, power factor and any outages set on the load flow page. This is the base case.
2. For every line and transformer unit that is energised in the base case, and every plant that is dispatched, switch that one element out and rerun the full load flow. That is about 135 cases, which take about 3 seconds in a background worker. Each case starts from the base case's voltages and taps; capacitor banks and reactors are reset from the new operating point.
3. Compare each case with the base case and classify it.

| Outcome | Meaning |
|---|---|
| Load lost | More than 1 MW of load is cut off beyond what the base case already loses, either by islanding or by a generation shortfall in an island. |
| AC load flow fails | Newton-Raphson does not converge, so the DC result is used and voltages are not checked. |
| New overloads or voltage limits | A line is above 100% of its published rating, or a bus voltage is outside 0.90 to 1.10 pu. |
| Secure | None of the above. |

A violation is **new** if it does not exist in the base case, or if it is worse by more than 2 percentage points of loading or 0.01 pu of voltage. Limits already broken before any outage are listed separately on the page.

**Severity**, used for ranking, is the sum of:
- MW of load lost;
- the loading above 100%, in percentage points, for each new overload;
- the voltage outside the limits × 200 for each new voltage violation (0.1 pu counts like a 20% overload);
- 500 if the AC load flow fails.

These weights are a choice of this project and are marked Estimated.

## Limits of the screen

- It is steady state only. No protection, special protection schemes, automatic load shedding or operator actions are modelled.
- When a plant trips, the other plants in its island pick up its output in proportion to their capacity, with no reserve or ramp limits.
- Transformer ratings and impedances are Estimated (see TRANSFORMERS.md), so transformer overloads are pointers to check, not findings.
- Every load flow assumption applies, in particular the missing capacitor banks and tap changers. Capacitor banks and line reactors are now modelled (Estimated), but there are no SVCs or generator reactive limits.
- JNHPP–Chalinze is modelled as a single circuit, as it appears in Annex 21, so losing it or JNHPP itself sheds about 600 MW at the default scenario. If it is really a double circuit, add the second circuit to `data/raw` and this result will change.
