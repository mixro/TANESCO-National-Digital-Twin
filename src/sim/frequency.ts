/**
 * Simplified system frequency response: one aggregate swing equation for the whole synchronous grid, a
 * first-order governor per plant limited by its headroom, frequency-dependent load, under-frequency load
 * shedding stages and generator under-frequency trips. All parameters are ESTIMATED: TANESCO publishes no
 * inertia constants, governor settings or load-shedding schedule.
 *
 *   df/dt = f0 · (Pm − Pe) / (2 · Σ H·S)          Pe = L · (1 + D · Δf/f0)
 */
import type { Plant } from "@/schemas/assets";
import { UF_TRIP_HZ, UF_TRIP_S } from "./protection";

export const F0 = 50;
/** Inertia constant H (s, on rated MVA) by fuel. */
export const INERTIA_H: Record<string, number> = { Hydro: 3.0, Gas: 4.0, Diesel: 1.5, Solar: 0, Wind: 0, Biomass: 2.5, Coal: 4.0 };
/** Governor droop (pu) and response time constant (s) by fuel. */
export const DROOP: Record<string, number> = { Hydro: 0.05, Gas: 0.05, Diesel: 0.04 };
export const GOV_T: Record<string, number> = { Hydro: 6, Gas: 2.5, Diesel: 1 };
/** Primary reserve a unit can deliver, as a share of its capacity, within its headroom. */
export const RESERVE_SHARE = 0.1;
/** Load damping: % load change per % frequency change. */
export const LOAD_DAMPING = 1.5;
export const GOV_DEADBAND_HZ = 0.05;
export const RATED_PF = 0.85;
/** Under-frequency load-shedding stages (Estimated): threshold, share of the pre-event load, delay incl. breaker. */
export const UFLS_STAGES: { hz: number; share: number; delayMs: number }[] = [
  { hz: 49.0, share: 0.1, delayMs: 200 },
  { hz: 48.8, share: 0.1, delayMs: 200 },
  { hz: 48.6, share: 0.1, delayMs: 200 },
  { hz: 48.4, share: 0.1, delayMs: 200 },
  { hz: 48.2, share: 0.1, delayMs: 200 },
];

export const FREQUENCY_ASSUMPTIONS: string[] = [
  "One aggregate swing equation for the synchronous grid: every generator swings together, so inter-area oscillations and voltage effects are ignored.",
  `Inertia H on rated MVA (pf ${RATED_PF}): hydro ${INERTIA_H.Hydro} s, gas ${INERTIA_H.Gas} s, diesel ${INERTIA_H.Diesel} s. Only plants dispatched in the load flow contribute.`,
  `Governors: ${DROOP.Hydro! * 100}% droop with a first-order response (hydro ${GOV_T.Hydro} s, gas ${GOV_T.Gas} s, diesel ${GOV_T.Diesel} s), a ±${GOV_DEADBAND_HZ} Hz deadband, and at most ${RESERVE_SHARE * 100}% of capacity within the unit's headroom.`,
  `Load falls ${LOAD_DAMPING}% for every 1% fall in frequency. No secondary control (AGC) acts within the simulated window.`,
  `Under-frequency load shedding in ${UFLS_STAGES.length} stages of ${UFLS_STAGES[0]!.share * 100}% each from ${UFLS_STAGES[0]!.hz} Hz down to ${UFLS_STAGES.at(-1)!.hz} Hz, ${UFLS_STAGES[0]!.delayMs} ms including the breaker.`,
  `Generators trip below ${UF_TRIP_HZ} Hz after ${UF_TRIP_S} s; the model then reports a system collapse.`,
];

export interface DispatchedPlant {
  id: string;
  name: string;
  fuel: Plant["fuel"];
  capacityMw: number;
  dispatchMw: number;
}

export interface FrequencyEvent {
  plant: string;
  /** MW lost; defaults to the plant's whole dispatch. */
  lostMw?: number;
  /** Share of the plant's capacity and inertia lost with it (1 = whole plant). */
  lostShare?: number;
}

export interface FrequencyOptions {
  ufls: boolean;
  durationS: number;
  dtS: number;
  tEventS: number;
}

export const DEFAULT_FREQ_OPTIONS: FrequencyOptions = { ufls: true, durationS: 30, dtS: 0.005, tEventS: 1 };

