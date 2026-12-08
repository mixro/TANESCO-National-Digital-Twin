/**
 * Three-phase short-circuit currents in the style of IEC 60909-0: equivalent
 * voltage source c·Un/√3 at the fault, all line capacitances, loads and shunts
 * neglected, generators represented by their subtransient reactance with the
 * power-station-unit correction factor K_S.
 *
 * Unknown machine data (X''d, power factor, unit transformer impedance) uses the
 * typical values in SC_ASSUMPTIONS, so every result is Simulated from Estimated
 * inputs. Validated against pandapower on a test network (tests/shortcircuit.test.ts).
 */
import type { Plant } from "@/schemas/assets";
import type { SimAssets, SimInputs } from "./network";
import { BASE_MVA, buildTopology, type Topology } from "./topology";

export const C_MAX = 1.1;
const COS_PHI_G = 0.85;
const XDSS: Record<string, number> = { Hydro: 0.22, Gas: 0.15, "Natural gas": 0.15, Diesel: 0.15, HFO: 0.15 };
const XDSS_DEFAULT = 0.18;
const XT_UNIT = 0.12;
const RT_UNIT = 0.004;

export const SC_ASSUMPTIONS: string[] = [
  `Equivalent voltage source at the fault with c = ${C_MAX} (maximum currents). Pre-fault load flow, loads, line charging and shunt reactors are neglected, as IEC 60909 prescribes.`,
  `Each plant is one generator plus one unit transformer. Rated power = capacity / ${COS_PHI_G}. Subtransient reactance X''d = ${XDSS.Hydro} pu for hydro and ${XDSS.Gas} pu for gas or diesel (typical values; machine data is not published).`,
  "R''G = 0.05·X''d for units of 100 MVA or more and 0.07·X''d below, as in IEC 60909-0.",
  `Unit transformer uk = ${XT_UNIT * 100}% and uR = ${RT_UNIT * 100}% on the generator rating; power-station-unit correction K_S = c / (1 + |X''d − xT|·sin φ).`,
  "Substation transformers use the same Estimated ratings and impedances as the load flow (two units per level pair, taps at nominal), so each voltage level of a substation has its own fault level.",
  "No infeed from Kenya, Zambia, Uganda or Rwanda interconnectors is modelled.",
  "Peak current i_p uses κ from the R/X ratio at the fault (IEC method B: 1.15·κ, at most 2.0).",
];

export interface ScBranch {
  id: string;
  a: number;
  b: number;
  r: number;
  x: number;
  kv: number | null;
  kind?: "line" | "tie" | "transformer";
}

export interface ScSource {
  id: string;
  bus: number;
  /** Corrected source impedance, pu on BASE_MVA. */
  r: number;
  x: number;
}

export interface ScNetwork {
  busIds: string[];
  /** Asset (substation or node) of each bus; absent = each bus is its own asset. */
  assetOf?: string[];
  /** Voltage levels at each bus, highest first (kV). */
  busKv: number[][];
  branches: ScBranch[];
  sources: ScSource[];
}

export interface ScBusResult {
  id: string;
  hasSource: boolean;
  skMva: number;
  /** Initial symmetrical short-circuit current I"k per voltage level. */
  ikKa: { kv: number; ka: number }[];
  rx: number;
  kappa: number;
  /** Peak current at the highest voltage level. */
  ipKa: number;
  /** Per voltage level (aggregated results only). */
  levels?: { kv: number; key: string; skMva: number; ka: number; ipKa: number }[];
}

export interface ScResult {
  c: number;
  network: ScNetwork;
  zre: number[];
  zim: number[];
  /** Per substation or node; S″k, R/X and i_p are for the highest voltage level, I″k for every level. */
  buses: Record<string, ScBusResult>;
  /** Per bus (`<asset>@<kV>`). */
  levelBuses: Record<string, ScBusResult>;
  maxSk: { id: string; mva: number } | null;
  ms: number;
}

// ------------------------------------------------------------------ complex helpers

function cdiv(ar: number, ai: number, br: number, bi: number): [number, number] {
  const d = br * br + bi * bi;
  return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
}

/**
 * Bus impedance matrix by complex Gauss-Jordan inversion of Ybus, island by island.
 * Rows/columns of islands with no source are left as NaN (no fault current).
 */
