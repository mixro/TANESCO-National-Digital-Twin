# Fault simulation (Phase 4)

Code: `src/sim/shortcircuit.ts`. Page: `#/short-circuit?bus=<id>`. Tests: `tests/shortcircuit.test.ts`. Reference script: `scripts/validation/sc_pandapower.py`.

## Method (IEC 60909-0 style, three-phase, maximum currents)

- An equivalent voltage source c·Un/√3 is applied at the fault, with c = 1.1.
- Loads, line charging, shunt reactors and the pre-fault load flow are ignored, as the standard prescribes.
- Lines use the same estimated per-km R and X as the load flow. Same-site ties are 0.01 pu.
- Each plant is a power-station unit: a generator with subtransient reactance X″d plus a unit transformer. The correction factor is K_S = c / (1 + |X″d − x_T|·sin φ), assuming the transformer ratios equal the nominal voltages.
- The bus impedance matrix comes from a complex inversion of Ybus, island by island. An island with no plant has no fault current.
- Calculated per bus:
  - S″k = c / |Z_kk| × 100 MVA;
  - I″k = S″k / (√3·U_n) at every voltage level of the substation;
  - i_p = κ·√2·I″k, with κ from the R/X ratio at the fault (method B: 1.15·κ, at most 2.0).
- **Fault detail:**
  - Retained voltages are 1 − Z_ik / Z_kk, assuming 1.0 pu before the fault.
  - Branch currents come from the voltage changes across each branch.
  - Each plant's contribution comes from the voltage change at its bus divided by its source impedance.

## Estimated inputs

| Input | Value |
|---|---|
| X″d | 0.22 pu for hydro; 0.15 pu for gas and diesel |
| R″G | 0.05·X″d at 100 MVA or more; 0.07·X″d below |
| Rated power | capacity / 0.85 |
| Unit transformer | uk = 12%, uR = 0.4% on the generator rating |
| Interconnectors | no infeed from Kenya, Zambia, Uganda or Rwanda |

Substation transformers use the Estimated ratings and impedances from TRANSFORMERS.md (taps at nominal), so each voltage level of a substation has its own fault level.

## Validation

`scripts/validation/sc_pandapower.py` builds a meshed six-bus, 132 kV network with two external grids and one generator in pandapower 3.5.6, and runs `calc_sc(case="max", kappa_method="B", topology="meshed")`. The results are saved in `tests/fixtures/sc-pandapower.json`. The browser engine reproduces I″k at every bus to within 0.001 kA, and i_p to within 0.01 kA.

The tests also check a hand calculation on a two-bus radial case, and that the branch currents into the faulted bus add up to I″k.

## Not modelled yet

- Single-phase, two-phase and two-phase-to-earth faults. These need zero-sequence data and earthing arrangements, which are not published.
- Real transformer impedances and tap positions.
- The decay of the DC and AC components, and breaking currents I_b.
- Comparison with switchgear ratings, which are not published.
