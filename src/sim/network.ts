/**
 * Turns the asset data into a bus/branch model, dispatches generation, splits
 * islands, and runs the power flow. Pure TypeScript (runs in the Web Worker).
 *
 * Every modelling choice that is not published data is listed in ASSUMPTIONS
 * and shown in the UI. All outputs are "simulated".
 */
import type { GridNode, Line, Plant, Substation } from "@/schemas/assets";
import { solveAc, solveDc, type PFBus, type PFCase, type PFResult } from "./powerflow";
import {
  ASSUMED_TIES,
  BASE_MVA,
  CAP_SHARE,
  CAP_STEP_MVAR,
  CROSS_SITE_TRANSFORMERS,
  REACTOR_COMPENSATION,
  REACTOR_MIN_KM,
  TAP_MAX,
  TAP_MIN,
  TAP_STEP,
  TRANSFORMER_UNITS,
  buildTopology,
  type Topology,
} from "./topology";

export { ASSUMED_TIES, BASE_MVA };

export type Method = "ac" | "dc";

export interface SimInputs {
  method: Method;
  /** Demand as % of the sum of published substation peak loads. */
  demandPct: number;
  powerFactor: number;
  /** Generator voltage setpoint, pu. */
  genVoltage: number;
  outages: string[];
  /** Plants switched off (generator breaker open). */
  plantOutages: string[];
  /** Automatic transformer tap changers and capacitor bank switching (AC only). */
  autoControl: boolean;
  /**
   * Simulated cross-border exchange, MW at unity power factor, by connection point (substation or node id).
   * Positive = export from Tanzania (a load there), negative = import (an injection).
   */
  interchange?: Record<string, number>;
  /**
   * Available share of installed capacity by fuel (0–1), e.g. hydro in a drought. Missing = 1.
   * Used by the simulation lab.
   */
  fuelDerate?: Partial<Record<Plant["fuel"], number>>;
}

/** Tap ratios and capacitor steps, carried from one solve to the next as a warm start. */
export interface ControlState {
  taps: Record<string, number>;
  capSteps: Record<string, number>;
}

export const DEFAULT_INPUTS: SimInputs = { method: "ac", demandPct: 65, powerFactor: 0.95, genVoltage: 1.05, outages: [], plantOutages: [], autoControl: true };

export const SCENARIOS: { id: string; label: string; demandPct: number; note: string }[] = [
  { id: "peak", label: "System peak", demandPct: 65, note: "Substation peaks do not all happen at once; 65% of their sum is assumed coincident." },
  { id: "day", label: "Daytime", demandPct: 52, note: "About 80% of the assumed system peak." },
  { id: "night", label: "Night minimum", demandPct: 36, note: "About 55% of the assumed system peak." },
  { id: "stress", label: "Stress (all peaks at once)", demandPct: 100, note: "Every substation at its published peak simultaneously. Unrealistic upper bound." },
];

export interface SimAssets {
  substations: Substation[];
  nodes: GridNode[];
  lines: Line[];
  plants: Plant[];
}

/** Plants below this hold a fixed output with no voltage control (PQ), so small units on weak lines do not swing reactive power. */
const PV_MIN_MW = 50;
const OLTC_BAND = 0.015;
const OLTC_BLOCK_PU = 0.95;
const SHUNT_VLOW = 0.93;
const SHUNT_VHIGH = 1.07;
const MAX_CONTROL_ROUNDS = 25;

