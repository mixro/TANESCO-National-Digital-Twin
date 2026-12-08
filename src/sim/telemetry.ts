/**
 * Simulated SCADA telemetry. There is no live feed from TANESCO, so the "real-time" readings are the latest
 * load flow result with small, slowly varying fluctuations on top: a system-wide demand drift and an
 * independent noise term per element (Ornstein–Uhlenbeck processes, so values wander and return rather than
 * jump). Frequency follows its own random walk around 50 Hz, and replays the Phase 7 frequency-response
 * trace after a simulated generator trip. Everything here is SIMULATED and labelled as such in the UI.
 *
 * Pure TypeScript with a seeded generator, so it is deterministic in tests.
 */
import type { SimResult } from "./network";

export const TICK_MS = 1000;
/** Samples kept per trend (1 per tick): 5 minutes. */
export const HISTORY_LEN = 300;

/** Fluctuation sizes (one standard deviation) and correlation times. */
export const DRIFT = {
  demand: { sigma: 0.012, tauS: 90 },
  element: { sigma: 0.008, tauS: 25 },
  voltage: { sigma: 0.0025, tauS: 15 },
  frequency: { sigma: 0.022, tauS: 8 },
  exchange: { sigma: 0.01, tauS: 30 },
} as const;

/** Secondary control (AGC) restores frequency after a disturbance with this time constant. */
export const AGC_TAU_S = 40;

export const TELEMETRY_ASSUMPTIONS: string[] = [
  "No real SCADA data is used. Readings are the latest load flow result with simulated fluctuations, refreshed once a second.",
  `System demand wanders about ±${DRIFT.demand.sigma * 100}% (one standard deviation, correlation time ${DRIFT.demand.tauS} s); every line, transformer, load and plant adds its own ±${DRIFT.element.sigma * 100}% term.`,
  `Busbar voltages vary by about ±${DRIFT.voltage.sigma} pu. Frequency wanders about ±${DRIFT.frequency.sigma} Hz around 50 Hz.`,
  `After a generator trip the frequency replays the estimated frequency-response model (Phase 7), then AGC brings it back to 50 Hz with a ${AGC_TAU_S} s time constant.`,
  "Alarm limits: line and transformer loading 90% (warning) and 100% (alarm); voltage outside 0.95–1.05 pu (warning) and 0.90–1.10 pu (alarm); frequency outside 49.8–50.2 Hz (warning) and 49.5–50.5 Hz (alarm).",
];

// ------------------------------------------------------------------ random numbers

/** Mulberry32: small, fast, seedable. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/** One exact Ornstein–Uhlenbeck step with stationary standard deviation sigma. */
function ou(x: number, sigma: number, tauS: number, dtS: number, r: () => number): number {
  const a = Math.exp(-dtS / tauS);
  return x * a + sigma * Math.sqrt(1 - a * a) * gauss(r);
}

// ------------------------------------------------------------------ state

export interface FrequencyTransient {
  /** Seconds since the event. */
  t: number[];
  /** Frequency deviation from 50 Hz at each t. */
  df: number[];
  /** Telemetry time at which the event happened. */
  startS: number;
}

export interface TelemetryState {
  /** Simulated seconds since start. */
  timeS: number;
  /** System demand deviation (fraction). */
  demand: number;
  /** Frequency noise (Hz). */
  freqNoise: number;
  /** Remaining frequency offset being restored by AGC after a transient ends (Hz). */
  agcHz: number;
  transient: FrequencyTransient | null;
  /** Per-element fluctuation (fraction for flows, pu for voltages). */
  element: Map<string, number>;
  voltage: Map<string, number>;
  exchange: number;
  next: () => number;
}

export function initTelemetry(seed = 1): TelemetryState {
  const next = rng(seed);
  return {
    timeS: 0,
    demand: DRIFT.demand.sigma * gauss(next) * 0.5,
    freqNoise: 0,
    agcHz: 0,
    transient: null,
    element: new Map(),
    voltage: new Map(),
    exchange: 0,
    next,
  };
}

function el(s: TelemetryState, id: string): number {
  let v = s.element.get(id);
  if (v === undefined) {
    v = DRIFT.element.sigma * gauss(s.next);
    s.element.set(id, v);
  }
  return v;
}

function vn(s: TelemetryState, id: string): number {
  let v = s.voltage.get(id);
  if (v === undefined) {
    v = DRIFT.voltage.sigma * gauss(s.next) * 0.5;
    s.voltage.set(id, v);
  }
  return v;
}

