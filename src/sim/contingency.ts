/**
 * N-1 contingency screening: take each in-service line and each running plant
 * out in turn, rerun the full load flow, and compare against the pre-contingency
 * (base) case. Pure TypeScript; runs in the studies Web Worker.
 *
 * A violation is "new" when it is absent from the base case, or worse than in the
 * base case by more than the margins below, so existing problems (for example a
 * line already overloaded before any outage) do not mark every case as failing.
 */
import { runSimulation, voltageStart, type SimAssets, type SimInputs, type SimResult } from "./network";
import { buildTopology } from "./topology";

export const N1_LIMITS = { thermalPct: 100, vMin: 0.9, vMax: 1.1, worsenPct: 2, worsenPu: 0.01, unservedMw: 1 };

export type Outcome = "secure" | "violations" | "loss-of-load" | "not-converged";

export interface Violation {
  kind: "overload" | "low-voltage" | "high-voltage";
  /** Line, transformer, or substation/node (for voltages). */
  id: string;
  /** Voltage level, for voltage violations. */
  kv?: number | null;
  /** Loading % or voltage pu after the outage. */
  value: number;
  /** Same quantity in the base case (null = not energised / not present). */
  base: number | null;
}

export interface ContingencyCase {
  /** The element switched out. */
  id: string;
  kind: "line" | "plant" | "transformer";
  outcome: Outcome;
  converged: boolean;
  methodUsed: "ac" | "dc";
  /** Violations that are new or worse than in the base case. */
  violations: Violation[];
  maxLoading: { id: string; pct: number } | null;
  minVoltage: { id: string; vm: number } | null;
  /** Load cut off by this outage, beyond what the base case already loses. */
  lostLoadMw: number;
  islandsAdded: number;
  /** Ranking score: higher = worse. See docs/CONTINGENCY.md. */
  severity: number;
}

export interface ContingencyResult {
  inputsKey: string;
  base: { converged: boolean; overloaded: number; minVm: number | null; unservedMw: number; islands: number };
  /** Violations already present before any outage. */
  baseViolations: Violation[];
  cases: ContingencyCase[];
  counts: Record<Outcome, number>;
  ms: number;
}

export const inputsKey = (i: SimInputs) =>
  JSON.stringify([i.method, i.demandPct, i.powerFactor, i.genVoltage, i.autoControl, [...i.outages].sort(), [...i.plantOutages].sort(), Object.entries(i.interchange ?? {}).filter(([, v]) => v).sort(), Object.entries(i.fuelDerate ?? {}).sort()]);

function violationsOf(r: SimResult): Violation[] {
  const v: Violation[] = [];
  for (const l of Object.values(r.lines))
    if (l.energised && l.loadingPct !== null && l.loadingPct > N1_LIMITS.thermalPct) v.push({ kind: "overload", id: l.id, value: l.loadingPct, base: null });
  for (const t of Object.values(r.transformers))
    if (t.energised && t.loadingPct !== null && t.loadingPct > N1_LIMITS.thermalPct) v.push({ kind: "overload", id: t.id, value: t.loadingPct, base: null });
  if (r.methodUsed === "ac")
    for (const b of Object.values(r.buses))
      for (const lv of b.levels) {
        if (!lv.energised || lv.vm === null) continue;
        if (lv.vm < N1_LIMITS.vMin) v.push({ kind: "low-voltage", id: b.id, kv: lv.kv, value: lv.vm, base: null });
        else if (lv.vm > N1_LIMITS.vMax) v.push({ kind: "high-voltage", id: b.id, kv: lv.kv, value: lv.vm, base: null });
      }
  return v;
}

function baseValue(base: SimResult, v: Violation): number | null {
  if (v.kind === "overload") {
    const l = base.lines[v.id] ?? base.transformers[v.id];
    return l?.energised ? l.loadingPct : null;
  }
  const lv = base.buses[v.id]?.levels.find((x) => x.kv === v.kv);
  return lv?.energised ? lv.vm : null;
}