export const ASSUMPTIONS: string[] = [
  "Each substation has one busbar per voltage level (the kV of the lines that end there). Load sits on the lowest level and plants on the highest.",
  `Adjacent levels are joined by ${TRANSFORMER_UNITS} parallel transformers (Estimated): the published installed MVA is split evenly across them where known, otherwise a typical rating is used. Impedance 14% (400 kV), 12% (220 kV) or 10% (132 kV) on the unit rating.`,
  `Transformers feeding 132 kV and 66 kV have on-load tap changers (±10% in ${TAP_STEP * 100}% steps) holding the lower-voltage bus within ${OLTC_BAND} pu of 1.0 when automatic control is on. They stop raising the voltage when the higher-voltage side is below ${OLTC_BLOCK_PU} pu, as tap-changer blocking schemes do. 400/220 kV units keep a fixed nominal tap.`,
  `Each load bus has an Estimated capacitor bank of ${CAP_SHARE * 100}% of its published peak MVA in ${CAP_STEP_MVAR} MVAr steps. With automatic control on, banks are switched to bring the load to a 0.99 power factor.`,
  `Lines of 220 kV and above longer than ${REACTOR_MIN_KM} km get switchable shunt reactors at both ends, together able to absorb their full charging in four steps. With automatic control on, each line's reactors cancel the charging it is not absorbing at its present flow (none at surge impedance loading); otherwise they stay at 90% (400 kV) or 70% (220 kV).`,
  `Shunts are moved one more step if a bus is still below ${SHUNT_VLOW} pu or above ${SHUNT_VHIGH} pu.`,
  "Line R, X and B are typical per-km values for the voltage level (Estimated), multiplied by the published route length.",
  "Line rating = the published Annex 21 capacity (MW), compared against apparent power (MVA).",
  "Load at each substation = published peak load × the demand level, at the chosen power factor.",
  "Generation is dispatched in proportion to installed capacity within each island; the largest plant in an island is the slack and absorbs losses.",
  `Plants of ${PV_MIN_MW} MW or more hold their voltage setpoint with unlimited reactive power; smaller plants run at unity power factor.`,
  "Zanzibar and the SGR traction loads are set to zero load. Cross-border exchange is zero unless set on the Interconnections page (then a unity power factor load or injection at the connection point).",
  ...ASSUMED_TIES.map((t) => t.note),
  ...CROSS_SITE_TRANSFORMERS.map((t) => t.note),
];

// ------------------------------------------------------------------ results

export interface LineResult {
  id: string;
  inService: boolean;
  energised: boolean;
  pFromMw: number;
  qFromMvar: number;
  pToMw: number;
  sMva: number;
  lossMw: number;
  loadingPct: number | null;
  lengthEstimated: boolean;
}

export interface LevelResult {
  kv: number | null;
  key: string;
  energised: boolean;
  vm: number | null;
  vaDeg: number | null;
}

export interface BusResult {
  id: string;
  /** One entry per voltage level, highest first. `vm` above is the highest level's. */
  levels: LevelResult[];
  energised: boolean;
  inModel: boolean; // false = not connected to any generation even with all lines in
  vm: number | null;
  vaDeg: number | null;
  loadMw: number;
  loadMvar: number;
  /** Simulated cross-border exchange served here, MW (positive = export). */
  exchangeMw: number;
  genMw: number;
  genMvar: number;
}

export interface PlantResult {
  id: string;
  dispatchMw: number;
  isSlack: boolean;
  inService: boolean;
}

export interface TieResult {
  id: string;
  a: string;
  b: string;
  pFromMw: number;
  pToMw: number;
}

export interface TransformerResult {
  id: string;
  name: string;
  sub: string;
  hvKv: number;
  lvKv: number;
  unit: number;
  ratingMva: number;
  inService: boolean;
  energised: boolean;
  /** MW from the HV into the LV side (negative = upwards). */
  pHvMw: number;
  /** MW into the transformer at its LV terminal (≈ −pHvMw minus losses). */
  pLvMw: number;
  qHvMvar: number;
  sMva: number;
  lossMw: number;
  loadingPct: number | null;
  tap: number;
}

export interface ShuntResult {
  id: string;
  name: string;
  sub: string;
  kv: number | null;
  kind: "reactor" | "capacitor";
  ratedMvar: number;
  steps: number;
  stepsOn: number;
  inService: boolean;
  energised: boolean;
  /** Reactive power delivered to the bus at the actual voltage (negative for reactors). */
  mvar: number;
}

export interface SimResult {
  inputs: SimInputs;
  methodUsed: Method;
  converged: boolean;
  iterations: number;
  islands: number;
  totals: {
    loadMw: number;
    genMw: number;
    lossesMw: number;
    /** Net simulated export (negative = import). */
    exchangeMw: number;
    unservedMw: number;
    outsideModelMw: number;
    capacityMw: number;
  };
  maxLoading: { id: string; pct: number } | null;
  overloaded: number;
  minVoltage: { id: string; vm: number; kv: number | null } | null;
  maxVoltage: { id: string; vm: number; kv: number | null } | null;
  lines: Record<string, LineResult>;
  buses: Record<string, BusResult>;
  plants: Record<string, PlantResult>;
  ties: Record<string, TieResult>;
  transformers: Record<string, TransformerResult>;
  shunts: Record<string, ShuntResult>;
  overloadedTransformers: number;
  control: ControlState;
  controlRounds: number;
  warnings: string[];
  ms: number;
}