/** Advance every fluctuation by dt seconds (mutates and returns the state). */
export function stepTelemetry(s: TelemetryState, dtS = TICK_MS / 1000): TelemetryState {
  const r = s.next;
  s.timeS += dtS;
  s.demand = ou(s.demand, DRIFT.demand.sigma, DRIFT.demand.tauS, dtS, r);
  s.freqNoise = ou(s.freqNoise, DRIFT.frequency.sigma, DRIFT.frequency.tauS, dtS, r);
  s.exchange = ou(s.exchange, DRIFT.exchange.sigma, DRIFT.exchange.tauS, dtS, r);
  for (const [k, v] of s.element) s.element.set(k, ou(v, DRIFT.element.sigma, DRIFT.element.tauS, dtS, r));
  for (const [k, v] of s.voltage) s.voltage.set(k, ou(v, DRIFT.voltage.sigma, DRIFT.voltage.tauS, dtS, r));
  if (s.transient) {
    const tr = s.transient;
    const since = s.timeS - tr.startS;
    if (since > (tr.t.at(-1) ?? 0)) {
      s.agcHz = tr.df.at(-1) ?? 0;
      s.transient = null;
    }
  } else if (s.agcHz !== 0) {
    s.agcHz *= Math.exp(-dtS / AGC_TAU_S);
    if (Math.abs(s.agcHz) < 1e-4) s.agcHz = 0;
  }
  return s;
}

/** Start replaying a frequency trace (t in s from the event, f in Hz). */
export function startTransient(s: TelemetryState, t: number[], f: number[]): void {
  s.transient = { t, df: f.map((x) => x - 50), startS: s.timeS };
  s.agcHz = 0;
}

function interp(t: number[], y: number[], x: number): number {
  if (!t.length) return 0;
  if (x <= (t[0] as number)) return y[0] as number;
  let lo = 0;
  let hi = t.length - 1;
  if (x >= (t[hi] as number)) return y[hi] as number;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if ((t[m] as number) <= x) lo = m;
    else hi = m;
  }
  const t0 = t[lo] as number;
  const t1 = t[hi] as number;
  return (y[lo] as number) + (((y[hi] as number) - (y[lo] as number)) * (x - t0)) / (t1 - t0);
}

export function frequencyHz(s: TelemetryState): number {
  let df = s.freqNoise + s.agcHz;
  if (s.transient) df += interp(s.transient.t, s.transient.df, s.timeS - s.transient.startS);
  return 50 + df;
}

// ------------------------------------------------------------------ live snapshot

export interface LiveSnapshot {
  timeS: number;
  frequencyHz: number;
  /** System demand factor (1 = the load flow's demand). */
  demandFactor: number;
  result: SimResult;
}

const scale = (v: number, f: number) => v * f;

/** The load flow result as it would read on a SCADA screen right now. Does not mutate `base`. */
export function liveResult(base: SimResult, s: TelemetryState): LiveSnapshot {
  const d = 1 + s.demand;
  const lines: SimResult["lines"] = {};
  let maxLoading: SimResult["maxLoading"] = null;
  let overloaded = 0;
  for (const [id, l] of Object.entries(base.lines)) {
    if (!l.energised) {
      lines[id] = l;
      continue;
    }
    const f = d * (1 + el(s, id));
    const loadingPct = l.loadingPct === null ? null : l.loadingPct * f;
    lines[id] = { ...l, pFromMw: scale(l.pFromMw, f), pToMw: scale(l.pToMw, f), qFromMvar: scale(l.qFromMvar, f), sMva: scale(l.sMva, f), lossMw: l.lossMw * f * f, loadingPct };
    if (loadingPct !== null) {
      if (!maxLoading || loadingPct > maxLoading.pct) maxLoading = { id, pct: loadingPct };
      if (loadingPct > 100) overloaded++;
    }
  }
  const transformers: SimResult["transformers"] = {};
  let overloadedTransformers = 0;
  for (const [id, t] of Object.entries(base.transformers)) {
    if (!t.energised) {
      transformers[id] = t;
      continue;
    }
    const f = d * (1 + el(s, id));
    const loadingPct = t.loadingPct === null ? null : t.loadingPct * f;
    transformers[id] = { ...t, pHvMw: t.pHvMw * f, pLvMw: t.pLvMw * f, qHvMvar: t.qHvMvar * f, sMva: t.sMva * f, lossMw: t.lossMw * f * f, loadingPct };
    if (loadingPct !== null && loadingPct > 100) overloadedTransformers++;
  }
  const dv = -0.04 * s.demand; // heavier load, slightly lower voltage
  let minVoltage: SimResult["minVoltage"] = null;
  let maxVoltage: SimResult["maxVoltage"] = null;
  const buses: SimResult["buses"] = {};
  for (const [id, b] of Object.entries(base.buses)) {
    if (!b.energised) {
      buses[id] = b;
      continue;
    }
    const fl = d * (1 + el(s, `load:${id}`));
    const fg = d * (1 + el(s, `gen:${id}`) * 0.5);
    const levels = b.levels.map((lv) => {
      if (lv.vm === null || !lv.energised) return lv;
      const vm = lv.vm + vn(s, lv.key) + dv;
      if (lv.kv !== null) {
        if (!minVoltage || vm < minVoltage.vm) minVoltage = { id, vm, kv: lv.kv };
        if (!maxVoltage || vm > maxVoltage.vm) maxVoltage = { id, vm, kv: lv.kv };
      }
      return { ...lv, vm };
    });
    buses[id] = {
      ...b,
      levels,
      vm: levels[0]?.vm ?? b.vm,
      loadMw: b.loadMw * fl,
      loadMvar: b.loadMvar * fl,
      genMw: b.genMw * fg,
      genMvar: b.genMvar * fg,
      exchangeMw: b.exchangeMw * (1 + s.exchange),
    };
  }
  const plants: SimResult["plants"] = {};
  for (const [id, p] of Object.entries(base.plants)) plants[id] = p.inService ? { ...p, dispatchMw: p.dispatchMw * d * (1 + el(s, `gen:${id}`) * 0.5) } : p;
  const exchangeMw = base.totals.exchangeMw * (1 + s.exchange);
  const loadMw = base.totals.loadMw * d;
  const lossesMw = base.totals.lossesMw * d * d;
  const totals = { ...base.totals, loadMw, lossesMw, exchangeMw, genMw: loadMw + lossesMw + exchangeMw };
  return {
    timeS: s.timeS,
    frequencyHz: frequencyHz(s),
    demandFactor: d,
    result: { ...base, lines, buses, plants, transformers, totals, maxLoading, overloaded, overloadedTransformers, minVoltage, maxVoltage },
  };
}

