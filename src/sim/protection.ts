/**
 * Estimated protection schemes and a fault-clearing sequence simulator.
 *
 * TANESCO does not publish relay settings, so every relay here is ESTIMATED from common practice:
 * distance protection (mho, three zones) on 132 kV and above with permissive overreach teleprotection on
 * 220/400 kV, inverse-time overcurrent on 66 kV lines, transformer differential with an HV overcurrent backup,
 * busbar differential on 132 kV and above, generator backup overcurrent, and frequency relays.
 *
 * The sequence simulator places a three-phase fault on a busbar or along a line, solves the fault with the
 * bus impedance matrix, lets every relay measure, and steps through relay and breaker operations, re-solving
 * after each breaker opens until no source feeds the fault.
 */
import type { Plant } from "@/schemas/assets";
import type { Topology } from "./topology";
import { BASE_MVA } from "./topology";
import { C_MAX, zbus, type ScNetwork } from "./shortcircuit";

export type RelayKind = "21" | "51" | "87T" | "87B" | "51V" | "81";

export const RELAY_LABEL: Record<RelayKind, string> = {
  "21": "Distance (21)",
  "51": "Overcurrent (51/51N)",
  "87T": "Transformer differential (87T)",
  "87B": "Busbar differential (87B)",
  "51V": "Generator backup overcurrent (51V)",
  "81": "Under/over-frequency (81U/81O)",
};

/** Relay operating times and breaker times, ms (Estimated). */
export const T_Z1 = 25;
export const T_Z2 = 400;
export const T_Z3 = 1000;
export const T_POTT = 40;
export const T_87 = 25;
export const T_51V = 1200;
export const BREAKER_MS = (kv: number | null) => (kv !== null && kv >= 220 ? 50 : 70);
export const Z1_REACH = 0.8;
export const Z2_MIN = 1.2;
export const Z2_MAX = 1.5;
export const Z3_ADJ = 1.2;
export const OC_PICKUP = 1.2;
export const TMS_LINE = 0.15;
export const TMS_TX = 0.3;
export const GEN_PICKUP = 1.3;
export const BUSBAR_MIN_KV = 132;
export const POTT_MIN_KV = 220;
export const UF_TRIP_HZ = 47.5;
export const UF_TRIP_S = 1;
export const OF_TRIP_HZ = 51.5;
export const OF_TRIP_S = 0.5;
/** Generator rated power factor, as in the short-circuit model. */
const COS_PHI_G = 0.85;

export const PROTECTION_ASSUMPTIONS: string[] = [
  "No relay settings are published. All schemes and settings are Estimated from common transmission practice.",
  `Lines of 132 kV and above: distance relays (mho) at both ends. Zone 1 reaches ${Z1_REACH * 100}% of the line, instantaneous (${T_Z1} ms); zone 2 ${Z2_MIN * 100}% (up to ${Z2_MAX * 100}% if half the shortest next line is longer), ${T_Z2} ms; zone 3 the line plus ${Z3_ADJ * 100}% of the longest next line, ${T_Z3} ms.`,
  `220 kV and 400 kV lines have permissive overreach teleprotection: when both ends see the fault in zone 2, both trip in ${T_POTT} ms.`,
  `66 kV lines: IEC standard inverse overcurrent at ${OC_PICKUP * 100}% of the line rating, TMS ${TMS_LINE}.`,
  `Transformers: differential (87T, ${T_87} ms, internal faults only) and an HV overcurrent backup at ${OC_PICKUP * 100}% of rated current, standard inverse, TMS ${TMS_TX}, tripping both sides.`,
  `Busbars of ${BUSBAR_MIN_KV} kV and above: busbar differential (87B, ${T_87} ms) tripping every breaker on the bus. 66 kV busbars rely on remote backup.`,
  `Generators: backup overcurrent at ${GEN_PICKUP * 100}% of rated current, ${T_51V} ms; under-frequency trip below ${UF_TRIP_HZ} Hz for ${UF_TRIP_S} s and over-frequency above ${OF_TRIP_HZ} Hz for ${OF_TRIP_S} s.`,
  "Breakers open in 50 ms (220 kV and above) or 70 ms. Faults are three-phase and bolted; relays measure the fault from the network solved again after each breaker opens.",
];

