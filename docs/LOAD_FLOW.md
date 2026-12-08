# Load flow (Phase 2)

All results are **Simulated**. They come from published EWURA data plus the **Estimated** modelling inputs below, and they are not TANESCO measurements.

## Solver

`src/sim/powerflow.ts` is plain TypeScript with no dependencies. It works on any network that has one slack bus.

- **DC:** builds the B matrix from branch reactances (and taps), removes the slack bus, solves Bθ = P by Gaussian elimination, then computes flow = Δθ / x. It is lossless.
- **AC:** Newton-Raphson in polar form on the full Y-bus, which includes line charging, off-nominal taps and bus shunts. It uses a dense Jacobian, a 1e-8 pu mismatch tolerance and a 30-iteration cap. It starts from the DC angles.
- If AC does not converge, the app shows the DC solution and says so.

### Validation

`tests/powerflow.test.ts` solves the IEEE 14-bus system (MATPOWER `case14`) and compares the result with the published `runpf` solution:

| Check | Tolerance | Result |
| --- | --- | --- |
| Bus voltage magnitudes | 0.0015 pu | pass |
| Bus voltage angles | 0.02° | pass |
| Slack generation (232.4 MW) | 0.05 MW | pass |
| Total losses (13.39 MW) | 0.05 MW | pass |
| Iterations | ≤ 6 | pass |

A 3-bus hand-solved case checks the DC solver exactly. `tests/network.test.ts` checks the national model: AC converges, generation equals load plus losses, voltages stay in a plausible band, DC and AC flow directions agree on the 400 kV lines, a radial outage leaves load unserved, and a case solves in under 0.5 s.

## National model (`src/sim/network.ts`)

| Element | How it is built | Confidence |
| --- | --- | --- |
| Buses | One per voltage level of each substation (Annex 22) and of each other line endpoint (`<id>@<kV>`, built in `src/sim/topology.ts`). | Levels from Annex 21 |
| Transformers | Two parallel units between adjacent levels, rated from the published installed MVA or a typical size, with typical impedance and on-load tap changers. See [TRANSFORMERS.md](TRANSFORMERS.md). | Estimated |
| Lines | Published route length × typical per-km R, X and B for the voltage level. Base 100 MVA, own kV base. | Length published, impedances estimated |
| Line rating | Annex 21 "Capacity (MW)", compared with MVA flow | Published |
| Loads | Published substation peak load (MVA) × demand level × power factor (default 0.95), on the lowest voltage level | Peak published, scaling estimated |
| Generators | Plants from Annex 20 at their assumed connection substation. Dispatch is proportional to installed capacity within each island. The largest plant in each island is the slack. | Capacity published, dispatch estimated |
| Voltage control | Plants of 50 MW or more hold the generator voltage setpoint (default 1.05 pu, typical for heavily loaded hydro) with unlimited reactive power. Smaller plants run at unity power factor. Tap changers and shunt switching act automatically unless switched off. | Estimated |
| Shunt reactors and capacitor banks | Switchable line reactors at both ends of 220 and 400 kV lines over 100 km; a capacitor bank at every load bus. See [TRANSFORMERS.md](TRANSFORMERS.md). | Estimated |
| Same-site links | Ubungo 220 kV and 132 kV yards are joined by two 220/132 kV transformers; Kinyerezi I and II by a stiff tie | Estimated |

### Demand scenarios

The published substation peaks do not occur at the same time, so their sum (about 3,900 MVA) is far above the system peak. Scenarios scale them:

| Scenario | Demand level |
| --- | --- |
| System peak | 65% of the summed peaks |
| Daytime | 52% |
| Night minimum | 36% |
| Stress | 100% (every substation at its peak at once) |

### Known limitations

- No capacitor banks, SVCs or transformer tap changers are modelled. Voltages at the far ends of long radial lines (Mbeya, Karatu, Kilimanjaro 66 kV) therefore read lower than in reality.
- No generator reactive limits and no economic dispatch.
- Annex 21 lists only one JNHPP–Chalinze 400 kV circuit, so in this model JNHPP's output takes a single path and that line overloads at system peak. Check this against TANESCO's actual evacuation arrangement.
- Substations that no listed line reaches (Mabuki, Mlandizi, Lusu, Same, Mwanga, Kasiga, Kange, Maweni, Sumbawanga, Bunda and Kibara) are left out of the flow. This load is reported separately and is not counted as unserved.
- Zanzibar, the Kenya interconnector and the SGR traction substations are modelled with zero load.

## Next steps

- Cross-check against pandapower offline (`tools/pandapower/`) once the network export is in place.
- Replace typical impedances with conductor-specific values where public tender documents give them.
- Add generator Q limits, transformer taps and switched shunts.
- N-1 contingency screening (Phase 4) can reuse `runSimulation` with one outage at a time.
