/**
 * Turns the asset data into a bus/branch model, dispatches generation, splits
 * islands, and runs the power flow. Pure TypeScript (runs in the Web Worker).
 *
 * Every modelling choice that is not published data is listed in ASSUMPTIONS
 * and shown in the UI. All outputs are "simulated".
 */
import type { GridNode, Line, Plant, Substation } from "@/schemas/assets";
import { solveAc, solveDc, type PFBranch, type PFBus, type PFCase, type PFResult } from "./powerflow";

export const BASE_MVA = 100;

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
}

export const DEFAULT_INPUTS: SimInputs = { method: "ac", demandPct: 65, powerFactor: 0.98, genVoltage: 1.02, outages: [], plantOutages: [] };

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

/** Same-site stations EWURA lists separately but that are tied through transformers. */
export const ASSUMED_TIES: { id: string; a: string; b: string; note: string }[] = [
  { id: "TIE-UBUNGO", a: "SS-DSM-UBUNGO-220", b: "SS-DSM-UBUNGO-132", note: "Ubungo 220 kV and 132 kV yards on one site, tied by transformers." },
  { id: "TIE-KINYEREZI", a: "SS-DSM-KINYEREZI-1", b: "SS-DSM-KINYEREZI-2", note: "Kinyerezi I and II on one site; Kinyerezi II has no line of its own in Annex 21." },
];
const TIE_X = 0.01; // pu, stiff tie
/** Long EHV lines carry shunt reactors in practice; assume this share of their charging is compensated. */
const REACTOR_COMPENSATION: Record<number, number> = { 400: 0.9, 220: 0.7 };
const REACTOR_MIN_KM = 100;
/** Plants below this hold a fixed output with no voltage control (PQ), so small units on weak lines do not swing reactive power. */
const PV_MIN_MW = 50;

export const ASSUMPTIONS: string[] = [
  "Each substation is one bus. Transformers between voltage levels are ideal (no impedance, no tap changes).",
  "Line R, X and B are typical per-km values for the voltage level (Estimated), multiplied by the published route length.",
  "No capacitor banks, SVCs or transformer tap changers are modelled, so voltages at the far ends of long radial lines read lower than in reality.",
  "Line rating = the published Annex 21 capacity (MW), compared against apparent power (MVA).",
  "Load at each substation = published peak load × the demand level, at the chosen power factor (default 0.98, assuming reactive compensation on the distribution side).",
  "Generation is dispatched in proportion to installed capacity within each island; the largest plant in an island is the slack and absorbs losses.",
  `Plants of ${PV_MIN_MW} MW or more hold their voltage setpoint with unlimited reactive power; smaller plants run at unity power factor.`,
  `Lines of 220 kV and above longer than ${REACTOR_MIN_KM} km get shunt reactors compensating 90% (400 kV) or 70% (220 kV) of their charging, split between both ends.`,
  "Zanzibar, the Kenya interconnector (Isinya) and the SGR traction loads are set to zero load.",
  ...ASSUMED_TIES.map((t) => t.note),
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

export interface BusResult {
  id: string;
  energised: boolean;
  inModel: boolean; // false = not connected to any generation even with all lines in
  vm: number | null;
  vaDeg: number | null;
  loadMw: number;
  loadMvar: number;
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
    unservedMw: number;
    outsideModelMw: number;
    capacityMw: number;
  };
  maxLoading: { id: string; pct: number } | null;
  overloaded: number;
  minVoltage: { id: string; vm: number } | null;
  maxVoltage: { id: string; vm: number } | null;
  lines: Record<string, LineResult>;
  buses: Record<string, BusResult>;
  plants: Record<string, PlantResult>;
  ties: Record<string, TieResult>;
  warnings: string[];
  ms: number;
}

// ------------------------------------------------------------------ model build

export type Edge = { id: string; a: number; b: number; br: Omit<PFBranch, "from" | "to">; line?: Line; lengthEstimated: boolean };

function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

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
      for (const v of adj[u] ?? []) if (comp[v] === -1) {
        comp[v] = c;
        stack.push(v);
      }
    }
    c++;
  }
  return comp;
}