export function zbus(net: ScNetwork): { re: Float64Array; im: Float64Array } {
  const n = net.busIds.length;
  const Yr = new Float64Array(n * n);
  const Yi = new Float64Array(n * n);
  const add = (i: number, j: number, gr: number, gi: number) => {
    Yr[i * n + j] = (Yr[i * n + j] as number) + gr;
    Yi[i * n + j] = (Yi[i * n + j] as number) + gi;
  };
  // islands
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i] as number)));
  for (const br of net.branches) {
    const [yr, yi] = cdiv(1, 0, br.r, br.x);
    add(br.a, br.a, yr, yi);
    add(br.b, br.b, yr, yi);
    add(br.a, br.b, -yr, -yi);
    add(br.b, br.a, -yr, -yi);
    parent[find(br.a)] = find(br.b);
  }
  const fed = new Set<number>();
  for (const s of net.sources) {
    const [yr, yi] = cdiv(1, 0, s.r, s.x);
    add(s.bus, s.bus, yr, yi);
    fed.add(find(s.bus));
  }

  const Zr = new Float64Array(n * n).fill(NaN);
  const Zi = new Float64Array(n * n).fill(NaN);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const g = find(i);
    if (fed.has(g)) groups.set(g, [...(groups.get(g) ?? []), i]);
  }
  for (const idx of groups.values()) {
    const m = idx.length;
    // augmented [Y | I]
    const w = 2 * m;
    const Ar = new Float64Array(m * w);
    const Ai = new Float64Array(m * w);
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < m; c++) {
        Ar[r * w + c] = Yr[(idx[r] as number) * n + (idx[c] as number)] as number;
        Ai[r * w + c] = Yi[(idx[r] as number) * n + (idx[c] as number)] as number;
      }
      Ar[r * w + m + r] = 1;
    }
    for (let c = 0; c < m; c++) {
      let p = c;
      let best = 0;
      for (let r = c; r < m; r++) {
        const v = Math.hypot(Ar[r * w + c] as number, Ai[r * w + c] as number);
        if (v > best) {
          best = v;
          p = r;
        }
      }
      if (best < 1e-12) throw new Error("Singular admittance matrix in short-circuit calculation");
      if (p !== c)
        for (let k = 0; k < w; k++) {
          [Ar[c * w + k], Ar[p * w + k]] = [Ar[p * w + k] as number, Ar[c * w + k] as number];
          [Ai[c * w + k], Ai[p * w + k]] = [Ai[p * w + k] as number, Ai[c * w + k] as number];
        }
      const pr = Ar[c * w + c] as number;
      const pi = Ai[c * w + c] as number;
      for (let k = 0; k < w; k++) {
        const [qr, qi] = cdiv(Ar[c * w + k] as number, Ai[c * w + k] as number, pr, pi);
        Ar[c * w + k] = qr;
        Ai[c * w + k] = qi;
      }
      for (let r = 0; r < m; r++) {
        if (r === c) continue;
        const fr = Ar[r * w + c] as number;
        const fi = Ai[r * w + c] as number;
        if (fr === 0 && fi === 0) continue;
        for (let k = 0; k < w; k++) {
          const xr = Ar[c * w + k] as number;
          const xi = Ai[c * w + k] as number;
          Ar[r * w + k] = (Ar[r * w + k] as number) - (fr * xr - fi * xi);
          Ai[r * w + k] = (Ai[r * w + k] as number) - (fr * xi + fi * xr);
        }
      }
    }
    for (let r = 0; r < m; r++)
      for (let c = 0; c < m; c++) {
        Zr[(idx[r] as number) * n + (idx[c] as number)] = Ar[r * w + m + c] as number;
        Zi[(idx[r] as number) * n + (idx[c] as number)] = Ai[r * w + m + c] as number;
      }
  }
  return { re: Zr, im: Zi };
}

export function kappaB(rx: number): number {
  return Math.min(2, 1.15 * (1.02 + 0.98 * Math.exp(-3 * rx)));
}