function isNew(v: Violation): boolean {
  if (v.base === null) return true;
  if (v.kind === "overload") return v.value - v.base > N1_LIMITS.worsenPct || v.base <= N1_LIMITS.thermalPct;
  if (v.kind === "low-voltage") return v.base - v.value > N1_LIMITS.worsenPu || v.base >= N1_LIMITS.vMin;
  return v.value - v.base > N1_LIMITS.worsenPu || v.base <= N1_LIMITS.vMax;
}

/** Severity: MW of load lost + overload above the limit in % + voltage outside limits in pu × 200 (0.1 pu counts like 20% overload). */
function severityOf(c: Pick<ContingencyCase, "violations" | "lostLoadMw" | "converged" | "methodUsed">): number {
  let s = c.lostLoadMw;
  for (const v of c.violations) {
    if (v.kind === "overload") s += v.value - N1_LIMITS.thermalPct;
    else if (v.kind === "low-voltage") s += (N1_LIMITS.vMin - v.value) * 200;
    else s += (v.value - N1_LIMITS.vMax) * 200;
  }
  if (!c.converged) s += 500;
  return s;
}

export function runContingencies(
  assets: SimAssets,
  inputs: SimInputs,
  positions: Record<string, [number, number]> = {},
  base?: SimResult,
): ContingencyResult {
  const t0 = performance.now();
  const topology = buildTopology(assets, positions);
  base ??= runSimulation(assets, inputs, positions, { topology });
  const baseViolations = violationsOf(base as SimResult).map((v) => ({ ...v, base: v.value }));
  const baseLost = base.totals.unservedMw;
  const start = voltageStart(base);

  const elements: { id: string; kind: "line" | "plant" | "transformer" }[] = [
    ...assets.lines.filter((l) => base.lines[l.id]?.energised).map((l) => ({ id: l.id, kind: "line" as const })),
    ...Object.values(base.transformers)
      .filter((t) => t.energised)
      .map((t) => ({ id: t.id, kind: "transformer" as const })),
    ...assets.plants.filter((p) => (base.plants[p.id]?.dispatchMw ?? 0) > 0).map((p) => ({ id: p.id, kind: "plant" as const })),
  ];

  const cases: ContingencyCase[] = elements.map(({ id, kind }) => {
    const r = runSimulation(
      assets,
      kind === "plant" ? { ...inputs, plantOutages: [...inputs.plantOutages, id] } : { ...inputs, outages: [...inputs.outages, id] },
      positions,
      { topology, control: base.control, start },
    );
    const converged = r.converged && r.methodUsed === inputs.method;
    const violations = violationsOf(r)
      .map((v) => ({ ...v, base: baseValue(base, v) }))
      .filter(isNew)
      .sort((a, b) => (b.kind === "overload" ? b.value : 0) - (a.kind === "overload" ? a.value : 0));
    const lostLoadMw = Math.max(0, r.totals.unservedMw - baseLost);
    const outcome: Outcome = !converged
      ? "not-converged"
      : lostLoadMw > N1_LIMITS.unservedMw
        ? "loss-of-load"
        : violations.length > 0
          ? "violations"
          : "secure";
    const c = {
      id,
      kind,
      outcome,
      converged,
      methodUsed: r.methodUsed,
      violations,
      maxLoading: r.maxLoading,
      minVoltage: r.minVoltage,
      lostLoadMw,
      islandsAdded: Math.max(0, r.islands - base.islands),
      severity: 0,
    };
    c.severity = severityOf(c);
    return c;
  });
  cases.sort((a, b) => b.severity - a.severity);

  const counts: Record<Outcome, number> = { secure: 0, violations: 0, "loss-of-load": 0, "not-converged": 0 };
  for (const c of cases) counts[c.outcome]++;

  return {
    inputsKey: inputsKey(inputs),
    base: {
      converged: base.converged,
      overloaded: base.overloaded,
      minVm: base.minVoltage?.vm ?? null,
      unservedMw: base.totals.unservedMw,
      islands: base.islands,
    },
    baseViolations,
    cases,
    counts,
    ms: performance.now() - t0,
  };
}