export interface Complex {
  r: number;
  x: number;
}

export interface Zone {
  zone: 1 | 2 | 3;
  /** Reach, pu on 100 MVA and ohms primary. */
  reach: Complex;
  reachOhm: Complex;
  tMs: number;
}

export interface Breaker {
  id: string;
  name: string;
  asset: string;
  kv: number | null;
  /** The branch whose end this breaker opens, or the plant it disconnects. */
  branch?: string;
  bus: number;
  plant?: string;
  opMs: number;
}

export interface Relay {
  id: string;
  kind: RelayKind;
  name: string;
  /** Line, transformer, bus key or plant the relay protects. */
  element: string;
  /** Substation or node where it sits. */
  asset: string;
  kv: number | null;
  /** Bus where it measures (index into the topology). */
  bus: number;
  /** Bus at the other end of the protected branch (21, 51 on branches). */
  remoteBus?: number;
  breakers: string[];
  zones?: Zone[];
  pickupKa?: number;
  tms?: number;
  pott?: boolean;
  settings: { label: string; value: string }[];
}

export interface ProtectionScheme {
  relays: Relay[];
  breakers: Map<string, Breaker>;
  byElement: Map<string, Relay[]>;
  byAsset: Map<string, Relay[]>;
}

const zbaseOhm = (kv: number) => (kv * kv) / BASE_MVA;
const iBaseKa = (kv: number) => BASE_MVA / (Math.sqrt(3) * kv);
const scale = (z: Complex, k: number): Complex => ({ r: z.r * k, x: z.x * k });
const mag = (z: Complex) => Math.hypot(z.r, z.x);
const fmtOhm = (z: Complex) => `${mag(z).toFixed(1)} Ω ∠${((Math.atan2(z.x, z.r) * 180) / Math.PI).toFixed(0)}°`;

/** IEC 60255 standard inverse operating time, ms (Infinity below pickup). */
export function siTimeMs(iKa: number, pickupKa: number, tms: number): number {
  const m = iKa / pickupKa;
  if (m <= 1.05) return Infinity;
  return (tms * 0.14 * 1000) / (Math.pow(m, 0.02) - 1);
}

export const breakerId = (branch: string, asset: string) => `CB-${branch}@${asset}`;
export const plantBreakerId = (plant: string) => `CB-${plant}`;

