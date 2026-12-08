/**
 * Bus/branch topology shared by the load flow, N-1 screening, short-circuit
 * engine and single-line diagrams.
 *
 * Each substation is split into one bus per voltage level (the kV levels of the
 * lines that end there). Adjacent levels are joined by Estimated transformers:
 * two parallel units per level pair, with typical impedances and on-load tap
 * changers. Loads sit on the lowest level and plants on the highest.
 *
 * Shunt elements are Estimated too: line reactors on long EHV lines (aggregated
 * per bus, switched with their lines) and capacitor banks on load buses.
 */
import type { GridNode, Line, Substation } from "@/schemas/assets";

export const BASE_MVA = 100;

export interface TopoAssets {
  substations: Substation[];
  nodes: GridNode[];
  lines: Line[];
}

/** Same-site stations EWURA lists separately; tied by a stiff link at a shared voltage. */
export const ASSUMED_TIES: { id: string; a: string; b: string; note: string }[] = [
  { id: "TIE-KINYEREZI", a: "SS-DSM-KINYEREZI-1", b: "SS-DSM-KINYEREZI-2", note: "Kinyerezi I and II are on one site; Kinyerezi II has no line of its own in Annex 21, so it is tied to Kinyerezi I." },
];
/** Same-site stations at different voltages: joined by transformers rather than a tie. */
export const CROSS_SITE_TRANSFORMERS: { hv: string; lv: string; note: string }[] = [
  { hv: "SS-DSM-UBUNGO-220", lv: "SS-DSM-UBUNGO-132", note: "Ubungo 220 kV and 132 kV yards share a site and are joined by 220/132 kV transformers." },
];
export const TIE_X = 0.01;

// ---- Estimated transformer and shunt data
export const TRANSFORMER_UNITS = 2;
/**
 * Typical total rating per level pair (MVA, all units together). Where the substation's published installed MVA
 * is larger, it is used for every level pair instead (EWURA does not say how it splits between levels).
 */
export const DEFAULT_PAIR_MVA: Record<string, number> = { "400/220": 1000, "400/132": 500, "220/132": 300, "220/66": 100, "132/66": 100 };
/** Short-circuit impedance on the unit rating. */
export const TRANSFORMER_X: Record<number, number> = { 400: 0.14, 220: 0.12, 132: 0.1 };
export const TRANSFORMER_R = 0.003;
export const TAP_STEP = 0.0125;
export const TAP_MIN = 0.9;
export const TAP_MAX = 1.1;
/** Long EHV lines carry switchable shunt reactors sized to their full charging, in REACTOR_STEPS steps; this share is switched in at the start. */
export const REACTOR_COMPENSATION: Record<number, number> = { 400: 0.9, 220: 0.7 };
export const REACTOR_STEPS = 4;
export const REACTOR_MIN_KM = 100;
/** Capacitor bank at each load bus: this share of the published peak MVA, in steps of CAP_STEP_MVAR. */
export const CAP_SHARE = 0.3;
export const CAP_STEP_MVAR = 5;

export type EdgeKind = "line" | "tie" | "transformer";

export interface TransformerSpec {
  id: string;
  name: string;
  /** Substation that owns the transformer (the HV side for cross-site units). */
  sub: string;
  /** Substation on the LV side (same as `sub` except for cross-site units). */
  lvSub: string;
  hvKv: number;
  lvKv: number;
  unit: number;
  ratingMva: number;
  ratingSource: "installed" | "default";
  hvBus: number;
  lvBus: number;
  r: number;
  x: number;
}

export interface Edge {
  id: string;
  kind: EdgeKind;
  a: number;
  b: number;
  br: { r: number; x: number; b: number };
  line?: Line;
  tr?: TransformerSpec;
  lengthEstimated: boolean;
}