// ------------------------------------------------------------------ model build

function components(n: number, edges: { a: number; b: number }[]): number[] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    adj[e.a]?.push(e.b);
    adj[e.b]?.push(e.a);
  }
  const comp = new Array<number>(n).fill(-1);
  let c = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] !== -1) continue;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const u = stack.pop() as number;
      for (const v of adj[u] ?? [])
        if (comp[v] === -1) {
          comp[v] = c;
          stack.push(v);
        }
    }
    c++;
  }
  return comp;
}

export interface SimOptions {
  /** Pre-built topology (saves time when running many cases). */
  topology?: Topology;
  /** Warm start for taps, e.g. the base case of an N-1 scan. */
  control?: ControlState;
  /** Warm start for voltages, keyed by bus key (`<asset>@<kV>`), e.g. from the base case of an N-1 scan. */
  start?: Record<string, { vm: number; va: number }>;
}

/** Bus voltages of a result, as a warm start for a related case. */
export function voltageStart(r: SimResult): Record<string, { vm: number; va: number }> {
  const out: Record<string, { vm: number; va: number }> = {};
  for (const b of Object.values(r.buses)) for (const l of b.levels) if (l.vm !== null && l.vaDeg !== null) out[l.key] = { vm: l.vm, va: l.vaDeg };
  return out;
}

