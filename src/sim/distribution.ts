/**
 * Synthetic 33 kV and 11 kV distribution below each grid substation.
 *
 * TANESCO does not publish feeder routes, feeder counts per substation or transformer registers, so the
 * network here is GENERATED: feeder counts from each substation's published peak load and typical feeder
 * design loads, lengths and conductors from typical rural and urban practice, customers spread from the
 * published national total. Geometry fans out from the substation marker and is never a real route.
 * Generation is deterministic (seeded by substation id), so ids are stable between runs.
 */
import type { Substation } from "@/schemas/assets";
import { DIST_STATS, regionByCode } from "./distributionStats";

export type DistKv = 33 | 11;

/** Typical overhead conductors (Estimated). Ratings at about 300 A (trunk) and 200 A (spur). */
export const CONDUCTORS = {
  trunk: { name: "ACSR 100 mm² ('Dog')", r: 0.27, x: 0.37, amps: 300 },
  spur: { name: "ACSR 50 mm² ('Rabbit')", r: 0.54, x: 0.39, amps: 200 },
} as const;

/** MVA a conductor carries at a voltage. */
export const ratingMva = (kv: number, amps: number) => (Math.sqrt(3) * kv * amps) / 1000;

/** Design (peak) load per feeder used to decide how many feeders a substation has. */
export const DESIGN_MVA: Record<DistKv, number> = { 33: 8, 11: 3.5 };
export const MAX_FEEDERS: Record<DistKv, number> = { 33: 12, 11: 16 };
/**
 * Most local MV load per voltage: MAX_FEEDERS × DESIGN_MVA × this. A larger published peak (Chalinze 400 kV,
 * Ubungo 220 kV) looks like through-flow to other substations, and the excess is not put on local feeders.
 */
export const LOCAL_CAP_FACTOR = 1.25;
/** Share of a substation's load served at 11 kV directly (urban substations only). */
export const URBAN_11KV_SHARE: Record<string, number> = { DSM: 0.5 };
export const CITY_11KV_SHARE = 0.3;
/** Large city substations outside Dar es Salaam that also feed 11 kV directly. */
export const CITY_SUBS = new Set([
  "SS-ARU-NJIRO",
  "SS-MWA-MWANZA",
  "SS-DOD-DODOMA",
  "SS-MBE-MBEYA",
  "SS-KIL-KIYUNGI",
  "SS-TAN-MAJANI-MAPANA",
  "SS-MOR-MSAMVU",
]);
/** Typical distribution transformer sizes, kVA, and their peak utilisation. */
export const DT_KVA = { rural: 100, urban33: 200, urban11: 315 } as const;
export const DT_UTILISATION = 0.7;
/** The 33 kV and 11 kV busbars sit behind grid transformers with on-load tap changers. */
export const MV_SETPOINT = 1.03;
export const OLTC_RANGE = 0.1;
/** Grid transformer reactance to the MV bus, on the substation's installed MVA. */
export const GRID_TX_X = 0.1;
export const C_MAX = 1.1;
/** Assumed times for the fault scenario (Estimated). */
export const SWITCHING_MIN = 60;
export const REPAIR_MIN = 240;
export const V_MIN = 0.9;
export const V_MAX = 1.1;