/** Fault levels at every bus from a ready network (used directly by the validation tests). */
export function faultLevels(net: ScNetwork, c = C_MAX): Omit<ScResult, "ms" | "maxSk" | "levelBuses"> {
  const { re, im } = zbus(net);
  const n = net.busIds.length;
  const buses: Record<string, ScBusResult> = {};
  net.busIds.forEach((id, k) => {
    const zr = re[k * n + k] as number;
    const zi = im[k * n + k] as number;
    const kvs = net.busKv[k] ?? [];
    if (!Number.isFinite(zr)) {
      buses[id] = { id, hasSource: false, skMva: 0, ikKa: kvs.map((kv) => ({ kv, ka: 0 })), rx: 0, kappa: 0, ipKa: 0 };
      return;
    }
    const ikPu = c / Math.hypot(zr, zi);
    const sk = ikPu * BASE_MVA;
    const rx = zi > 0 ? zr / zi : 0;
    const kappa = kappaB(rx);
    const ikKa = kvs.map((kv) => ({ kv, ka: sk / (Math.sqrt(3) * kv) }));
    buses[id] = { id, hasSource: true, skMva: sk, ikKa, rx, kappa, ipKa: kappa * Math.SQRT2 * (ikKa[0]?.ka ?? 0) };
  });
  return { c, network: net, zre: Array.from(re), zim: Array.from(im), buses };
}

/** Plant as a power-station unit (generator + unit transformer) with the K_S correction, pu on BASE_MVA. */
export function plantSource(p: Plant, bus: number): ScSource | null {
  const mw = p.capacityMw.value;
  if (!mw) return null;
  const sr = mw / COS_PHI_G;
  const xd = XDSS[p.fuel] ?? XDSS_DEFAULT;
  const rg = (sr >= 100 ? 0.05 : 0.07) * xd;
  const sinPhi = Math.sqrt(1 - COS_PHI_G * COS_PHI_G);
  const ks = C_MAX / (1 + Math.abs(xd - XT_UNIT) * sinPhi);
  const k = (ks * BASE_MVA) / sr;
  return { id: p.id, bus, r: (rg + RT_UNIT) * k, x: (xd + XT_UNIT) * k };
}

export function buildScNetwork(
  assets: SimAssets,
  inputs: Pick<SimInputs, "outages" | "plantOutages">,
  positions: Record<string, [number, number]> = {},
  topology?: Topology,
): ScNetwork {
  const topo = topology ?? buildTopology(assets, positions);
  const out = new Set(inputs.outages);
  const edges = topo.edges.filter((e) => !out.has(e.id));
  const plantOut = new Set(inputs.plantOutages);
  const sources: ScSource[] = [];
  for (const p of assets.plants) {
    if (plantOut.has(p.id) || !p.connectsTo) continue;
    const bus = topo.topBus(p.connectsTo);
    const s = bus === undefined ? null : plantSource(p, bus);
    if (s) sources.push(s);
  }
  return {
    busIds: topo.busKeys,
    assetOf: topo.subOf,
    busKv: topo.kvOf.map((kv) => (kv ? [kv] : [])),
    branches: edges.map((e) => ({ id: e.id, a: e.a, b: e.b, r: e.br.r, x: e.br.x, kv: e.line?.kv ?? null, kind: e.kind })),
    sources,
  };
}

export function runShortCircuit(
  assets: SimAssets,
  inputs: Pick<SimInputs, "outages" | "plantOutages">,
  positions: Record<string, [number, number]> = {},
  topology?: Topology,
): ScResult {
  const t0 = performance.now();
  const net = buildScNetwork(assets, inputs, positions, topology);
  const base = faultLevels(net);
  const levelBuses = base.buses;
  const buses: Record<string, ScBusResult> = {};
  net.busIds.forEach((key, i) => {
    const id = net.assetOf?.[i] ?? key;
    const lb = levelBuses[key] as ScBusResult;
    const kv = net.busKv[i]?.[0];
    const b = (buses[id] ??= { ...lb, id, ikKa: [], levels: [] });
    if (kv) {
      b.ikKa.push({ kv, ka: lb.ikKa[0]?.ka ?? 0 });
      b.levels?.push({ kv, key, skMva: lb.skMva, ka: lb.ikKa[0]?.ka ?? 0, ipKa: lb.ipKa });
    }
    b.hasSource ||= lb.hasSource;
  });
  let maxSk: ScResult["maxSk"] = null;
  for (const b of Object.values(buses)) if (b.hasSource && (!maxSk || b.skMva > maxSk.mva)) maxSk = { id: b.id, mva: b.skMva };
  return { ...base, buses, levelBuses, maxSk, ms: performance.now() - t0 };
}

// ------------------------------------------------------------------ one fault in detail