/** Build the Estimated relays and breakers for the whole network. Independent of outages. */
export function buildProtection(topo: Topology, plants: Plant[]): ProtectionScheme {
  const relays: Relay[] = [];
  const breakers = new Map<string, Breaker>();
  const kvAt = (i: number) => topo.kvOf[i] ?? null;
  const assetAt = (i: number) => topo.subOf[i] as string;
  const addBreaker = (b: Breaker) => breakers.set(b.id, b);

  // line impedances by bus, for the zone 2 / zone 3 reaches
  const linesAt = new Map<number, { id: string; z: Complex }[]>();
  for (const e of topo.edges) {
    if (e.kind !== "line") continue;
    for (const i of [e.a, e.b]) linesAt.set(i, [...(linesAt.get(i) ?? []), { id: e.id, z: { r: e.br.r, x: e.br.x } }]);
  }

  for (const e of topo.edges) {
    if (e.kind === "tie") continue;
    const ends = [e.a, e.b];
    for (const i of ends) {
      const kv = kvAt(i) ?? e.line?.kv ?? null;
      addBreaker({ id: breakerId(e.id, assetAt(i)), name: `${e.line?.name ?? e.tr?.name ?? e.id} breaker at ${assetAt(i)}`, asset: assetAt(i), kv, branch: e.id, bus: i, opMs: BREAKER_MS(kv) });
    }
    if (e.kind === "line" && e.line) {
      const kv = e.line.kv;
      const zl: Complex = { r: e.br.r, x: e.br.x };
      for (const [here, there] of [
        [e.a, e.b],
        [e.b, e.a],
      ] as [number, number][]) {
        const name = `${e.line.name} at ${assetAt(here)}`;
        const cb = breakerId(e.id, assetAt(here));
        if (kv >= 132) {
          const adj = (linesAt.get(there) ?? []).filter((l) => l.id !== e.id).map((l) => mag(l.z));
          const zlm = mag(zl);
          const k2 = adj.length ? Math.min(Z2_MAX, Math.max(Z2_MIN, (zlm + 0.5 * Math.min(...adj)) / zlm)) : Z2_MIN;
          const k3 = Math.max(k2 + 0.2, adj.length ? Math.min(3, (zlm + Z3_ADJ * Math.max(...adj)) / zlm) : 2);
          const zones: Zone[] = [
            { zone: 1, reach: scale(zl, Z1_REACH), reachOhm: scale(zl, Z1_REACH * zbaseOhm(kv)), tMs: T_Z1 },
            { zone: 2, reach: scale(zl, k2), reachOhm: scale(zl, k2 * zbaseOhm(kv)), tMs: T_Z2 },
            { zone: 3, reach: scale(zl, k3), reachOhm: scale(zl, k3 * zbaseOhm(kv)), tMs: T_Z3 },
          ];
          const pott = kv >= POTT_MIN_KV;
          relays.push({
            id: `RL-21-${e.id}@${assetAt(here)}`,
            kind: "21",
            name,
            element: e.id,
            asset: assetAt(here),
            kv,
            bus: here,
            remoteBus: there,
            breakers: [cb],
            zones,
            pott,
            settings: [
              { label: "Line impedance", value: fmtOhm(scale(zl, zbaseOhm(kv))) },
              ...zones.map((z) => ({ label: `Zone ${z.zone}`, value: `${fmtOhm(z.reachOhm)} (${Math.round((mag(z.reach) / zlm) * 100)}%), ${z.tMs} ms` })),
              { label: "Teleprotection", value: pott ? `POTT, ${T_POTT} ms` : "None" },
              { label: "Earth fault (67N)", value: "Directional, 20% of CT rating (not simulated)" },
            ],
          });
        } else {
          const ratingMw = e.line.capacityMw.value ?? 30;
          const pickupKa = (OC_PICKUP * ratingMw) / (Math.sqrt(3) * kv);
          relays.push({
            id: `RL-51-${e.id}@${assetAt(here)}`,
            kind: "51",
            name,
            element: e.id,
            asset: assetAt(here),
            kv,
            bus: here,
            remoteBus: there,
            breakers: [cb],
            pickupKa,
            tms: TMS_LINE,
            settings: [
              { label: "Pickup", value: `${(pickupKa * 1000).toFixed(0)} A (${OC_PICKUP * 100}% of ${ratingMw} MW)` },
              { label: "Curve", value: `IEC standard inverse, TMS ${TMS_LINE}` },
              { label: "Earth fault (51N)", value: "20% of pickup, standard inverse (not simulated)" },
            ],
          });
        }
      }
    }
    if (e.kind === "transformer" && e.tr) {
      const t = e.tr;
      const both = [breakerId(e.id, assetAt(e.a)), breakerId(e.id, assetAt(e.b))];
      const pickupKa = (OC_PICKUP * t.ratingMva) / (Math.sqrt(3) * t.hvKv);
      relays.push({
        id: `RL-87T-${t.id}`,
        kind: "87T",
        name: `${t.name} differential`,
        element: t.id,
        asset: t.sub,
        kv: t.hvKv,
        bus: t.hvBus,
        remoteBus: t.lvBus,
        breakers: both,
        settings: [
          { label: "Differential pickup", value: "0.3 × rated current" },
          { label: "Bias slope", value: "30%, then 70% above 2 × rated" },
          { label: "Operating time", value: `${T_87} ms (internal faults only)` },
        ],
      });
      relays.push({
        id: `RL-51-${t.id}`,
        kind: "51",
        name: `${t.name} HV backup overcurrent`,
        element: t.id,
        asset: t.sub,
        kv: t.hvKv,
        bus: t.hvBus,
        remoteBus: t.lvBus,
        breakers: both,
        pickupKa,
        tms: TMS_TX,
        settings: [
          { label: "Pickup", value: `${(pickupKa * 1000).toFixed(0)} A at ${t.hvKv} kV (${OC_PICKUP * 100}% of ${t.ratingMva} MVA)` },
          { label: "Curve", value: `IEC standard inverse, TMS ${TMS_TX}` },
          { label: "Trips", value: "HV and LV breakers" },
        ],
      });
    }
  }

  // generators
  for (const p of plants) {
    const mw = p.capacityMw.value;
    if (!p.connectsTo || !mw) continue;
    const bus = topo.topBus(p.connectsTo);
    if (bus === undefined) continue;
    const kv = kvAt(bus);
    const cb = plantBreakerId(p.id);
    addBreaker({ id: cb, name: `${p.name} generator breaker`, asset: p.connectsTo, kv, plant: p.id, bus, opMs: BREAKER_MS(kv) });
    const ratedKa = kv ? mw / COS_PHI_G / (Math.sqrt(3) * kv) : 0;
    relays.push({
      id: `RL-51V-${p.id}`,
      kind: "51V",
      name: `${p.name} backup overcurrent`,
      element: p.id,
      asset: p.connectsTo,
      kv,
      bus,
      breakers: [cb],
      pickupKa: GEN_PICKUP * ratedKa,
      settings: [
        { label: "Pickup", value: kv ? `${(GEN_PICKUP * ratedKa * 1000).toFixed(0)} A at ${kv} kV (${GEN_PICKUP * 100}% of rated)` : "—" },
        { label: "Delay", value: `${T_51V} ms, definite time` },
      ],
    });
    relays.push({
      id: `RL-81-${p.id}`,
      kind: "81",
      name: `${p.name} frequency protection`,
      element: p.id,
      asset: p.connectsTo,
      kv,
      bus,
      breakers: [cb],
      settings: [
        { label: "Under-frequency (81U)", value: `< ${UF_TRIP_HZ} Hz for ${UF_TRIP_S} s` },
        { label: "Over-frequency (81O)", value: `> ${OF_TRIP_HZ} Hz for ${OF_TRIP_S} s` },
      ],
    });
  }

  // busbar differential
  topo.busKeys.forEach((key, i) => {
    const kv = kvAt(i);
    if (kv === null || kv < BUSBAR_MIN_KV) return;
    const onBus = [...breakers.values()].filter((b) => b.bus === i).map((b) => b.id);
    relays.push({
      id: `RL-87B-${key}`,
      kind: "87B",
      name: `${assetAt(i)} ${kv} kV busbar differential`,
      element: key,
      asset: assetAt(i),
      kv,
      bus: i,
      breakers: onBus,
      settings: [
        { label: "Differential pickup", value: "1.2 × largest feeder CT rating" },
        { label: "Check zone", value: "Yes" },
        { label: "Operating time", value: `${T_87} ms, trips every breaker on the bus` },
      ],
    });
  });

  const byElement = new Map<string, Relay[]>();
  const byAsset = new Map<string, Relay[]>();
  for (const r of relays) {
    byElement.set(r.element, [...(byElement.get(r.element) ?? []), r]);
    byAsset.set(r.asset, [...(byAsset.get(r.asset) ?? []), r]);
  }
  return { relays, breakers, byElement, byAsset };
}