export const DIST_ASSUMPTIONS: string[] = [
  "Feeders, sections, transformers and customers are generated. They are not real routes or real assets. Geometry fans out from the substation marker only to show scale.",
  `Each grid substation gets one 33 kV feeder per ${DESIGN_MVA[33]} MVA of published peak load (at most ${MAX_FEEDERS[33]}). Dar es Salaam substations serve ${URBAN_11KV_SHARE.DSM! * 100}% of load at 11 kV and large city substations ${CITY_11KV_SHARE * 100}%, one 11 kV feeder per ${DESIGN_MVA[11]} MVA (at most ${MAX_FEEDERS[11]}).`,
  `Trunks are ${CONDUCTORS.trunk.name} (${CONDUCTORS.trunk.r} + j${CONDUCTORS.trunk.x} Ω/km, ${CONDUCTORS.trunk.amps} A); spurs are ${CONDUCTORS.spur.name} (${CONDUCTORS.spur.r} + j${CONDUCTORS.spur.x} Ω/km, ${CONDUCTORS.spur.amps} A).`,
  "Rural 33 kV trunks are 30–90 km with two spurs and a mid-line recloser; urban feeders are 3–20 km. Lengths are drawn at random within these ranges, seeded by the substation id.",
  `Customers (${DIST_STATS.customers.value.toLocaleString("en")} nationally, EWURA FY2023/24) are shared between substations by published peak load and between load points by load.`,
  `Feeder loads are the substation's load from the transmission load flow, split by each feeder's share of the design load. The MV busbar is held at ${MV_SETPOINT} pu by the grid transformer tap changer while the upstream voltage is within ±${OLTC_RANGE * 100}%.`,
  `Fault current at a section adds the grid fault level at the substation's lowest modelled voltage, a grid transformer of ${GRID_TX_X * 100}% reactance on the installed MVA, and the feeder impedance to the middle of the section (c = ${C_MAX}).`,
  `A fault downstream of the recloser trips the recloser; any other fault trips the feeder breaker. Healthy sections upstream are switched back in after ${SWITCHING_MIN} min; the faulted section and everything beyond it wait for repair (${REPAIR_MIN} min).`,
];

export interface DistNode {
  /** Node 0 is the substation's MV busbar. */
  idx: number;
  id: string;
  coord: [number, number];
  /** Share of the feeder's load at this node (0 at the busbar). */
  share: number;
  transformers: number;
  dtKva: number;
  customers: number;
}

export interface Section {
  id: string;
  idx: number;
  /** Parent node index (upstream). The child node index is idx + 1. */
  from: number;
  to: number;
  lengthKm: number;
  rOhm: number;
  xOhm: number;
  ratingMva: number;
  trunk: boolean;
  /** True when the recloser sits upstream of this section. */
  behindRecloser: boolean;
  coords: [number, number][];
}

export interface Feeder {
  id: string;
  name: string;
  sub: string;
  subName: string;
  region: string;
  kv: DistKv;
  urban: boolean;
  /** Share of the substation's load. */
  subShare: number;
  /** Published peak × share, MVA. */
  peakMva: number;
  ratingMva: number;
  lengthKm: number;
  customers: number;
  transformers: number;
  /** Section index the recloser sits at the head of, or null. */
  recloserAt: number | null;
  nodes: DistNode[];
  sections: Section[];
  /** For each node, the section indices on the path from the busbar (in order). */
  paths: number[][];
}

export interface DistNetwork {
  feeders: Feeder[];
  byId: Map<string, Feeder>;
  bySub: Map<string, Feeder[]>;
  byRegion: Map<string, Feeder[]>;
  sectionOwner: Map<string, string>;
  /** Substations with load that got feeders. */
  subs: string[];
  totalCustomers: number;
  totalKm: number;
  totalTransformers: number;
}

// ------------------------------------------------------------------ seeded random

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KM_PER_DEG = 111.32;
/** Drawn geometry is shorter than the electrical length: routes wander, the sketch does not. */
const DRAW_FACTOR = 0.55;

function step(p: [number, number], km: number, bearing: number): [number, number] {
  const dLat = (km * Math.cos(bearing)) / KM_PER_DEG;
  const dLon = (km * Math.sin(bearing)) / (KM_PER_DEG * Math.cos((p[1] * Math.PI) / 180));
  return [Math.round((p[0] + dLon) * 1e5) / 1e5, Math.round((p[1] + dLat) * 1e5) / 1e5];
}

const core = (subId: string) => subId.replace(/^SS-/, "");

// ------------------------------------------------------------------ generation

interface FeederPlan {
  kv: DistKv;
  urban: boolean;
  count: number;
  /** Local MV load served by these feeders, MVA at published peak. */
  mva: number;
}

function planFor(kv: DistKv, urban: boolean, mva: number): FeederPlan {
  const local = Math.min(mva, MAX_FEEDERS[kv] * DESIGN_MVA[kv] * LOCAL_CAP_FACTOR);
  return { kv, urban, count: Math.min(MAX_FEEDERS[kv], Math.max(1, Math.ceil(local / DESIGN_MVA[kv]))), mva: local };
}