// ------------------------------------------------------------------ alarms

export type Severity = "critical" | "warning" | "info";

export interface AlarmCondition {
  /** Stable key: one alarm per element and kind. */
  key: string;
  severity: Exclude<Severity, "info">;
  /** Asset to open (line, substation or plant id); null for system-wide alarms. */
  element: string | null;
  text: string;
  value: number;
}

export const LIMITS = {
  loadingWarn: 90,
  loadingAlarm: 100,
  vWarn: [0.95, 1.05] as const,
  vAlarm: [0.9, 1.1] as const,
  fWarn: [49.8, 50.2] as const,
  fAlarm: [49.5, 50.5] as const,
  /** An active alarm clears only once the value is this far back inside the limit (hysteresis). */
  loadingDeadband: 2,
  vDeadband: 0.003,
  fDeadband: 0.02,
};

/**
 * Alarm conditions in a live snapshot. `active` holds the keys currently raised, so a value hovering at a limit
 * does not chatter: an existing alarm stays until the value is back inside by the deadband.
 */
export function evaluateAlarms(live: LiveSnapshot, nameOf: (id: string) => string, active: ReadonlySet<string> = new Set()): AlarmCondition[] {
  const out: AlarmCondition[] = [];
  const r = live.result;
  const loading = (key: string, element: string, label: string, pct: number | null) => {
    if (pct === null) return;
    const kA = `${key}:alarm`;
    const kW = `${key}:warn`;
    const db = LIMITS.loadingDeadband;
    if (pct > LIMITS.loadingAlarm || (active.has(kA) && pct > LIMITS.loadingAlarm - db))
      out.push({ key: kA, severity: "critical", element, text: `${label} overloaded ${pct.toFixed(0)}%`, value: pct });
    else if (pct > LIMITS.loadingWarn || (active.has(kW) && pct > LIMITS.loadingWarn - db))
      out.push({ key: kW, severity: "warning", element, text: `${label} loading high ${pct.toFixed(0)}%`, value: pct });
  };
  for (const [id, l] of Object.entries(r.lines)) if (l.energised) loading(`ld:${id}`, id, nameOf(id), l.loadingPct);
  for (const [id, t] of Object.entries(r.transformers)) if (t.energised) loading(`tx:${id}`, t.sub, `${nameOf(t.sub)} ${t.hvKv}/${t.lvKv} kV T${t.unit}`, t.loadingPct);

  for (const [id, b] of Object.entries(r.buses)) {
    if (!b.inModel) continue;
    if (!b.energised) {
      out.push({ key: `dead:${id}`, severity: "critical", element: id, text: `${nameOf(id)} de-energised`, value: 0 });
      continue;
    }
    for (const lv of b.levels) {
      if (lv.vm === null || lv.kv === null || !lv.energised) continue;
      const label = `${nameOf(id)} ${lv.kv} kV`;
      const kA = `v:${lv.key}:alarm`;
      const kW = `v:${lv.key}:warn`;
      const db = LIMITS.vDeadband;
      const outside = (lim: readonly [number, number], d: number) => lv.vm! < lim[0] + d || lv.vm! > lim[1] - d;
      const dir = lv.vm < 1 ? "low" : "high";
      if (outside(LIMITS.vAlarm, active.has(kA) ? db : 0))
        out.push({ key: kA, severity: "critical", element: id, text: `${label} voltage ${dir} ${lv.vm.toFixed(3)} pu`, value: lv.vm });
      else if (outside(LIMITS.vWarn, active.has(kW) ? db : 0))
        out.push({ key: kW, severity: "warning", element: id, text: `${label} voltage ${dir} ${lv.vm.toFixed(3)} pu`, value: lv.vm });
    }
  }

  const f = live.frequencyHz;
  const fdb = LIMITS.fDeadband;
  const outsideF = (lim: readonly [number, number], d: number) => f < lim[0] + d || f > lim[1] - d;
  if (outsideF(LIMITS.fAlarm, active.has("freq:alarm") ? fdb : 0))
    out.push({ key: "freq:alarm", severity: "critical", element: null, text: `System frequency ${f < 50 ? "low" : "high"} ${f.toFixed(2)} Hz`, value: f });
  else if (outsideF(LIMITS.fWarn, active.has("freq:warn") ? fdb : 0))
    out.push({ key: "freq:warn", severity: "warning", element: null, text: `System frequency ${f < 50 ? "low" : "high"} ${f.toFixed(2)} Hz`, value: f });

  if (r.totals.unservedMw > 1)
    out.push({ key: "unserved", severity: "critical", element: null, text: `${r.totals.unservedMw.toFixed(0)} MW of load not supplied`, value: r.totals.unservedMw });
  if (!r.converged) out.push({ key: "solver", severity: "warning", element: null, text: "State estimate did not converge (load flow)", value: 0 });
  return out;
}