export interface ShuntSpec {
  id: string;
  name: string;
  kind: "reactor" | "capacitor";
  sub: string;
  kv: number | null;
  bus: number;
  /** Rated MVAr at 1 pu (positive). */
  ratedMvar: number;
  steps: number;
  /** Reactors: the lines whose ends they sit on (switched with the line), and the MVAr at each. */
  lineIds: string[];
  lineMvar: number[];
}

export interface Topology {
  /** One key per bus: `<asset id>@<kV>`, or the asset id when no voltage is known. */
  busKeys: string[];
  subOf: string[];
  kvOf: (number | null)[];
  /** Bus indexes of each asset, highest voltage first. */
  levels: Map<string, number[]>;
  edges: Edge[];
  transformers: TransformerSpec[];
  shunts: ShuntSpec[];
  topBus: (assetId: string) => number | undefined;
  lowBus: (assetId: string) => number | undefined;
  busAt: (assetId: string, kv: number) => number | undefined;
}

function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const busKey = (id: string, kv: number | null) => (kv === null ? id : `${id}@${kv}`);

export function buildTopology(assets: TopoAssets, positions: Record<string, [number, number]> = {}): Topology {
  const all = [...assets.substations, ...assets.nodes];
  const name = new Map(all.map((a) => [a.id, a.name]));
  const kvSets = new Map<string, Set<number>>(all.map((a) => [a.id, new Set<number>()]));
  for (const l of assets.lines) {
    kvSets.get(l.from)?.add(l.kv);
    kvSets.get(l.to)?.add(l.kv);
  }
  for (const s of assets.substations) if (kvSets.get(s.id)?.size === 0) for (const kv of s.voltagesKv) kvSets.get(s.id)?.add(kv);
  // a cross-site LV yard needs its HV partner's level to exist, and ties need a shared level
  for (const t of ASSUMED_TIES) {
    const a = kvSets.get(t.a);
    const b = kvSets.get(t.b);
    if (a && b && b.size === 0) for (const kv of a) b.add(kv);
  }

  const busKeys: string[] = [];
  const subOf: string[] = [];
  const kvOf: (number | null)[] = [];
  const levels = new Map<string, number[]>();
  for (const a of all) {
    const kvs = [...(kvSets.get(a.id) ?? [])].sort((x, y) => y - x);
    const idx: number[] = [];
    for (const kv of kvs.length ? kvs : [null]) {
      idx.push(busKeys.length);
      busKeys.push(busKey(a.id, kv));
      subOf.push(a.id);
      kvOf.push(kv);
    }
    levels.set(a.id, idx);
  }
  const keyIx = new Map(busKeys.map((k, i) => [k, i]));
  const busAt = (id: string, kv: number) => keyIx.get(busKey(id, kv));
  const topBus = (id: string) => levels.get(id)?.[0];
  const lowBus = (id: string) => levels.get(id)?.at(-1);

  const edges: Edge[] = [];
  for (const l of assets.lines) {
    const a = busAt(l.from, l.kv);
    const b = busAt(l.to, l.kv);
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
    edges.push({
      id: l.id,
      kind: "line",
      a,
      b,
      line: l,
      lengthEstimated,
      br: { r: (l.params.rOhmPerKm * km) / zb, x: (l.params.xOhmPerKm * km) / zb, b: l.params.bUsPerKm * 1e-6 * km * zb },
    });
  }
  for (const t of ASSUMED_TIES) {
    const a = topBus(t.a);
    const kv = a === undefined ? null : kvOf[a];
    const b = kv ? busAt(t.b, kv) : topBus(t.b);
    if (a !== undefined && b !== undefined) edges.push({ id: t.id, kind: "tie", a, b, br: { r: 0, x: TIE_X, b: 0 }, lengthEstimated: false });
  }

  // transformers
  const transformers: TransformerSpec[] = [];
  const addPair = (sub: string, lvSub: string, hv: number, lv: number, hvBus: number, lvBus: number) => {
    const s = assets.substations.find((x) => x.id === sub);
    const installed = s?.installedMva.value ?? 0;
    const typical = DEFAULT_PAIR_MVA[`${hv}/${lv}`] ?? 100;
    const total = Math.max(installed, typical);
    const unitMva = total / TRANSFORMER_UNITS;
    const x = ((TRANSFORMER_X[hv] ?? 0.12) * BASE_MVA) / unitMva;
    const r = (TRANSFORMER_R * BASE_MVA) / unitMva;
    for (let u = 1; u <= TRANSFORMER_UNITS; u++) {
      const id = `TR-${sub.replace(/^SS-/, "")}-${hv}-${lv}-${u}`;
      const spec: TransformerSpec = {
        id,
        name: `${name.get(sub) ?? sub} T${u} ${hv}/${lv} kV`,
        sub,
        lvSub,
        hvKv: hv,
        lvKv: lv,
        unit: u,
        ratingMva: unitMva,
        ratingSource: installed > typical ? "installed" : "default",
        hvBus,
        lvBus,
        r,
        x,
      };
      transformers.push(spec);
      edges.push({ id, kind: "transformer", a: hvBus, b: lvBus, br: { r, x, b: 0 }, tr: spec, lengthEstimated: false });
    }
  };
  for (const s of assets.substations) {
    const idx = levels.get(s.id) ?? [];
    const pairs = idx.length - 1;
    for (let k = 0; k < pairs; k++) {
      const hb = idx[k] as number;
      const lb = idx[k + 1] as number;
      addPair(s.id, s.id, kvOf[hb] as number, kvOf[lb] as number, hb, lb);
    }
  }
  for (const c of CROSS_SITE_TRANSFORMERS) {
    const hb = topBus(c.hv);
    const lb = topBus(c.lv);
    if (hb === undefined || lb === undefined || kvOf[hb] === null || kvOf[lb] === null) continue;
    addPair(c.hv, c.lv, kvOf[hb] as number, kvOf[lb] as number, hb, lb);
  }

  // shunts: line reactors aggregated per bus, capacitor banks on load buses
  const shunts: ShuntSpec[] = [];
  const reactorAt = new Map<number, ShuntSpec>();
  for (const e of edges) {
    const l = e.line;
    if (!l || l.kv < 220 || (l.lengthKm.value ?? 0) < REACTOR_MIN_KM) continue;
    const mvar = (e.br.b * BASE_MVA) / 2;
    for (const bus of [e.a, e.b]) {
      let sh = reactorAt.get(bus);
      if (!sh) {
        const sub = subOf[bus] as string;
        sh = { id: `SH-R-${busKeys[bus]}`, name: `${name.get(sub) ?? sub} line reactors ${kvOf[bus]} kV`, kind: "reactor", sub, kv: kvOf[bus] ?? null, bus, ratedMvar: 0, steps: REACTOR_STEPS, lineIds: [], lineMvar: [] };
        reactorAt.set(bus, sh);
        shunts.push(sh);
      }
      sh.ratedMvar += mvar;
      sh.lineIds.push(l.id);
      sh.lineMvar.push(mvar);
    }
  }
  for (const s of assets.substations) {
    const peak = s.peakLoadMva.value ?? 0;
    const bus = lowBus(s.id);
    if (!peak || bus === undefined) continue;
    const steps = Math.max(1, Math.round((peak * CAP_SHARE) / CAP_STEP_MVAR));
    shunts.push({
      id: `SH-C-${s.id.replace(/^SS-/, "")}`,
      name: `${s.name} capacitor bank`,
      kind: "capacitor",
      sub: s.id,
      kv: kvOf[bus] ?? null,
      bus,
      ratedMvar: steps * CAP_STEP_MVAR,
      steps,
      lineIds: [],
      lineMvar: [],
    });
  }

  return { busKeys, subOf, kvOf, levels, edges, transformers, shunts, topBus, lowBus, busAt };
}