export function plan(sub: Substation): FeederPlan[] {
  const peak = sub.peakLoadMva.value ?? 0;
  const share11 = URBAN_11KV_SHARE[sub.region] ?? (CITY_SUBS.has(sub.id) ? CITY_11KV_SHARE : 0);
  const out: FeederPlan[] = [];
  const urban = share11 > 0;
  if (peak * (1 - share11) > 0) out.push(planFor(33, urban, peak * (1 - share11)));
  if (peak * share11 > 0) out.push(planFor(11, true, peak * share11));
  return out;
}

/** MVA of a substation's published peak put on its own feeders (less than the peak when it looks like through-flow). */
export const localMva = (sub: Substation) => plan(sub).reduce((a, p) => a + p.mva, 0);

export interface GenerateInput {
  substations: Substation[];
}

/** Substations that get distribution: positive published peak, a position, and not a ZECO region. */
export function servesDistribution(s: Substation, positions: Record<string, [number, number]>): boolean {
  return (s.peakLoadMva.value ?? 0) > 0 && !!positions[s.id] && regionByCode.get(s.region)?.utility !== "ZECO";
}

export function generateDistribution(assets: GenerateInput, positions: Record<string, [number, number]>): DistNetwork {
  const subs = assets.substations.filter((s) => servesDistribution(s, positions));
  const totalLocal = subs.reduce((a, s) => a + localMva(s), 0);
  const feeders: Feeder[] = [];

  for (const sub of subs) {
    const origin = positions[sub.id] as [number, number];
    const peak = sub.peakLoadMva.value ?? 0;
    const plans = plan(sub);
    const subCustomers = (DIST_STATS.customers.value * plans.reduce((a, p) => a + p.mva, 0)) / totalLocal;
    const nAll = plans.reduce((a, p) => a + p.count, 0);
    const rand = rng(sub.id);
    const start = rand() * Math.PI * 2;
    let k = 0;
    for (const p of plans) {
      for (let i = 0; i < p.count; i++, k++) {
        const id = `FD-${core(sub.id)}-${p.kv}-${String(i + 1).padStart(2, "0")}`;
        const r = rng(id);
        const bearing = start + (k * 2 * Math.PI) / nAll + (r() - 0.5) * (Math.PI / nAll) * 0.6;
        const urban33 = p.urban && p.kv === 33;
        const trunkKm = p.kv === 11 ? 3 + r() * 7 : urban33 ? 8 + r() * 12 : 30 + r() * 60;
        const trunkN = p.kv === 11 ? 4 : 5;
        const spurs = p.kv === 11 ? [2] : urban33 ? [2] : [2, 4];
        const spurKm = trunkKm * (p.kv === 11 ? 0.35 : 0.3 + r() * 0.2);
        const subShare = p.mva / peak / p.count;
        const subLocal = plans.reduce((a, q) => a + q.mva, 0);
        const feeder = buildFeeder({
          id,
          sub,
          kv: p.kv,
          urban: p.urban,
          origin,
          bearing,
          trunkKm,
          trunkN,
          spurs,
          spurKm,
          rand: r,
          subShare,
          customers: (subCustomers * p.mva) / subLocal / p.count,
          recloser: !p.urban && p.kv === 33,
        });
        feeders.push(feeder);
      }
    }
  }

  const byId = new Map(feeders.map((f) => [f.id, f]));
  const bySub = new Map<string, Feeder[]>();
  const byRegion = new Map<string, Feeder[]>();
  const sectionOwner = new Map<string, string>();
  for (const f of feeders) {
    bySub.set(f.sub, [...(bySub.get(f.sub) ?? []), f]);
    byRegion.set(f.region, [...(byRegion.get(f.region) ?? []), f]);
    for (const s of f.sections) sectionOwner.set(s.id, f.id);
  }
  return {
    feeders,
    byId,
    bySub,
    byRegion,
    sectionOwner,
    subs: subs.map((s) => s.id),
    totalCustomers: feeders.reduce((a, f) => a + f.customers, 0),
    totalKm: feeders.reduce((a, f) => a + f.lengthKm, 0),
    totalTransformers: feeders.reduce((a, f) => a + f.transformers, 0),
  };
}