export function runSimulation(
  assets: SimAssets,
  inputs: SimInputs,
  positions: Record<string, [number, number]> = {},
  opts: SimOptions = {},
): SimResult {
  const t0 = performance.now();
  const warnings: string[] = [];
  const outages = new Set(inputs.outages);
  const topo = opts.topology ?? buildTopology(assets, positions);
  const { busKeys, subOf, kvOf } = topo;
  const n = busKeys.length;
  const auto = inputs.autoControl !== false && inputs.method === "ac";

  // loads on the lowest level of each substation
  const pf = Math.min(1, Math.max(0.5, inputs.powerFactor));
  const tanPhi = Math.tan(Math.acos(pf));
  const pd = new Array<number>(n).fill(0);
  const qd = new Array<number>(n).fill(0);
  for (const s of assets.substations) {
    const i = topo.lowBus(s.id);
    if (i === undefined) continue;
    const p = (s.peakLoadMva.value ?? 0) * (inputs.demandPct / 100) * pf;
    pd[i] = p;
    qd[i] = p * tanPhi;
  }
  // cross-border exchange on the highest level of its connection point
  const px = new Array<number>(n).fill(0);
  for (const [id, mw] of Object.entries(inputs.interchange ?? {})) {
    const i = topo.topBus(id);
    if (i === undefined || !mw) continue;
    pd[i] = (pd[i] as number) + mw;
    px[i] = mw;
  }

  // generators on the highest level
  const gensAt = new Map<number, Plant[]>();
  const plantOut = new Set(inputs.plantOutages ?? []);
  for (const p0 of assets.plants) {
    const f = inputs.fuelDerate?.[p0.fuel];
    const p = f !== undefined && f !== 1 && p0.capacityMw.value ? { ...p0, capacityMw: { ...p0.capacityMw, value: p0.capacityMw.value * Math.max(0, f) } } : p0;
    if (plantOut.has(p.id) || !p.connectsTo || !p.capacityMw.value) continue;
    const i = topo.topBus(p.connectsTo);
    if (i === undefined) continue;
    gensAt.set(i, [...(gensAt.get(i) ?? []), p]);
  }

  const all = topo.edges;
  const live = all.filter((e) => !outages.has(e.id));

  // control state (taps, capacitor steps)
  const taps: Record<string, number> = {};
  for (const t of topo.transformers) taps[t.id] = opts.control?.taps[t.id] ?? 1;
  const capSteps: Record<string, number> = {};
  const shuntLive = new Map<string, boolean>();
  for (const sh of topo.shunts) {
    const on = !outages.has(sh.id) && (sh.kind === "capacitor" || sh.lineIds.some((id) => !outages.has(id)));
    shuntLive.set(sh.id, on);
    // start from the warm start, else capacitors sized to 80% of the local reactive load and reactors at the typical share
    const start =
      (sh.kind === "capacitor"
        ? Math.min(sh.steps, Math.round(((qd[sh.bus] as number) * 0.8) / CAP_STEP_MVAR))
        : Math.round(sh.steps * (REACTOR_COMPENSATION[sh.kv ?? 0] ?? 0)));
    capSteps[sh.id] = inputs.method === "ac" || sh.kind === "reactor" ? start : 0;
  }
  /** MVAr available at 1 pu: reactors only count the ends of in-service lines. */
  const availableMvar = (sh: Topology["shunts"][number]) =>
    sh.kind === "capacitor" ? sh.ratedMvar : sh.lineIds.reduce((a, id, k) => a + (outages.has(id) ? 0 : (sh.lineMvar[k] as number)), 0);
  const shuntMvar = (sh: Topology["shunts"][number]) =>
    (sh.kind === "reactor" ? -1 : 1) * availableMvar(sh) * ((capSteps[sh.id] ?? 0) / sh.steps);
  const bshAt = () => {
    const bsh = new Array<number>(n).fill(0);
    for (const sh of topo.shunts) {
      if (!shuntLive.get(sh.id)) continue;
      bsh[sh.bus] = (bsh[sh.bus] as number) + shuntMvar(sh);
    }
    return bsh;
  };

  // which buses can be supplied at all (everything in service)?
  const fullComp = components(n, all);
  const compHasGen = new Set<number>();
  for (const i of gensAt.keys()) compHasGen.add(fullComp[i] as number);
  const inModel = busKeys.map((_, i) => compHasGen.has(fullComp[i] as number));

  const comp = components(n, live);
  const islandIds = [...new Set(comp)];

  const vm = new Array<number | null>(n).fill(null);
  const va = new Array<number | null>(n).fill(null);
  const pg = new Array<number>(n).fill(0);
  const qg = new Array<number>(n).fill(0);
  const served = new Array<boolean>(n).fill(false);
  const pdServed = new Array<number>(n).fill(0);
  const qdServed = new Array<number>(n).fill(0);
  const flowOf = new Map<string, { pf: number; qf: number; pt: number; qt: number }>();
  const plantResults: Record<string, PlantResult> = {};
  let unservedMw = 0;
  let outsideModelMw = 0;
  let methodUsed: Method = inputs.method;
  let converged = true;
  let iterations = 0;
  let energisedIslands = 0;
  let controlRounds = 0;

  for (const isl of islandIds) {
    const members = busKeys.map((_, i) => i).filter((i) => comp[i] === isl);
    const load = members.reduce((a, i) => a + (pd[i] as number), 0);
    const gens = members.flatMap((i) => (gensAt.get(i) ?? []).map((p) => ({ p, bus: i })));
    if (gens.length === 0) {
      for (const i of members) {
        if (inModel[i]) unservedMw += pd[i] as number;
        else outsideModelMw += pd[i] as number;
      }
      continue;
    }
    if (load === 0) {
      gens.forEach(({ p }) => (plantResults[p.id] = { id: p.id, dispatchMw: 0, isSlack: false, inService: true }));
      continue;
    }
    energisedIslands++;
    const cap = gens.reduce((a, g) => a + (g.p.capacityMw.value ?? 0), 0);
    let scale = 1;
    const target = load * (inputs.method === "ac" ? 1.03 : 1);
    if (target > cap) {
      scale = cap / target;
      warnings.push(`Not enough generation in an island (${Math.round(load)} MW load, ${Math.round(cap)} MW capacity); load there is scaled to ${Math.round(scale * 100)}%.`);
      unservedMw += load * (1 - scale);
    }
    const share = Math.min(1, target / cap);
    const slackGen = gens.reduce((a, g) => ((g.p.capacityMw.value ?? 0) > (a.p.capacityMw.value ?? 0) ? g : a));
    const local = new Map(members.map((i, k) => [i, k]));
    const edges = live.filter((e) => comp[e.a] === isl);
    const islandTr = edges.filter((e) => e.kind === "transformer");
    const islandShunts = topo.shunts.filter((sh) => comp[sh.bus] === isl && shuntLive.get(sh.id));

    const makeCase = (lf = 1): PFCase => {
      const bsh = bshAt();
      return {
        baseMva: BASE_MVA,
        buses: members.map((i) => {
          const gHere = gensAt.get(i) ?? [];
          const capHere = gHere.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0);
          return {
            type: i === slackGen.bus ? "slack" : capHere >= PV_MIN_MW ? "pv" : "pq",
            pd: (pd[i] as number) * scale * lf,
            qd: (qd[i] as number) * scale * lf,
            pg: capHere * share * lf,
            vset: inputs.genVoltage,
            bs: bsh[i] as number,
          } satisfies PFBus;
        }),
        branches: edges.map((e) => ({ ...e.br, from: local.get(e.a) as number, to: local.get(e.b) as number, tap: e.tr ? taps[e.id] : undefined })),
      };
    };

    let pfc = makeCase();
    let res: PFResult = solveDc(pfc);
    if (inputs.method === "ac" && auto) {
      // Set shunts from the operating point, as dispatchers do: line reactors cancel the charging a line is not
      // absorbing itself (a line at its surge impedance loading balances its own reactive power), and capacitor
      // banks bring each load to a 0.99 power factor.
      const pdc = new Map(edges.map((e, k) => [e.id, Math.abs(res.flows[k]?.pf ?? 0)]));
      const edgeById = new Map(edges.map((e) => [e.id, e]));
      for (const sh of islandShunts) {
        if (sh.kind === "reactor") {
          let want = 0;
          let avail = 0;
          sh.lineIds.forEach((id, k) => {
            const e = edgeById.get(id);
            if (!e) return;
            const sil = BASE_MVA / Math.sqrt(e.br.x / e.br.b);
            const q = sh.lineMvar[k] as number;
            avail += q;
            want += q * Math.max(0, 1 - ((pdc.get(id) ?? 0) / sil) ** 2);
          });
          capSteps[sh.id] = avail > 0 ? Math.min(sh.steps, Math.max(0, Math.round((want / avail) * sh.steps))) : 0;
        } else {
          const p = (pd[sh.bus] as number) * scale;
          const want = Math.max(0, (qd[sh.bus] as number) * scale - p * Math.tan(Math.acos(0.99)));
          capSteps[sh.id] = Math.min(sh.steps, Math.round(want / CAP_STEP_MVAR));
        }
      }
      pfc = makeCase();
    }
    if (inputs.method === "ac") {
      /** Automatic voltage control: move taps and switch shunt steps until nothing changes. */
      const control = (start: PFResult, lf: number): PFResult => {
        let ac = start;
        for (let round = 0; auto && ac.converged && round < MAX_CONTROL_ROUNDS; round++) {
          let changed = false;
          const saved = { taps: { ...taps }, steps: { ...capSteps } };
          for (const e of islandTr) {
            // 400/220 kV interbus units keep a fixed tap; taps regulate the 132 and 66 kV side
            if ((e.tr?.lvKv ?? 0) > 132) continue;
            const v = ac.vm[local.get(e.b) as number] as number;
            const vh = ac.vm[local.get(e.a) as number] as number;
            const t = taps[e.id] as number;
            if (Math.abs(v - 1) <= OLTC_BAND) continue;
            // tap-change blocking: do not pull reactive power from a sagging HV side
            if (v < 1 && vh < OLTC_BLOCK_PU) continue;
            // raising the ratio t lowers the LV voltage roughly in proportion
            const want = Math.min(TAP_MAX, Math.max(TAP_MIN, t + Math.sign(v - 1) * TAP_STEP));
            if (Math.abs(want - t) > 1e-9) {
              taps[e.id] = want;
              changed = true;
            }
          }
          for (const sh of islandShunts) {
            const v = ac.vm[local.get(sh.bus) as number] as number;
            const s = capSteps[sh.id] as number;
            // capacitors raise the voltage when switched in, reactors lower it
            const up = sh.kind === "capacitor" ? 1 : -1;
            let next = s;
            // shunts set from the operating point are only moved again for clear voltage problems
            if (v < SHUNT_VLOW) next = s + up;
            else if (v > SHUNT_VHIGH) next = s - up;
            next = Math.min(sh.steps, Math.max(0, next));
            if (next !== s) {
              capSteps[sh.id] = next;
              changed = true;
            }
          }
          if (!changed) break;
          controlRounds++;
          const again = solveAc(makeCase(lf), { initialAnglesDeg: ac.va, initialVm: ac.vm, maxIter: 30 });
          if (!again.converged) {
            // undo the last moves and keep the last good solution
            Object.assign(taps, saved.taps);
            Object.assign(capSteps, saved.steps);
            break;
          }
          ac = again;
        }
        return ac;
      };
      const warm = opts.start && members.every((i) => opts.start?.[busKeys[i] as string]);
      let ac = warm
        ? solveAc(pfc, {
            initialAnglesDeg: members.map((i) => opts.start?.[busKeys[i] as string]?.va ?? 0),
            initialVm: members.map((i) => opts.start?.[busKeys[i] as string]?.vm ?? 1),
            maxIter: 30,
          })
        : solveAc(pfc, { initialAnglesDeg: res.va, maxIter: 30 });
      if (warm && !ac.converged) ac = solveAc(pfc, { initialAnglesDeg: res.va, maxIter: 30 });
      if (ac.converged) ac = control(ac, 1);
      else if (auto) {
        // continuation: approach the full load in stages, letting the controls act at each stage
        let last: PFResult | null = null;
        for (const lf of [0.5, 0.7, 0.85, 0.95, 1]) {
          const st = solveAc(makeCase(lf), { initialAnglesDeg: last?.va ?? solveDc(makeCase(lf)).va, initialVm: last?.vm, maxIter: 30 });
          if (!st.converged) {
            last = null;
            break;
          }
          last = control(st, lf);
        }
        if (last) ac = last;
      }
      pfc = makeCase();
      if (ac.converged) res = ac;
      else {
        converged = false;
        methodUsed = "dc";
        res = solveDc(pfc);
        warnings.push("The AC load flow did not converge for this case. Showing the DC approximation instead.");
      }
    }
    iterations = Math.max(iterations, res.iterations);
    members.forEach((i, k) => {
      pdServed[i] = (pfc.buses[k] as PFBus).pd;
      qdServed[i] = (pfc.buses[k] as PFBus).qd;
      vm[i] = res.vm[k] as number;
      va[i] = res.va[k] as number;
      pg[i] = res.pg[k] as number;
      qg[i] = res.qg[k] as number;
      served[i] = true;
    });
    edges.forEach((e, k) => flowOf.set(e.id, res.flows[k] as PFResult["flows"][number]));
    for (const i of members) {
      const gHere = gensAt.get(i) ?? [];
      const capHere = gHere.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0);
      for (const p of gHere)
        plantResults[p.id] = {
          id: p.id,
          dispatchMw: capHere ? ((pg[i] as number) * (p.capacityMw.value ?? 0)) / capHere : 0,
          isSlack: i === slackGen.bus && p.id === slackGen.p.id,
          inService: true,
        };
    }
    const sp = plantResults[slackGen.p.id];
    if (sp && sp.dispatchMw > (slackGen.p.capacityMw.value ?? 0) * 1.001)
      warnings.push(`${slackGen.p.name} (slack) is above its installed capacity: ${Math.round(sp.dispatchMw)} MW.`);
  }
  for (const p of assets.plants) plantResults[p.id] ??= { id: p.id, dispatchMw: 0, isSlack: false, inService: !plantOut.has(p.id) };

  const ties: Record<string, TieResult> = {};
  for (const t of ASSUMED_TIES) {
    const f = flowOf.get(t.id);
    ties[t.id] = { id: t.id, a: t.a, b: t.b, pFromMw: f?.pf ?? 0, pToMw: f?.pt ?? 0 };
  }

  const lines: Record<string, LineResult> = {};
  const transformers: Record<string, TransformerResult> = {};
  for (const e of all) {
    const f = flowOf.get(e.id);
    const s = f ? Math.max(Math.hypot(f.pf, f.qf), Math.hypot(f.pt, f.qt)) : 0;
    if (e.line) {
      const rating = e.line.capacityMw.value;
      lines[e.id] = {
        id: e.id,
        inService: !outages.has(e.id),
        energised: !!f,
        pFromMw: f?.pf ?? 0,
        qFromMvar: f?.qf ?? 0,
        pToMw: f?.pt ?? 0,
        sMva: s,
        lossMw: f ? f.pf + f.pt : 0,
        loadingPct: f && rating ? (s / rating) * 100 : null,
        lengthEstimated: e.lengthEstimated,
      };
    } else if (e.tr) {
      transformers[e.id] = {
        id: e.id,
        name: e.tr.name,
        sub: e.tr.sub,
        hvKv: e.tr.hvKv,
        lvKv: e.tr.lvKv,
        unit: e.tr.unit,
        ratingMva: e.tr.ratingMva,
        inService: !outages.has(e.id),
        energised: !!f,
        pHvMw: f?.pf ?? 0,
        pLvMw: f?.pt ?? 0,
        qHvMvar: f?.qf ?? 0,
        sMva: s,
        lossMw: f ? f.pf + f.pt : 0,
        loadingPct: f ? (s / e.tr.ratingMva) * 100 : null,
        tap: taps[e.id] ?? 1,
      };
    }
  }
  const shunts: Record<string, ShuntResult> = {};
  for (const sh of topo.shunts) {
    const on = !!shuntLive.get(sh.id);
    const v = vm[sh.bus];
    shunts[sh.id] = {
      id: sh.id,
      name: sh.name,
      sub: sh.sub,
      kv: sh.kv,
      kind: sh.kind,
      ratedMvar: sh.ratedMvar,
      steps: sh.steps,
      stepsOn: capSteps[sh.id] ?? 0,
      inService: !outages.has(sh.id),
      energised: on && served[sh.bus] === true,
      mvar: on && v != null ? shuntMvar(sh) * v * v : 0,
    };
  }

  // exchange actually served at each bus (scaled with the load when an island is short of generation)
  const pxServed = pdServed.map((v, i) => ((pd[i] as number) !== 0 ? (v * (px[i] as number)) / (pd[i] as number) : 0));

  // per-asset bus summaries
  const buses: Record<string, BusResult> = {};
  for (const [id, idx] of topo.levels) {
    const levels: LevelResult[] = idx.map((i) => ({ kv: kvOf[i] ?? null, key: busKeys[i] as string, energised: served[i] as boolean, vm: vm[i] ?? null, vaDeg: va[i] ?? null }));
    const top = idx[0] as number;
    buses[id] = {
      id,
      levels,
      energised: idx.some((i) => served[i]),
      inModel: idx.some((i) => inModel[i]),
      vm: vm[top] ?? null,
      vaDeg: va[top] ?? null,
      loadMw: idx.reduce((a, i) => a + (pdServed[i] as number) - (pxServed[i] as number), 0),
      loadMvar: idx.reduce((a, i) => a + (qdServed[i] as number), 0),
      exchangeMw: idx.reduce((a, i) => a + (pxServed[i] as number), 0),
      genMw: idx.reduce((a, i) => a + (pg[i] as number), 0),
      genMvar: idx.reduce((a, i) => a + (qg[i] as number), 0),
    };
  }

  const lineList = Object.values(lines).filter((l) => l.loadingPct !== null);
  const maxL = lineList.reduce<LineResult | null>((a, l) => (!a || (l.loadingPct ?? 0) > (a.loadingPct ?? 0) ? l : a), null);
  let minV: SimResult["minVoltage"] = null;
  let maxV: SimResult["maxVoltage"] = null;
  for (let i = 0; i < n; i++) {
    const v = vm[i];
    if (!served[i] || v == null) continue;
    if (!minV || v < minV.vm) minV = { id: subOf[i] as string, vm: v, kv: kvOf[i] ?? null };
    if (!maxV || v > maxV.vm) maxV = { id: subOf[i] as string, vm: v, kv: kvOf[i] ?? null };
  }
  const totalExchange = pxServed.reduce((a, b) => a + b, 0);
  const totalLoad = pdServed.reduce((a, b) => a + b, 0) - totalExchange;
  const totalGen = pg.reduce((a, b) => a + b, 0);

  return {
    inputs,
    methodUsed,
    converged,
    iterations,
    islands: energisedIslands,
    totals: {
      loadMw: totalLoad,
      genMw: totalGen,
      lossesMw: totalGen - totalLoad - totalExchange,
      exchangeMw: totalExchange,
      unservedMw,
      outsideModelMw,
      capacityMw: assets.plants.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0),
    },
    maxLoading: maxL ? { id: maxL.id, pct: maxL.loadingPct as number } : null,
    overloaded: lineList.filter((l) => (l.loadingPct as number) > 100).length,
    overloadedTransformers: Object.values(transformers).filter((t) => (t.loadingPct ?? 0) > 100).length,
    minVoltage: minV,
    maxVoltage: maxV,
    lines,
    buses,
    plants: plantResults,
    ties,
    transformers,
    shunts,
    control: { taps, capSteps },
    controlRounds,
    warnings,
    ms: performance.now() - t0,
  };
}