/** Lines and assumed ties as per-unit branches (series R, X and total charging B on BASE_MVA). */
export function buildEdges(assets: SimAssets, ix: Map<string, number>, positions: Record<string, [number, number]> = {}): Edge[] {
  const all: Edge[] = [];
  for (const l of assets.lines) {
    const a = ix.get(l.from);
    const b = ix.get(l.to);
    if (a === undefined || b === undefined) continue;
    let km = l.lengthKm.value;
    let lengthEstimated = false;
    if (!km) {
      const pa = positions[l.from];
      const pb = positions[l.to];
      km = pa && pb ? Math.max(1, haversineKm(pa, pb) * 1.2) : 20;
      lengthEstimated = true;
    }
    const zb = (l.kv * l.kv) / BASE_MVA;
    all.push({
      id: l.id,
      a,
      b,
      line: l,
      lengthEstimated,
      br: {
        r: (l.params.rOhmPerKm * km) / zb,
        x: (l.params.xOhmPerKm * km) / zb,
        b: l.params.bUsPerKm * 1e-6 * km * zb,
      },
    });
  }
  for (const t of ASSUMED_TIES) {
    const a = ix.get(t.a);
    const b = ix.get(t.b);
    if (a !== undefined && b !== undefined) all.push({ id: t.id, a, b, br: { r: 0, x: TIE_X, b: 0 }, lengthEstimated: false });
  }
  return all;
}