function buildFeeder(o: {
  id: string;
  sub: Substation;
  kv: DistKv;
  urban: boolean;
  origin: [number, number];
  bearing: number;
  trunkKm: number;
  trunkN: number;
  spurs: number[];
  spurKm: number;
  rand: () => number;
  subShare: number;
  customers: number;
  recloser: boolean;
}): Feeder {
  const { id, kv, rand } = o;
  const trunkRating = ratingMva(kv, CONDUCTORS.trunk.amps);
  const spurRating = ratingMva(kv, CONDUCTORS.spur.amps);
  const nodes: DistNode[] = [{ idx: 0, id: `${id}-BB`, coord: o.origin, share: 0, transformers: 0, dtKva: 0, customers: 0 }];
  const sections: Section[] = [];
  const recloserAt = o.recloser ? Math.floor(o.trunkN / 2) : null;

  const add = (from: number, km: number, bearing: number, trunk: boolean) => {
    const idx = sections.length;
    const a = nodes[from]!.coord;
    const mid = step(a, (km * DRAW_FACTOR) / 2, bearing + (rand() - 0.5) * 0.5);
    const b = step(mid, (km * DRAW_FACTOR) / 2, bearing + (rand() - 0.5) * 0.5);
    const c = trunk ? CONDUCTORS.trunk : CONDUCTORS.spur;
    const len = Math.round(km * 10) / 10;
    nodes.push({ idx: idx + 1, id: `${id}-T${idx + 1}`, coord: b, share: 0, transformers: 0, dtKva: 0, customers: 0 });
    sections.push({
      id: `${id}-S${idx + 1}`,
      idx,
      from,
      to: idx + 1,
      lengthKm: len,
      rOhm: c.r * len,
      xOhm: c.x * len,
      ratingMva: trunk ? trunkRating : spurRating,
      trunk,
      behindRecloser: false,
      coords: [a, mid, b],
    });
    return idx + 1;
  };

  // trunk
  const trunkNodes: number[] = [0];
  let bearing = o.bearing;
  for (let i = 0; i < o.trunkN; i++) {
    bearing += (rand() - 0.5) * 0.35;
    trunkNodes.push(add(trunkNodes[trunkNodes.length - 1]!, o.trunkKm / o.trunkN, bearing, true));
  }
  // spurs, alternately left and right
  o.spurs.forEach((at, j) => {
    const base = trunkNodes[Math.min(at, trunkNodes.length - 1)]!;
    const side = j % 2 === 0 ? 1 : -1;
    const b = o.bearing + side * (0.9 + rand() * 0.4);
    const n1 = add(base, o.spurKm / 2, b, false);
    add(n1, o.spurKm / 2, b + (rand() - 0.5) * 0.4, false);
  });

  // paths and recloser zone
  const parentSection = new Array<number>(nodes.length).fill(-1);
  for (const s of sections) parentSection[s.to] = s.idx;
  const paths: number[][] = nodes.map((n) => {
    const p: number[] = [];
    let cur = n.idx;
    while (cur !== 0) {
      const s = parentSection[cur]!;
      p.unshift(s);
      cur = sections[s]!.from;
    }
    return p;
  });
  if (recloserAt !== null) for (const s of sections) s.behindRecloser = paths[s.to]!.includes(recloserAt);

  // loads
  const weights = nodes.map((n) => (n.idx === 0 ? 0 : 0.5 + rand()));
  const wSum = weights.reduce((a, b) => a + b, 0);
  const peakMva = (o.sub.peakLoadMva.value ?? 0) * o.subShare;
  const dtSize = o.urban ? (kv === 11 ? DT_KVA.urban11 : DT_KVA.urban33) : DT_KVA.rural;
  let customers = 0;
  let transformers = 0;
  for (const n of nodes) {
    n.share = weights[n.idx]! / wSum;
    if (n.idx === 0) continue;
    n.transformers = Math.max(1, Math.ceil((peakMva * n.share * 1000) / (dtSize * DT_UTILISATION)));
    n.dtKva = dtSize;
    n.customers = Math.round(o.customers * n.share);
    customers += n.customers;
    transformers += n.transformers;
  }

  const region = regionByCode.get(o.sub.region)?.code ?? o.sub.region;
  return {
    id,
    name: `${o.sub.name} ${kv} kV feeder ${id.slice(-2)}`,
    sub: o.sub.id,
    subName: o.sub.name,
    region,
    kv,
    urban: o.urban,
    subShare: o.subShare,
    peakMva,
    ratingMva: trunkRating,
    lengthKm: Math.round(sections.reduce((a, s) => a + s.lengthKm, 0) * 10) / 10,
    customers,
    transformers,
    recloserAt,
    nodes,
    sections,
    paths,
  };
}