export interface FaultStudy {
  busId: string;
  kv: number | null;
  ikPu: number;
  /** Retained voltage during the fault, pu (pre-fault 1.0 pu everywhere). */
  voltages: { id: string; vm: number }[];
  /** Fault current carried by each branch, flowing from `from` towards `to`. */
  branches: { id: string; from: string; to: string; fromKv: number | null; toKv: number | null; ka: number; kv: number | null; kind: string }[];
  /** Current from each plant, in kA at the bus it connects to (highest kV). */
  sources: { id: string; busId: string; ka: number; mva: number }[];
}

/** Fault at an asset (its highest level, or the level given) or at a bus key. */
export function faultAt(sc: Pick<ScResult, "c" | "network" | "zre" | "zim">, busId: string, kv?: number): FaultStudy | null {
  const net = sc.network;
  const n = net.busIds.length;
  const asset = (i: number) => net.assetOf?.[i] ?? (net.busIds[i] as string);
  let k = net.busIds.indexOf(busId);
  if (k < 0) k = net.busIds.findIndex((_, i) => asset(i) === busId && (kv === undefined || net.busKv[i]?.[0] === kv));
  if (k < 0) return null;
  const zkr = sc.zre[k * n + k] as number;
  const zki = sc.zim[k * n + k] as number;
  if (!Number.isFinite(zkr)) return null;
  // fault current I_f = c / Z_kk; voltage change ΔV_i = −Z_ik · I_f
  const [ifr, ifi] = cdiv(sc.c, 0, zkr, zki);
  const dvr = new Array<number>(n).fill(0);
  const dvi = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const zr = sc.zre[i * n + k] as number;
    const zi = sc.zim[i * n + k] as number;
    if (!Number.isFinite(zr)) continue;
    dvr[i] = -(zr * ifr - zi * ifi);
    dvi[i] = -(zr * ifi + zi * ifr);
  }
  const live = (i: number) => Number.isFinite(sc.zre[i * n + k] as number);
  // retained voltage with a 1.0 pu pre-fault voltage, i.e. ΔV scaled back by 1/c; lowest level of each asset
  const vByAsset = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    if (!live(i)) continue;
    const v = v0(Math.hypot(1 + (dvr[i] as number) / sc.c, (dvi[i] as number) / sc.c));
    const id = asset(i);
    vByAsset.set(id, Math.min(v, vByAsset.get(id) ?? Infinity));
  }
  const voltages = [...vByAsset].map(([id, vm]) => ({ id, vm }));
  const kvAt = (i: number) => net.busKv[i]?.[0] ?? null;
  const toKa = (pu: number, kv: number | null) => (kv ? (pu * BASE_MVA) / (Math.sqrt(3) * kv) : 0);
  const branches: FaultStudy["branches"] = [];
  for (const br of net.branches) {
    if (!live(br.a)) continue;
    const [ir, ii] = cdiv((dvr[br.a] as number) - (dvr[br.b] as number), (dvi[br.a] as number) - (dvi[br.b] as number), br.r, br.x);
    // current a -> b driven by the voltage change; the bus nearer the fault drops more
    const fr = ir;
    const fi = ii;
    const mag = Math.hypot(fr, fi);
    if (mag < 1e-9) continue;
    const forward = fr * ifr + fi * ifi >= 0; // aligned with the fault current: flows a -> b
    branches.push({
      id: br.id,
      from: asset(forward ? br.a : br.b),
      to: asset(forward ? br.b : br.a),
      fromKv: kvAt(forward ? br.a : br.b),
      toKv: kvAt(forward ? br.b : br.a),
      ka: toKa(mag, br.kv ?? kvAt(forward ? br.b : br.a)),
      kv: br.kv,
      kind: br.kind ?? "line",
    });
  }
  branches.sort((a, b) => b.ka - a.ka);
  const sources = net.sources
    .filter((s) => live(s.bus))
    .map((s) => {
      // current out of the source into its bus: −ΔV_bus / z_s
      const [ir, ii] = cdiv(-(dvr[s.bus] as number), -(dvi[s.bus] as number), s.r, s.x);
      const mag = Math.hypot(ir, ii);
      return { id: s.id, busId: asset(s.bus), ka: toKa(mag, kvAt(s.bus)), mva: mag * BASE_MVA };
    })
    .sort((a, b) => b.mva - a.mva);
  return { busId: asset(k), kv: kvAt(k), ikPu: Math.hypot(ifr, ifi), voltages, branches, sources };
}

const v0 = (x: number) => Math.max(0, x);