export function runSimulation(assets: SimAssets, inputs: SimInputs, positions: Record<string, [number, number]> = {}): SimResult {
  const t0 = performance.now();
  const warnings: string[] = [];
  const outages = new Set(inputs.outages);

  // buses: every substation and node
  const busIds = [...assets.substations.map((s) => s.id), ...assets.nodes.map((n) => n.id)];
  const ix = new Map(busIds.map((id, i) => [id, i]));
  const n = busIds.length;

  // loads
  const pf = Math.min(1, Math.max(0.5, inputs.powerFactor));
  const tanPhi = Math.tan(Math.acos(pf));
  const pd = new Array<number>(n).fill(0);
  const qd = new Array<number>(n).fill(0);
  for (const s of assets.substations) {
    const i = ix.get(s.id) as number;
    const p = (s.peakLoadMva.value ?? 0) * (inputs.demandPct / 100) * pf;
    pd[i] = p;
    qd[i] = p * tanPhi;
  }

  // generators, grouped per bus
  const gensAt = new Map<number, Plant[]>();
  const plantOut = new Set(inputs.plantOutages ?? []);
  for (const p of assets.plants) {
    if (plantOut.has(p.id)) continue;
    if (!p.connectsTo || !ix.has(p.connectsTo) || !p.capacityMw.value) continue;
    const i = ix.get(p.connectsTo) as number;
    gensAt.set(i, [...(gensAt.get(i) ?? []), p]);
  }

  // edges
  const all = buildEdges(assets, ix, positions);
  const live = all.filter((e) => !outages.has(e.id));

  // shunt reactors at both ends of long EHV lines (switched out with the line)
  const bsh = new Array<number>(n).fill(0);
  for (const e of live) {
    if (!e.line || e.line.kv < 220 || (e.line.lengthKm.value ?? 0) < REACTOR_MIN_KM) continue;
    const mvar = (e.br.b * BASE_MVA * (REACTOR_COMPENSATION[e.line.kv] ?? 0)) / 2;
    bsh[e.a] = (bsh[e.a] as number) - mvar;
    bsh[e.b] = (bsh[e.b] as number) - mvar;
  }

  // which buses can be supplied at all (all lines in service)?
  const fullComp = components(n, all);
  const compHasGen = new Set<number>();
  for (const i of gensAt.keys()) compHasGen.add(fullComp[i] as number);
  const inModel = busIds.map((_, i) => compHasGen.has(fullComp[i] as number));

  // islands after outages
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

  for (const isl of islandIds) {
    const members = busIds.map((_, i) => i).filter((i) => comp[i] === isl);
    const load = members.reduce((a, i) => a + (pd[i] as number), 0);
    const gens = members.flatMap((i) => (gensAt.get(i) ?? []).map((p) => ({ p, bus: i })));
    if (gens.length === 0) {
      for (const i of members) {
        if (inModel[i]) unservedMw += pd[i] as number;
        else outsideModelMw += pd[i] as number;
      }
      continue;
    }
    if (members.length === 1 && load === 0) {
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
    const buses: PFBus[] = members.map((i) => {
      const gHere = gensAt.get(i) ?? [];
      const capHere = gHere.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0);
      const sched = capHere * share;
      return {
        type: i === slackGen.bus ? "slack" : capHere >= PV_MIN_MW ? "pv" : "pq",
        pd: (pd[i] as number) * scale,
        qd: (qd[i] as number) * scale,
        pg: sched,
        vset: inputs.genVoltage,
        bs: bsh[i] as number,
      };
    });
    const edges = live.filter((e) => comp[e.a] === isl);
    const pfc: PFCase = {
      baseMva: BASE_MVA,
      buses,
      branches: edges.map((e) => ({ ...e.br, from: local.get(e.a) as number, to: local.get(e.b) as number })),
    };
    let res: PFResult = solveDc(pfc);
    if (inputs.method === "ac") {
      const ac = solveAc(pfc, { initialAnglesDeg: res.va, maxIter: 30 });
      if (ac.converged) res = ac;
      else {
        converged = false;
        methodUsed = "dc";
        warnings.push("The AC load flow did not converge for this case. Showing the DC approximation instead.");
      }
    }
    iterations = Math.max(iterations, res.iterations);
    members.forEach((i, k) => {
      pdServed[i] = (buses[k] as PFBus).pd;
      qdServed[i] = (buses[k] as PFBus).qd;
      vm[i] = res.vm[k] as number;
      va[i] = res.va[k] as number;
      pg[i] = res.pg[k] as number;
      qg[i] = res.qg[k] as number;
      served[i] = true;
    });
    edges.forEach((e, k) => flowOf.set(e.id, res.flows[k] as PFResult["flows"][number]));
    // split bus generation back to plants
    for (const i of members) {
      const gHere = gensAt.get(i) ?? [];
      const capHere = gHere.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0);
      for (const p of gHere) {
        plantResults[p.id] = {
          id: p.id,
          dispatchMw: capHere ? ((pg[i] as number) * (p.capacityMw.value ?? 0)) / capHere : 0,
          isSlack: i === slackGen.bus && p.id === slackGen.p.id,
          inService: true,
        };
      }
    }
    const slackPlant = slackGen.p;
    const sp = plantResults[slackPlant.id];
    if (sp && sp.dispatchMw > (slackPlant.capacityMw.value ?? 0) * 1.001) {
      warnings.push(`${slackPlant.name} (slack) is above its installed capacity: ${Math.round(sp.dispatchMw)} MW.`);
    }
  }
  for (const p of assets.plants) plantResults[p.id] ??= { id: p.id, dispatchMw: 0, isSlack: false, inService: !plantOut.has(p.id) };

  const ties: Record<string, TieResult> = {};
  for (const t of ASSUMED_TIES) {
    const f = flowOf.get(t.id);
    ties[t.id] = { id: t.id, a: t.a, b: t.b, pFromMw: f?.pf ?? 0, pToMw: f?.pt ?? 0 };
  }

  // results
  const lines: Record<string, LineResult> = {};
  for (const e of all) {
    if (!e.line) continue;
    const f = flowOf.get(e.id);
    const s = f ? Math.max(Math.hypot(f.pf, f.qf), Math.hypot(f.pt, f.qt)) : 0;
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
  }
  const buses: Record<string, BusResult> = {};
  busIds.forEach((id, i) => {
    buses[id] = {
      id,
      energised: served[i] as boolean,
      inModel: inModel[i] as boolean,
      vm: vm[i] ?? null,
      vaDeg: va[i] ?? null,
      loadMw: pdServed[i] as number,
      loadMvar: qdServed[i] as number,
      genMw: pg[i] as number,
      genMvar: qg[i] as number,
    };
  });

  const lineList = Object.values(lines).filter((l) => l.loadingPct !== null);
  const maxL = lineList.reduce<LineResult | null>((a, l) => (!a || (l.loadingPct ?? 0) > (a.loadingPct ?? 0) ? l : a), null);
  const energisedBuses = Object.values(buses).filter((b) => b.energised && b.vm !== null);
  const minV = energisedBuses.reduce<BusResult | null>((a, b) => (!a || (b.vm as number) < (a.vm as number) ? b : a), null);
  const maxV = energisedBuses.reduce<BusResult | null>((a, b) => (!a || (b.vm as number) > (a.vm as number) ? b : a), null);
  const totalLoad = Object.values(buses).reduce((a, b) => a + b.loadMw, 0);
  const totalGen = Object.values(buses).reduce((a, b) => a + b.genMw, 0);

  return {
    inputs,
    methodUsed,
    converged,
    iterations,
    islands: energisedIslands,
    totals: {
      loadMw: totalLoad,
      genMw: totalGen,
      lossesMw: totalGen - totalLoad,
      unservedMw,
      outsideModelMw,
      capacityMw: assets.plants.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0),
    },
    maxLoading: maxL ? { id: maxL.id, pct: maxL.loadingPct as number } : null,
    overloaded: lineList.filter((l) => (l.loadingPct as number) > 100).length,
    minVoltage: minV ? { id: minV.id, vm: minV.vm as number } : null,
    maxVoltage: maxV ? { id: maxV.id, vm: maxV.vm as number } : null,
    lines,
    buses,
    plants: plantResults,
    ties,
    warnings,
    ms: performance.now() - t0,
  };
}