// ------------------------------------------------------------------ load flow on a feeder

/** What the transmission model says about the grid substation feeding a set of feeders. */
export interface SubSupply {
  energised: boolean;
  /** No listed transmission line reaches the substation: supply assumed at nominal voltage. */
  outsideModel: boolean;
  /** Voltage at the substation's lowest modelled level, pu (null = not solved). */
  vm: number | null;
  loadMw: number;
  loadMvar: number;
  /** Grid fault level at that level, MVA (null = not known). */
  skMva: number | null;
  installedMva: number | null;
}

export interface DistScenario {
  tripped: string[];
  /** A faulted section id, or null. */
  fault: string | null;
}

export type FeederState = "on" | "tripped" | "faulted" | "no-supply";

export interface SectionResult {
  energised: boolean;
  mva: number;
  loadingPct: number;
  vEnd: number | null;
}

export interface FeederResult {
  id: string;
  state: FeederState;
  pMw: number;
  qMvar: number;
  headMva: number;
  headLoadingPct: number;
  maxLoadingPct: number;
  vSend: number | null;
  minVm: number | null;
  lossesKw: number;
  customersOff: number;
  mwOff: number;
  sections: SectionResult[];
  nodeV: (number | null)[];
  nodeOn: boolean[];
}

/** MV busbar voltage: the tap changer holds the setpoint while the upstream voltage is within its range. */
export function mvBusVoltage(vUp: number): number {
  const lo = MV_SETPOINT * (1 - OLTC_RANGE);
  const hi = MV_SETPOINT * (1 + OLTC_RANGE);
  if (vUp < lo) return (MV_SETPOINT * vUp) / lo;
  if (vUp > hi) return (MV_SETPOINT * vUp) / hi;
  return MV_SETPOINT;
}

/** Nodes left without supply by the fault on section `s` once healthy sections are switched back. */
export function isolatedBy(f: Feeder, s: number): Set<number> {
  const out = new Set<number>();
  for (const n of f.nodes) if (f.paths[n.idx]!.includes(s)) out.add(n.idx);
  return out;
}

/** Nodes interrupted at the moment of the fault, before switching. */
export function trippedBy(f: Feeder, s: number): { device: "recloser" | "breaker"; nodes: Set<number> } {
  const sec = f.sections[s]!;
  if (f.recloserAt !== null && sec.behindRecloser) {
    const out = new Set<number>();
    for (const n of f.nodes) if (f.paths[n.idx]!.includes(f.recloserAt)) out.add(n.idx);
    return { device: "recloser", nodes: out };
  }
  return { device: "breaker", nodes: new Set(f.nodes.filter((n) => n.idx > 0).map((n) => n.idx)) };
}

/**
 * Radial voltage drop by backward sweep of loads and forward sweep of voltages (two passes so the load
 * currents use the solved voltages). P and Q in MW/MVAr, impedances in ohms, voltages in pu.
 */