// ------------------------------------------------------------------ fault-clearing sequence

export type FaultLocation = { kind: "bus"; bus: number } | { kind: "line"; branch: string; /** Fraction from the branch's `a` end. */ x: number };

export interface ClearingOptions {
  busbarProtection: boolean;
  teleprotection: boolean;
}

export type SeqEventType = "fault" | "pickup" | "operate" | "open" | "reset" | "cleared" | "not-cleared";

export interface SeqEvent {
  tMs: number;
  type: SeqEventType;
  relay?: string;
  breaker?: string;
  text: string;
}

export interface RelayView {
  relay: string;
  /** What the relay saw when it first picked up. */
  zone?: 1 | 2 | 3;
  zAppOhm?: number;
  iKa: number;
  pickupMs: number;
  operateMs: number | null;
  resetMs: number | null;
}

export interface ClearingResult {
  location: FaultLocation;
  initialIkKa: number | null;
  kv: number | null;
  events: SeqEvent[];
  relays: RelayView[];
  opened: string[];
  /** Lines, transformers and plants left out of service (any of their breakers open). */
  elementsOut: string[];
  clearedMs: number | null;
}

interface Stage {
  ifPu: Complex | null;
  /** Current into each branch from each end (pu), keyed by `${segment}|${bus}`. */
  seen: Map<string, { kind: "21" | "oc" | "87B"; zone?: 1 | 2 | 3; zApp?: number; iKa: number; tMs: number }>;
}