export interface FrequencyResult {
  t: number[];
  f: number[];
  /** Mechanical power change of the remaining generators, MW. */
  govMw: number[];
  /** Load shed so far, MW. */
  shedMw: number[];
  lostMw: number;
  loadMw: number;
  inertiaMws: number;
  rocofHzS: number;
  nadirHz: number;
  nadirS: number;
  /** Frequency at the end of the window. */
  finalHz: number;
  /** Frequency the governors settle at without shedding, Hz. */
  settlingHz: number;
  reserveMw: number;
  stages: { hz: number; mw: number; tS: number }[];
  collapse: boolean;
  collapseS: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function simulateFrequency(plants: DispatchedPlant[], ev: FrequencyEvent, opts: FrequencyOptions = DEFAULT_FREQ_OPTIONS): FrequencyResult {
  const online = plants.filter((p) => p.dispatchMw > 0);
  const loadMw = online.reduce((a, p) => a + p.dispatchMw, 0);
  const hit = online.find((p) => p.id === ev.plant);
  const share = clamp(ev.lostShare ?? 1, 0, 1);
  const lostMw = Math.min(hit?.dispatchMw ?? 0, ev.lostMw ?? (hit?.dispatchMw ?? 0) * share);
  const units = online.map((p) => {
    const lostCap = p.id === ev.plant ? share : 0;
    const cap = p.capacityMw * (1 - lostCap);
    const p0 = p === hit ? p.dispatchMw - lostMw : p.dispatchMw;
    const r = DROOP[p.fuel];
    return {
      p,
      cap,
      p0,
      h: (INERTIA_H[p.fuel] ?? 0) * (cap / RATED_PF),
      r,
      tg: GOV_T[p.fuel] ?? 1,
      up: r ? Math.max(0, Math.min(RESERVE_SHARE * cap, cap - p0)) : 0,
      down: r ? Math.max(0, p0) : 0,
      x: 0,
    };
  });
  const inertiaBefore = online.reduce((a, p) => a + (INERTIA_H[p.fuel] ?? 0) * (p.capacityMw / RATED_PF), 0);
  const inertiaAfter = units.reduce((a, u) => a + u.h, 0);
  const reserveMw = units.reduce((a, u) => a + u.up, 0);
  // quasi-steady frequency without load shedding: governor response (within reserve) + load relief = loss
  const balance = (dfHz: number) => {
    const d = Math.max(0, -dfHz - GOV_DEADBAND_HZ);
    const gov = units.reduce((a, u) => a + (u.r ? Math.min(u.up, (d / F0 / u.r) * u.cap) : 0), 0);
    return gov + (LOAD_DAMPING * loadMw * -dfHz) / F0 - lostMw;
  };
  let lo = -F0 / 2;
  let hi = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (balance(mid) > 0) lo = mid;
    else hi = mid;
  }
  const settlingHz = F0 + (lo + hi) / 2;

  const t: number[] = [];
  const f: number[] = [];
  const govMw: number[] = [];
  const shedMw: number[] = [];
  const stages: FrequencyResult["stages"] = [];
  const armed = UFLS_STAGES.map(() => ({ below: null as number | null, done: false }));
  let freq = F0;
  let shed = 0;
  let nadir = F0;
  let nadirS = 0;
  let belowTrip: number | null = null;
  let collapse = false;
  let collapseS: number | null = null;
  const steps = Math.round(opts.durationS / opts.dtS);
  const sampleEvery = Math.max(1, Math.round(0.05 / opts.dtS));
  let rocof = 0;

  for (let k = 0; k <= steps; k++) {
    const time = k * opts.dtS;
    const after = time >= opts.tEventS;
    const H = after ? inertiaAfter : inertiaBefore;
    const pm = after ? units.reduce((a, u) => a + u.p0 + u.x, 0) : loadMw;
    const df = freq - F0;
    const pe = (loadMw - shed) * (1 + (LOAD_DAMPING * df) / F0);
    const dfdt = H > 0 ? (F0 * (pm - pe)) / (2 * H) : -Infinity;
    if (after && k > 0 && Math.abs(time - opts.tEventS) < opts.dtS / 2) rocof = dfdt;
    if (k % sampleEvery === 0 || k === steps) {
      t.push(Math.round(time * 1000) / 1000);
      f.push(freq);
      govMw.push(units.reduce((a, u) => a + u.x, 0));
      shedMw.push(shed);
    }
    if (collapse) break;
    // governors
    if (after) {
      const dfDb = Math.abs(df) <= GOV_DEADBAND_HZ ? 0 : df - Math.sign(df) * GOV_DEADBAND_HZ;
      for (const u of units) {
        if (!u.r) continue;
        const target = clamp((-dfDb / F0 / u.r) * u.cap, -u.down, u.up);
        u.x += ((target - u.x) / u.tg) * opts.dtS;
      }
    }
    freq = Math.max(40, Number.isFinite(dfdt) ? freq + dfdt * opts.dtS : 40);
    if (freq < nadir) {
      nadir = freq;
      nadirS = time;
    }
    // load shedding
    if (opts.ufls)
      UFLS_STAGES.forEach((s, i) => {
        const a = armed[i]!;
        if (a.done) return;
        if (freq < s.hz) {
          a.below ??= time;
          if ((time - a.below) * 1000 >= s.delayMs) {
            a.done = true;
            const mw = s.share * loadMw;
            shed += mw;
            stages.push({ hz: s.hz, mw, tS: time });
          }
        } else a.below = null;
      });
    // generator under-frequency trip -> collapse
    if (freq < UF_TRIP_HZ) {
      belowTrip ??= time;
      if (time - belowTrip >= UF_TRIP_S) {
        collapse = true;
        collapseS = time;
      }
    } else belowTrip = null;
  }

  return {
    t,
    f,
    govMw,
    shedMw,
    lostMw,
    loadMw,
    inertiaMws: inertiaAfter,
    rocofHzS: rocof,
    nadirHz: nadir,
    nadirS,
    finalHz: f.at(-1) ?? F0,
    settlingHz,
    reserveMw,
    stages,
    collapse,
    collapseS,
  };
}

/** Plants online in a load flow result, for the frequency model. */
export function dispatchedPlants(plants: Plant[], dispatch: Record<string, { dispatchMw: number; inService: boolean }>): DispatchedPlant[] {
  return plants
    .filter((p) => p.grid === "Main-Grid" && p.capacityMw.value)
    .map((p) => ({
      id: p.id,
      name: p.name,
      fuel: p.fuel,
      capacityMw: p.capacityMw.value as number,
      dispatchMw: dispatch[p.id]?.inService ? Math.max(0, dispatch[p.id]!.dispatchMw) : 0,
    }));
}