export function solveFeeder(f: Feeder, supply: SubSupply | undefined, scenario: DistScenario): FeederResult {
  const n = f.nodes.length;
  const sectionIdx = scenario.fault ? f.sections.findIndex((s) => s.id === scenario.fault) : -1;
  let state: FeederState = "on";
  const on = new Array<boolean>(n).fill(true);
  if (!supply || !supply.energised) {
    state = "no-supply";
    on.fill(false);
  } else if (scenario.tripped.includes(f.id)) {
    state = "tripped";
    on.fill(false);
  } else if (sectionIdx >= 0) {
    state = "faulted";
    for (const i of isolatedBy(f, sectionIdx)) on[i] = false;
  }

  const pFeeder = (supply?.loadMw ?? 0) * f.subShare;
  const qFeeder = (supply?.loadMvar ?? 0) * f.subShare;
  const pN = f.nodes.map((nd) => pFeeder * nd.share);
  const qN = f.nodes.map((nd) => qFeeder * nd.share);
  const kv2 = f.kv * f.kv;
  const vSend = supply?.vm != null && on[0] ? mvBusVoltage(supply.vm) : null;
  const v = new Array<number>(n).fill(vSend ?? 0);
  const pS = new Array<number>(f.sections.length).fill(0);
  const qS = new Array<number>(f.sections.length).fill(0);
  const lossP = new Array<number>(f.sections.length).fill(0);
  const lossQ = new Array<number>(f.sections.length).fill(0);
  let losses = 0;

  if (vSend !== null) {
    for (let pass = 0; pass < 3; pass++) {
      pS.fill(0);
      qS.fill(0);
      losses = 0;
      // backward: children have higher indices than parents
      for (let i = f.sections.length - 1; i >= 0; i--) {
        const s = f.sections[i]!;
        if (!on[s.to]) continue;
        const vi = v[s.to] || 1;
        const vl = Math.max(vi * vi, 0.36);
        pS[i]! += pN[s.to]!; // constant-power loads
        qS[i]! += qN[s.to]!;
        lossP[i] = (s.rOhm * (pS[i]! ** 2 + qS[i]! ** 2)) / (kv2 * vl);
        lossQ[i] = (s.xOhm * (pS[i]! ** 2 + qS[i]! ** 2)) / (kv2 * vl);
        losses += lossP[i]!;
        const parentSec = f.paths[s.from]!.at(-1);
        if (parentSec !== undefined) {
          pS[parentSec]! += pS[i]! + lossP[i]!;
          qS[parentSec]! += qS[i]! + lossQ[i]!;
        }
      }
      // forward
      for (const s of f.sections) {
        if (!on[s.to]) continue;
        const vp = v[s.from]!;
        v[s.to] = vp - (s.rOhm * pS[s.idx]! + s.xOhm * qS[s.idx]!) / (kv2 * vp);
      }
    }
  }

  const sections: SectionResult[] = f.sections.map((s) => {
    const energised = on[s.to]! && vSend !== null;
    const mva = energised ? Math.hypot(pS[s.idx]!, qS[s.idx]!) : 0;
    return { energised, mva, loadingPct: energised ? (mva / ((v[s.from] ?? 1) * s.ratingMva)) * 100 : 0, vEnd: energised ? v[s.to]! : null };
  });
  const headSecs = f.sections.filter((s) => s.from === 0);
  const pHead = headSecs.reduce((a, s) => a + pS[s.idx]! + lossP[s.idx]!, 0);
  const qHead = headSecs.reduce((a, s) => a + qS[s.idx]! + lossQ[s.idx]!, 0);
  const headMva = Math.hypot(pHead, qHead);
  const onV = f.nodes.filter((nd) => nd.idx > 0 && on[nd.idx] && vSend !== null).map((nd) => v[nd.idx]!);
  let customersOff = 0;
  let mwOff = 0;
  for (const nd of f.nodes)
    if (nd.idx > 0 && !(on[nd.idx] && vSend !== null)) {
      customersOff += nd.customers;
      mwOff += pN[nd.idx]!;
    }
  return {
    id: f.id,
    state,
    pMw: pHead,
    qMvar: qHead,
    headMva,
    headLoadingPct: vSend ? (headMva / (vSend * f.ratingMva)) * 100 : 0,
    maxLoadingPct: Math.max(0, ...sections.map((s) => s.loadingPct)),
    vSend,
    minVm: onV.length ? Math.min(...onV) : null,
    lossesKw: losses * 1000,
    customersOff,
    mwOff,
    sections,
    nodeV: f.nodes.map((nd) => (on[nd.idx] && vSend !== null ? v[nd.idx]! : null)),
    nodeOn: f.nodes.map((nd) => on[nd.idx]! && vSend !== null),
  };
}