const cmul = (a: Complex, b: Complex): Complex => ({ r: a.r * b.r - a.x * b.x, x: a.r * b.x + a.x * b.r });
function cdiv(a: Complex, b: Complex): Complex {
  const d = b.r * b.r + b.x * b.x;
  return { r: (a.r * b.r + a.x * b.x) / d, x: (a.x * b.r - a.r * b.x) / d };
}
const csub = (a: Complex, b: Complex): Complex => ({ r: a.r - b.r, x: a.x - b.x });

/** Mho characteristic through the origin with diameter `reach`. */
const inMho = (z: Complex, reach: Complex) => mag(csub(z, scale(reach, 0.5))) <= mag(reach) / 2;

/**
 * Step through relay and breaker operations for one fault. `net` is the short-circuit network for the present
 * outages; relays on branches that are already out see nothing.
 */
export function clearFault(scheme: ProtectionScheme, net: ScNetwork, loc: FaultLocation, opts: ClearingOptions): ClearingResult {
  // segments: the faulted line is split at the fault point p
  type Seg = { id: string; branch: string; a: number; b: number; r: number; x: number; kv: number | null };
  const nBase = net.busIds.length;
  let p: number;
  let segs: Seg[];
  const faultBranch = loc.kind === "line" ? net.branches.find((b) => b.id === loc.branch) : undefined;
  if (loc.kind === "line") {
    if (!faultBranch) throw new Error(`Line ${loc.branch} is out of service or not in the network`);
    const x = Math.min(0.999, Math.max(0.001, loc.x));
    p = nBase;
    segs = net.branches
      .filter((b) => b.id !== loc.branch)
      .map((b) => ({ id: b.id, branch: b.id, a: b.a, b: b.b, r: b.r, x: b.x, kv: b.kv }));
    segs.push({ id: `${loc.branch}#a`, branch: loc.branch, a: faultBranch.a, b: p, r: faultBranch.r * x, x: faultBranch.x * x, kv: faultBranch.kv });
    segs.push({ id: `${loc.branch}#b`, branch: loc.branch, a: p, b: faultBranch.b, r: faultBranch.r * (1 - x), x: faultBranch.x * (1 - x), kv: faultBranch.kv });
  } else {
    p = loc.bus;
    segs = net.branches.map((b) => ({ id: b.id, branch: b.id, a: b.a, b: b.b, r: b.r, x: b.x, kv: b.kv }));
  }
  const kvOfBus = (i: number) => (i === nBase ? (faultBranch?.kv ?? null) : (net.busKv[i]?.[0] ?? null));
  const assetOf = (i: number) => (i === nBase ? `fault point` : (net.assetOf?.[i] ?? net.busIds[i] ?? String(i)));
  const n = loc.kind === "line" ? nBase + 1 : nBase;

  // breaker -> segment it opens
  const segOfBreaker = new Map<string, string>();
  for (const b of scheme.breakers.values()) {
    if (!b.branch) continue;
    if (faultBranch && b.branch === faultBranch.id) segOfBreaker.set(b.id, b.bus === faultBranch.a ? `${b.branch}#a` : `${b.branch}#b`);
    else segOfBreaker.set(b.id, b.branch);
  }
  const segIds = new Set(segs.map((s) => s.id));
  const sourceIds = new Set(net.sources.map((s) => s.id));
  // relays that can act: element in service
  const active = scheme.relays.filter((r) => {
    if (r.kind === "81" || r.kind === "87T") return false;
    if (r.kind === "51V") return sourceIds.has(r.element);
    if (r.kind === "87B") return opts.busbarProtection && loc.kind === "bus" && r.bus === loc.bus;
    return segIds.has(r.element) || (faultBranch?.id === r.element);
  });

  const open = new Set<string>(); // segment ids and source ids
  const segOfRelay = (r: Relay) => {
    if (faultBranch && r.element === faultBranch.id) return r.bus === faultBranch.a ? `${r.element}#a` : `${r.element}#b`;
    return r.element;
  };

  const solve = (): Stage => {
    const liveSegs = segs.filter((s) => !open.has(s.id));
    const sub: ScNetwork = {
      busIds: Array.from({ length: n }, (_, i) => String(i)),
      busKv: Array.from({ length: n }, (_, i) => {
        const kv = kvOfBus(i);
        return kv ? [kv] : [];
      }),
      branches: liveSegs.map((s) => ({ id: s.id, a: s.a, b: s.b, r: s.r, x: s.x, kv: s.kv })),
      sources: net.sources.filter((s) => !open.has(s.id)),
    };
    const z = zbus(sub);
    const Z = (i: number, j: number): Complex => ({ r: z.re[i * n + j] as number, x: z.im[i * n + j] as number });
    const zpp = Z(p, p);
    const seen: Stage["seen"] = new Map();
    if (!Number.isFinite(zpp.r) || mag(zpp) < 1e-12) return { ifPu: null, seen };
    const c: Complex = { r: C_MAX, x: 0 };
    const If = cdiv(c, zpp);
    const V = (i: number): Complex => {
      const zip = Z(i, p);
      if (!Number.isFinite(zip.r)) return c; // other island: unaffected
      return csub(c, cmul(zip, If));
    };
    const segById = new Map(liveSegs.map((s) => [s.id, s]));
    for (const r of active) {
      if (r.kind === "87B") {
        seen.set(r.id, { kind: "87B", iKa: mag(If) * iBaseKa(r.kv ?? 1), tMs: T_87 });
        continue;
      }
      if (r.kind === "51V") {
        const s = net.sources.find((x) => x.id === r.element);
        if (!s || open.has(s.id)) continue;
        const i = cdiv(csub(c, V(s.bus)), { r: s.r, x: s.x });
        const iKa = mag(i) * iBaseKa(r.kv ?? 1);
        if (r.pickupKa && iKa > r.pickupKa) seen.set(r.id, { kind: "oc", iKa, tMs: T_51V });
        continue;
      }
      const seg = segById.get(segOfRelay(r));
      if (!seg) continue;
      const iab = cdiv(csub(V(seg.a), V(seg.b)), { r: seg.r, x: seg.x });
      const i = seg.a === r.bus ? iab : scale(iab, -1);
      const iKa = mag(i) * iBaseKa(r.kv ?? seg.kv ?? 1);
      if (mag(i) < 1e-6) continue;
      if (r.kind === "21" && r.zones) {
        // directional element (memory polarised in a real relay): forward when the current leaving the bus into
        // the line is in phase with the fault current, which also rejects close-in faults behind the relay
        if (i.r * If.r + i.x * If.x <= 0) continue;
        const zApp = cdiv(V(r.bus), i);
        const zone = r.zones.find((zz) => inMho(zApp, zz.reach));
        if (zone) seen.set(r.id, { kind: "21", zone: zone.zone, zApp: mag(zApp) * zbaseOhm(r.kv ?? 1), iKa, tMs: zone.tMs });
      } else if (r.kind === "51" && r.pickupKa && r.tms) {
        const t = siTimeMs(iKa, r.pickupKa, r.tms);
        if (Number.isFinite(t)) seen.set(r.id, { kind: "oc", iKa, tMs: t });
      }
    }
    // permissive overreach: both ends of a 220/400 kV line in zone 1 or 2 -> fast trip
    if (opts.teleprotection) {
      for (const r of active) {
        if (r.kind !== "21" || !r.pott) continue;
        const me = seen.get(r.id);
        if (!me || (me.zone ?? 3) > 2) continue;
        const other = active.find((o) => o !== r && o.kind === "21" && o.element === r.element);
        const them = other ? seen.get(other.id) : undefined;
        if (them && (them.zone ?? 3) <= 2) me.tMs = Math.min(me.tMs, T_POTT);
      }
    }
    return { ifPu: If, seen };
  };

  const events: SeqEvent[] = [];
  const views = new Map<string, RelayView>();
  const relayById = new Map(active.map((r) => [r.id, r]));
  const started = new Map<string, number>();
  const operated = new Set<string>();
  const pendingOpen = new Map<string, number>(); // breaker -> time
  const openedBreakers: string[] = [];
  let t = 0;
  let stage = solve();
  const initialIkKa = stage.ifPu ? mag(stage.ifPu) * iBaseKa(kvOfBus(p) ?? 1) : null;
  const where = loc.kind === "bus" ? `${assetOf(p)} ${kvOfBus(p) ?? ""} kV busbar` : `${loc.branch} at ${Math.round(loc.x * 100)}% from ${assetOf(faultBranch!.a)}`;
  events.push({ tMs: 0, type: "fault", text: `Three-phase fault on ${where}${initialIkKa ? `, ${initialIkKa.toFixed(1)} kA` : ""}` });
  let clearedMs: number | null = stage.ifPu ? null : 0;

  const update = () => {
    for (const [id, s] of stage.seen) {
      if (!started.has(id)) {
        started.set(id, t);
        const r = relayById.get(id)!;
        events.push({
          tMs: t,
          type: "pickup",
          relay: id,
          text: `${RELAY_LABEL[r.kind]} ${r.name} picks up${s.zone ? ` in zone ${s.zone}` : ""}${s.zApp ? ` (${s.zApp.toFixed(1)} Ω)` : ""}, ${s.iKa.toFixed(2)} kA`,
        });
        if (!views.has(id)) views.set(id, { relay: id, zone: s.zone, zAppOhm: s.zApp, iKa: s.iKa, pickupMs: t, operateMs: null, resetMs: null });
      }
    }
    for (const id of [...started.keys()]) {
      if (stage.seen.has(id) || operated.has(id)) continue;
      started.delete(id);
      const v = views.get(id);
      if (v && v.resetMs === null) v.resetMs = t;
      events.push({ tMs: t, type: "reset", relay: id, text: `${relayById.get(id)!.name} resets` });
    }
  };
  update();

  for (let guard = 0; guard < 200 && clearedMs === null; guard++) {
    // next relay operation or breaker opening
    let next = Infinity;
    let what: { kind: "relay"; id: string } | { kind: "breaker"; id: string } | null = null;
    for (const [id, t0] of started) {
      if (operated.has(id)) continue;
      const s = stage.seen.get(id);
      if (!s) continue;
      const due = t0 + s.tMs;
      if (due < next) {
        next = due;
        what = { kind: "relay", id };
      }
    }
    for (const [id, due] of pendingOpen)
      if (due < next || (due === next && what?.kind === "relay")) {
        next = due;
        what = { kind: "breaker", id };
      }
    if (!what || next > 10_000) {
      events.push({ tMs: t, type: "not-cleared", text: "No modelled relay clears the remaining fault infeed. In practice breaker-failure or remote backup protection would act." });
      break;
    }
    t = next;
    if (what.kind === "relay") {
      const r = relayById.get(what.id)!;
      operated.add(r.id);
      const v = views.get(r.id);
      if (v) v.operateMs = t;
      const s = stage.seen.get(r.id)!;
      events.push({ tMs: t, type: "operate", relay: r.id, text: `${r.name} operates${s.tMs === T_POTT && s.kind === "21" ? " (teleprotection)" : s.zone ? ` (zone ${s.zone})` : ""} and trips ${r.breakers.length} breaker${r.breakers.length > 1 ? "s" : ""}` });
      for (const b of r.breakers) {
        if (pendingOpen.has(b) || openedBreakers.includes(b)) continue;
        const br = scheme.breakers.get(b);
        if (!br) continue;
        pendingOpen.set(b, t + br.opMs);
      }
    } else {
      const b = scheme.breakers.get(what.id)!;
      pendingOpen.delete(b.id);
      openedBreakers.push(b.id);
      if (b.plant) open.add(b.plant);
      const seg = segOfBreaker.get(b.id);
      if (seg) open.add(seg);
      events.push({ tMs: t, type: "open", breaker: b.id, text: `Breaker opens: ${b.name}` });
      // breakers due at the same instant open together before re-solving
      if ([...pendingOpen.values()].some((d) => d === t)) continue;
      stage = solve();
      if (!stage.ifPu) {
        clearedMs = t;
        events.push({ tMs: t, type: "cleared", text: `Fault cleared after ${t.toFixed(0)} ms` });
        for (const id of started.keys()) {
          if (operated.has(id)) continue;
          const v = views.get(id);
          if (v && v.resetMs === null) v.resetMs = t;
          events.push({ tMs: t, type: "reset", relay: id, text: `${relayById.get(id)!.name} resets` });
        }
        break;
      }
      update();
    }
  }

  const elementsOut = new Set<string>();
  for (const id of openedBreakers) {
    const b = scheme.breakers.get(id);
    if (b?.branch) elementsOut.add(b.branch);
    if (b?.plant) elementsOut.add(b.plant);
  }
  return {
    location: loc,
    initialIkKa,
    kv: kvOfBus(p),
    events,
    relays: [...views.values()].sort((a, b) => (a.operateMs ?? Infinity) - (b.operateMs ?? Infinity) || a.pickupMs - b.pickupMs),
    opened: openedBreakers,
    elementsOut: [...elementsOut],
    clearedMs,
  };
}

/** Typical feeder protection for a synthetic MV feeder (display only). */
export function feederRelaySettings(kv: number, ratingMva: number, recloser: boolean): { label: string; value: string }[] {
  const iRated = (ratingMva / (Math.sqrt(3) * kv)) * 1000;
  return [
    { label: "Overcurrent (51)", value: `${Math.round(iRated * 1.2)} A, IEC standard inverse, TMS 0.1` },
    { label: "High-set (50)", value: `${Math.round(iRated * 6)} A, 50 ms` },
    { label: "Earth fault (51N)", value: `${Math.round(iRated * 0.2)} A, standard inverse, TMS 0.1` },
    { label: "Auto-reclose", value: recloser ? "Mid-line recloser: 2 fast + 1 delayed shot" : "Breaker: 1 shot after 1 s" },
  ];
}