// ------------------------------------------------------------------ trends

/** Fixed-length ring buffers of recent samples, keyed by series id. */
export class History {
  readonly len: number;
  private series = new Map<string, Float64Array>();
  private head = 0;
  private count = 0;
  readonly times: Float64Array;

  constructor(len = HISTORY_LEN) {
    this.len = len;
    this.times = new Float64Array(len);
  }

  /** Append one sample for every key (missing keys get NaN). */
  push(timeS: number, values: Record<string, number>): void {
    const i = this.head;
    this.times[i] = timeS;
    for (const [k, v] of Object.entries(values)) {
      let a = this.series.get(k);
      if (!a) {
        a = new Float64Array(this.len).fill(Number.NaN);
        this.series.set(k, a);
      }
      a[i] = v;
    }
    for (const [k, a] of this.series) if (!(k in values)) a[i] = Number.NaN;
    this.head = (i + 1) % this.len;
    this.count = Math.min(this.count + 1, this.len);
  }

  /** Oldest-first copy of a series (and its times). */
  get(key: string): { t: number[]; v: number[] } {
    const a = this.series.get(key);
    const t: number[] = [];
    const v: number[] = [];
    const start = (this.head - this.count + this.len) % this.len;
    for (let n = 0; n < this.count; n++) {
      const i = (start + n) % this.len;
      t.push(this.times[i] as number);
      v.push(a ? (a[i] as number) : Number.NaN);
    }
    return { t, v };
  }

  get size(): number {
    return this.count;
  }
}

/** The values kept as trends for each snapshot: system totals plus every line, transformer, plant and bus. */
export function trendSample(live: LiveSnapshot): Record<string, number> {
  const r = live.result;
  const v: Record<string, number> = {
    "sys:freq": live.frequencyHz,
    "sys:load": r.totals.loadMw,
    "sys:gen": r.totals.genMw,
    "sys:loss": r.totals.lossesMw,
    "sys:exch": r.totals.exchangeMw,
  };
  for (const [id, l] of Object.entries(r.lines)) {
    v[`p:${id}`] = l.energised ? l.pFromMw : 0;
    if (l.loadingPct !== null) v[`ld:${id}`] = l.energised ? l.loadingPct : 0;
  }
  for (const [id, t] of Object.entries(r.transformers)) v[`p:${id}`] = t.energised ? t.pHvMw : 0;
  for (const [id, p] of Object.entries(r.plants)) v[`p:${id}`] = p.inService ? p.dispatchMw : 0;
  for (const [id, b] of Object.entries(r.buses)) {
    if (b.vm !== null && b.energised) v[`v:${id}`] = b.vm;
    v[`load:${id}`] = b.energised ? b.loadMw : 0;
  }
  return v;
}