// ------------------------------------------------------------------ fault study on a section

export interface FeederFault {
  feeder: string;
  section: string;
  ikKa: number | null;
  device: "recloser" | "breaker";
  customersAtTrip: number;
  mwAtTrip: number;
  customersAfterSwitching: number;
  mwAfterSwitching: number;
  /** Customer minutes lost: everyone tripped waits for switching, the isolated part waits for repair. */
  customerMinutes: number;
}

/** Fault level at the middle of a section, kA. Null without a grid fault level. */
export function sectionFaultKa(f: Feeder, s: number, supply: SubSupply | undefined): number | null {
  if (!supply?.skMva) return null;
  const zs = (C_MAX * 100) / supply.skMva; // pu on 100 MVA, treated as reactive
  const zt = (GRID_TX_X * 100) / Math.max(supply.installedMva ?? 20, 5);
  const path = f.paths[f.sections[s]!.to]!;
  let r = 0;
  let x = 0;
  for (const p of path) {
    const sec = f.sections[p]!;
    const w = p === s ? 0.5 : 1;
    r += sec.rOhm * w;
    x += sec.xOhm * w;
  }
  const zb = (f.kv * f.kv) / 100;
  const zr = r / zb;
  const zx = zs + zt + x / zb;
  return (C_MAX * 100) / (Math.sqrt(3) * f.kv * Math.hypot(zr, zx));
}

export function feederFault(f: Feeder, sectionId: string, supply: SubSupply | undefined): FeederFault | null {
  const s = f.sections.findIndex((x) => x.id === sectionId);
  if (s < 0) return null;
  const pFeeder = (supply?.loadMw ?? 0) * f.subShare;
  const trip = trippedBy(f, s);
  const iso = isolatedBy(f, s);
  const sum = (set: Set<number>) => {
    let c = 0;
    let p = 0;
    for (const i of set) {
      c += f.nodes[i]!.customers;
      p += pFeeder * f.nodes[i]!.share;
    }
    return { c, p };
  };
  const a = sum(trip.nodes);
  const b = sum(iso);
  return {
    feeder: f.id,
    section: sectionId,
    ikKa: sectionFaultKa(f, s, supply),
    device: trip.device,
    customersAtTrip: a.c,
    mwAtTrip: a.p,
    customersAfterSwitching: b.c,
    mwAfterSwitching: b.p,
    customerMinutes: a.c * SWITCHING_MIN + b.c * REPAIR_MIN,
  };
}

// ------------------------------------------------------------------ synthetic reliability

export interface Reliability {
  /** Faults per km per year, calibrated so the customer-weighted SAIFI equals the published national value. */
  faultRatePerKm: number;
  /** Per feeder: customer-weighted interruptions per customer per year, and minutes. */
  feeder: Map<string, { saifi: number; saidi: number }>;
  region: Map<string, { saifi: number; saidi: number; customers: number }>;
}

/** Exposure, km of line whose faults interrupt the customers at each node. */
function exposure(f: Feeder): number[] {
  const total = f.sections.reduce((a, s) => a + s.lengthKm, 0);
  const behind = f.sections.filter((s) => s.behindRecloser).reduce((a, s) => a + s.lengthKm, 0);
  return f.nodes.map((n) => {
    if (n.idx === 0) return 0;
    if (f.recloserAt === null) return total;
    return f.paths[n.idx]!.includes(f.recloserAt) ? total : total - behind;
  });
}

export function syntheticReliability(net: DistNetwork): Reliability {
  let cExp = 0;
  let c = 0;
  const exps = new Map<string, number[]>();
  for (const f of net.feeders) {
    const e = exposure(f);
    exps.set(f.id, e);
    for (const n of f.nodes) {
      cExp += n.customers * e[n.idx]!;
      c += n.customers;
    }
  }
  const lambda = cExp > 0 ? (DIST_STATS.saifi.value * c) / cExp : 0;
  const minsPer = DIST_STATS.saidi.value / DIST_STATS.saifi.value;
  const feeder = new Map<string, { saifi: number; saidi: number }>();
  const regionAcc = new Map<string, { ci: number; customers: number }>();
  for (const f of net.feeders) {
    const e = exps.get(f.id)!;
    let ci = 0;
    for (const n of f.nodes) ci += n.customers * e[n.idx]! * lambda;
    const saifi = f.customers ? ci / f.customers : 0;
    feeder.set(f.id, { saifi, saidi: saifi * minsPer });
    const r = regionAcc.get(f.region) ?? { ci: 0, customers: 0 };
    r.ci += ci;
    r.customers += f.customers;
    regionAcc.set(f.region, r);
  }
  const region = new Map<string, { saifi: number; saidi: number; customers: number }>();
  for (const [k, r] of regionAcc) {
    const saifi = r.customers ? r.ci / r.customers : 0;
    region.set(k, { saifi, saidi: saifi * minsPer, customers: r.customers });
  }
  return { faultRatePerKm: lambda, feeder, region };
}

// ------------------------------------------------------------------ whole network

export interface DistResult {
  feeders: Map<string, FeederResult>;
  overloaded: number;
  lowVoltage: number;
  customersOff: number;
  mwOff: number;
}

export function solveDistribution(net: DistNetwork, supplies: Map<string, SubSupply>, scenario: DistScenario): DistResult {
  const feeders = new Map<string, FeederResult>();
  let overloaded = 0;
  let lowVoltage = 0;
  let customersOff = 0;
  let mwOff = 0;
  for (const f of net.feeders) {
    const r = solveFeeder(f, supplies.get(f.sub), scenario);
    feeders.set(f.id, r);
    if (r.maxLoadingPct > 100) overloaded++;
    if (r.minVm !== null && r.minVm < V_MIN) lowVoltage++;
    customersOff += r.customersOff;
    mwOff += r.mwOff;
  }
  return { feeders, overloaded, lowVoltage, customersOff, mwOff };
}

// ------------------------------------------------------------------ link to the transmission model

interface SimLike {
  inputs: { demandPct: number; powerFactor: number };
  buses: Record<
    string,
    { energised: boolean; inModel: boolean; loadMw: number; loadMvar: number; levels: { key: string; vm: number | null; energised: boolean }[] }
  >;
}
interface ScLike {
  buses: Record<string, { skMva: number }>;
  levelBuses: Record<string, { skMva: number }>;
}

/**
 * Supply at each grid substation from the transmission results: energised state, voltage and load at its
 * lowest modelled level, and the grid fault level there. Substations outside the transmission model (no
 * listed line reaches them) and the case with no load flow yet use published peak × demand at nominal voltage.
 */
export function suppliesFrom(substations: Substation[], sim: SimLike | null, sc: ScLike | null): Map<string, SubSupply> {
  const out = new Map<string, SubSupply>();
  const demand = (sim?.inputs.demandPct ?? 65) / 100;
  const pf = sim?.inputs.powerFactor ?? 0.95;
  for (const s of substations) {
    const b = sim?.buses[s.id];
    const low = b?.levels.at(-1);
    const sk = low ? sc?.levelBuses[low.key]?.skMva : undefined;
    const peak = s.peakLoadMva.value ?? 0;
    const modelled = !!b && b.inModel;
    out.set(s.id, {
      energised: modelled ? b.energised && (low?.energised ?? true) : true,
      outsideModel: !modelled,
      vm: modelled ? (low?.vm ?? null) : 1,
      loadMw: modelled ? b.loadMw : peak * demand * pf,
      loadMvar: modelled ? b.loadMvar : peak * demand * Math.sqrt(1 - pf * pf),
      skMva: sk && Number.isFinite(sk) ? sk : sc?.buses[s.id]?.skMva || null,
      installedMva: s.installedMva.value,
    });
  }
  return out;
}
