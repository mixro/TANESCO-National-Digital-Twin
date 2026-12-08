/**
 * Builds a single-line diagram layout for one substation from the asset model
 * and (optionally) a load flow result. Pure function: no React, easy to test.
 *
 * The real busbar arrangement of TANESCO substations is not published, so every
 * diagram uses an Estimated typical layout: one single busbar per voltage level,
 * one bay per line, an ideal transformer between adjacent levels, generators on
 * the highest level and the aggregated load on the lowest.
 */
import type { Kv, Line, Plant, Substation, GridNode } from "@/schemas/assets";
import type { SimResult } from "@/sim/network";
import { ASSUMED_TIES, CROSS_SITE_TRANSFORMERS, type Topology } from "@/sim/topology";

export type BayKind = "line" | "gen" | "load" | "tie" | "shunt";

export interface Bay {
  kind: BayKind;
  key: string;
  /** Element the breaker switches (line, transformer, shunt or plant id); null = not switchable. */
  switchId: string | null;
  /** Asset to open in the inspector. */
  targetId: string | null;
  x: number;
  label: string;
  sublabel: string;
  closed: boolean;
  energised: boolean;
  /** MW flowing out of the busbar into this bay (negative = into the bus). */
  pOutMw: number | null;
  loadingPct: number | null;
  ratingLabel?: string;
  /** Shunts: reactor or capacitor, and MVAr delivered to the bus. */
  shunt?: "reactor" | "capacitor";
  mvar?: number | null;
  /** Bays drawn below the busbar (load, shunts). */
  below?: boolean;
}

export interface Level {
  kv: Kv | null;
  y: number;
  x0: number;
  x1: number;
  vm: number | null;
  energised: boolean;
  bays: Bay[];
  /** Overrides the default "<kV> kV bus" caption. */
  label?: string;
}

export interface Transformer {
  key: string;
  x: number;
  yTop: number;
  yBottom: number;
  hvKv: Kv | null;
  lvKv: Kv | null;
  /** MW flowing from the higher to the lower voltage (negative = upward). */
  pDownMw: number | null;
  label?: string;
  note?: string;
  /** Transformer element the breakers switch; null = drawn only. */
  switchId?: string | null;
  closed?: boolean;
  energised?: boolean;
  loadingPct?: number | null;
}

export interface SldModel {
  width: number;
  height: number;
  levels: Level[];
  transformers: Transformer[];
  busId: string;
  energised: boolean;
  kind: "substation" | "node" | "plant";
}

export const BAY_W = 150;
const ROW_H = 370;
const TOP = 210;
const MARGIN_X = 70;
const TR_COL_W = 165;

export interface SldInput {
  bus: Substation | GridNode;
  lines: Line[];
  plants: Plant[];
  topo: Topology;
  result: SimResult | null;
  outages: string[];
  plantOutages: string[];
  nameOf: (id: string) => string;
}

export function buildSld({ bus, lines, plants, topo, result, outages, plantOutages, nameOf }: SldInput): SldModel {
  const connected = lines.filter((l) => l.from === bus.id || l.to === bus.id);
  const myPlants = plants.filter((p) => p.connectsTo === bus.id);
  const br = result?.buses[bus.id];
  const energised = !!br?.energised;
  const idx = topo.levels.get(bus.id) ?? [];
  const kvs = idx.map((i) => (topo.kvOf[i] ?? null) as Kv | null);
  if (kvs.length === 0) kvs.push(null);

  const lineInto = (l: Line): number | null => {
    const r = result?.lines[l.id];
    if (!r?.energised) return null;
    return l.from === bus.id ? r.pFromMw : r.pToMw; // power leaving this bus into the line
  };

  const levels: Level[] = kvs.map((kv, i) => {
    const lr = br?.levels.find((x) => x.kv === kv);
    const lvlLive = lr ? lr.energised : energised;
    const bays: Bay[] = [];
    if (i === 0)
      for (const p of myPlants) {
        const pr = result?.plants[p.id];
        const out = plantOutages.includes(p.id);
        bays.push({
          kind: "gen",
          key: p.id,
          switchId: p.id,
          targetId: p.id,
          x: 0,
          label: p.name.replace(/ (Hydro|Gas|Diesel)? ?Power Plant/i, ""),
          sublabel: `${p.fuel} · ${p.capacityMw.value ?? "?"} MW`,
          closed: !out,
          energised: !out && lvlLive,
          pOutMw: pr && !out && lvlLive ? -pr.dispatchMw : null,
          loadingPct: pr && p.capacityMw.value && !out && lvlLive ? (pr.dispatchMw / p.capacityMw.value) * 100 : null,
        });
      }
    for (const l of connected.filter((c) => c.kv === kv)) {
      const other = l.from === bus.id ? l.to : l.from;
      const r = result?.lines[l.id];
      bays.push({
        kind: "line",
        key: l.id,
        switchId: l.id,
        targetId: l.id,
        x: 0,
        label: nameOf(other),
        sublabel: `${l.lengthKm.value ?? "?"} km${l.circuit > 1 ? ` · ckt ${l.circuit}` : ""}`,
        closed: !outages.includes(l.id),
        energised: !!r?.energised,
        pOutMw: lineInto(l),
        loadingPct: r?.energised ? r.loadingPct : null,
        ratingLabel: l.capacityMw.value ? `${l.capacityMw.value} MW` : undefined,
      });
    }
    // same-site ties at this level
    for (const t of ASSUMED_TIES.filter((x) => x.a === bus.id || x.b === bus.id)) {
      const e = topo.edges.find((x) => x.id === t.id);
      const mine = e ? (t.a === bus.id ? e.a : e.b) : undefined;
      if (mine === undefined || topo.kvOf[mine] !== kv) continue;
      const other = t.a === bus.id ? t.b : t.a;
      const tr = result?.ties[t.id];
      bays.push({
        kind: "tie",
        key: t.id,
        switchId: null,
        targetId: other,
        x: 0,
        label: `Tie to ${nameOf(other)}`,
        sublabel: "same site (assumed)",
        closed: true,
        energised: lvlLive,
        pOutMw: tr && lvlLive ? (t.a === bus.id ? tr.pFromMw : tr.pToMw) : null,
        loadingPct: null,
      });
    }
    // transformers to a yard listed as a separate station on the same site
    for (const spec of topo.transformers.filter((t) => t.sub !== t.lvSub && (t.sub === bus.id || t.lvSub === bus.id))) {
      const hvSide = spec.sub === bus.id;
      if ((hvSide ? spec.hvKv : spec.lvKv) !== kv) continue;
      const tr = result?.transformers[spec.id];
      const other = hvSide ? spec.lvSub : spec.sub;
      bays.push({
        kind: "tie",
        key: spec.id,
        switchId: spec.id,
        targetId: other,
        x: 0,
        label: `T${spec.unit} to ${nameOf(other)}`,
        sublabel: `${spec.hvKv}/${spec.lvKv} kV · ${Math.round(spec.ratingMva)} MVA est.`,
        closed: !outages.includes(spec.id),
        energised: !!tr?.energised,
        pOutMw: tr?.energised ? (hvSide ? tr.pHvMw : tr.pLvMw) : null,
        loadingPct: tr?.energised ? tr.loadingPct : null,
      });
    }
    // below the busbar: shunts, and the load on the lowest level
    for (const sh of topo.shunts.filter((x) => x.sub === bus.id && topo.kvOf[x.bus] === kv)) {
      const r = result?.shunts[sh.id];
      bays.push({
        kind: "shunt",
        key: sh.id,
        switchId: sh.id,
        targetId: null,
        x: 0,
        label: sh.kind === "capacitor" ? "Capacitor bank" : "Line reactors",
        sublabel: `${r ? `${r.stepsOn}/` : ""}${sh.steps} steps · ${Math.round(sh.ratedMvar)} MVAr est.`,
        closed: !outages.includes(sh.id),
        energised: !!r?.energised && (r?.stepsOn ?? 0) > 0,
        pOutMw: null,
        loadingPct: null,
        shunt: sh.kind,
        mvar: r?.energised ? r.mvar : null,
        below: true,
      });
    }
    return { kv, y: TOP + i * ROW_H, x0: 0, x1: 0, vm: lr?.vm ?? null, energised: lvlLive, bays };
  });

  const lowest = levels[levels.length - 1] as Level;
  const publishedPeak = "installedMva" in bus ? bus.peakLoadMva.value : null;
  if (bus.kind === "substation") {
    const low = br?.levels.at(-1);
    lowest.bays.push({
      kind: "load",
      key: "load",
      switchId: null,
      targetId: null,
      x: 0,
      label: "Load (aggregated)",
      sublabel: publishedPeak ? `peak ${publishedPeak} MVA published` : "no published peak",
      closed: true,
      energised: !!low?.energised,
      pOutMw: low?.energised ? (br?.loadMw ?? 0) : null,
      loadingPct: null,
      below: true,
    });
  }

  // transformer units between adjacent levels, one column per unit at the right
  const pairs = levels.slice(0, -1).map((lv, i) => {
    const next = levels[i + 1] as Level;
    return topo.transformers.filter((t) => t.sub === bus.id && t.lvSub === bus.id && t.hvKv === lv.kv && t.lvKv === next.kv);
  });
  const units = Math.max(0, ...pairs.map((p) => p.length));
  const maxAbove = Math.max(1, ...levels.map((l) => l.bays.filter((b) => !b.below).length));
  const maxBelow = Math.max(0, ...levels.map((l) => l.bays.filter((b) => b.below).length));
  const baysW = Math.max(maxAbove, maxBelow) * BAY_W;
  const trafoX = MARGIN_X + baysW + (units ? BAY_W * 0.4 : 0);
  for (const lv of levels) {
    lv.bays.filter((b) => !b.below).forEach((b, k) => (b.x = MARGIN_X + BAY_W / 2 + k * BAY_W));
    lv.bays.filter((b) => b.below).forEach((b, k) => (b.x = MARGIN_X + BAY_W / 2 + k * BAY_W));
    lv.x0 = MARGIN_X - 20;
    lv.x1 = Math.max(MARGIN_X + Math.max(lv.bays.filter((b) => !b.below).length, lv.bays.filter((b) => b.below).length) * BAY_W, units ? trafoX + (units - 1) * TR_COL_W + 30 : 0) - 10;
  }

  const transformers: Transformer[] = [];
  pairs.forEach((specs, i) => {
    const lv = levels[i] as Level;
    const next = levels[i + 1] as Level;
    specs.forEach((spec, u) => {
      const r = result?.transformers[spec.id];
      const closed = !outages.includes(spec.id);
      transformers.push({
        key: spec.id,
        x: trafoX + u * TR_COL_W,
        yTop: lv.y,
        yBottom: next.y,
        hvKv: lv.kv,
        lvKv: next.kv,
        pDownMw: r?.energised ? r.pHvMw : null,
        label: `T${spec.unit} ${spec.hvKv}/${spec.lvKv} kV`,
        note: `${Math.round(spec.ratingMva)} MVA est.${r?.energised && Math.abs(r.tap - 1) > 1e-6 ? ` · tap ${r.tap.toFixed(3)}` : ""}`,
        switchId: spec.id,
        closed,
        energised: !!r?.energised,
        loadingPct: r?.energised ? r.loadingPct : null,
      });
    });
  });

  const width = Math.max(units ? trafoX + (units - 1) * TR_COL_W + 160 : 0, MARGIN_X + baysW + 60);
  const height = lowest.y + (lowest.bays.some((b) => b.below) ? 170 : 60);
  return { width, height, levels, transformers, busId: bus.id, energised, kind: bus.kind };
}

// re-exported for the page legend
export { CROSS_SITE_TRANSFORMERS };

export interface PlantSldInput {
  plant: Plant;
  lines: Line[];
  result: SimResult | null;
  plantOutages: string[];
  nameOf: (id: string) => string;
}

/**
 * Plant diagram (Estimated): generator -> generator breaker -> terminal bus ->
 * step-up transformer -> HV bus -> connection to the substation it feeds.
 * Unit count, terminal voltage and transformer ratings are not published, so the
 * plant is drawn as one equivalent unit.
 */
export function buildPlantSld({ plant, lines, result, plantOutages, nameOf }: PlantSldInput): SldModel {
  const sub = plant.connectsTo;
  const hvKv: Kv | null = sub
    ? ([...new Set(lines.filter((l) => l.from === sub || l.to === sub).map((l) => l.kv))].sort((a, b) => b - a)[0] ?? null)
    : null;
  const pr = result?.plants[plant.id];
  const out = plantOutages.includes(plant.id);
  const subEnergised = sub ? !!result?.buses[sub]?.energised : false;
  const running = !out && !!pr && subEnergised;
  const dispatch = running ? (pr?.dispatchMw ?? 0) : null;
  const vm = sub ? (result?.buses[sub]?.levels.find((l) => l.kv === hvKv)?.vm ?? result?.buses[sub]?.vm ?? null) : null;
  const cap = plant.capacityMw.value;

  const x = MARGIN_X + BAY_W / 2;
  const top: Level = {
    kv: null,
    y: TOP,
    x0: MARGIN_X - 20,
    x1: MARGIN_X + BAY_W - 10,
    vm: null,
    energised: running,
    label: "Generator terminal bus (voltage not published)",
    bays: [
      {
        kind: "gen",
        key: plant.id,
        switchId: plant.id,
        targetId: plant.id,
        x,
        label: "Equivalent unit",
        sublabel: `${plant.fuel} · ${cap ?? "?"} MW`,
        closed: !out,
        energised: running,
        pOutMw: dispatch === null ? null : -dispatch,
        loadingPct: dispatch !== null && cap ? (dispatch / cap) * 100 : null,
      },
    ],
  };
  const trafoX = MARGIN_X + BAY_W + BAY_W * 0.6;
  top.x1 = trafoX + 20;
  const hv: Level = {
    kv: hvKv,
    y: TOP + ROW_H,
    x0: MARGIN_X - 20,
    x1: trafoX + 20,
    vm,
    energised: subEnergised,
    label: hvKv ? `${hvKv} kV connection (assumed at ${sub ? nameOf(sub) : "?"})` : undefined,
    bays: sub
      ? [
          {
            kind: "line",
            key: `conn-${sub}`,
            switchId: null,
            targetId: sub,
            x,
            label: nameOf(sub),
            sublabel: "grid connection (estimated)",
            closed: true,
            energised: subEnergised,
            pOutMw: dispatch,
            loadingPct: null,
          },
        ]
      : [],
  };
  return {
    width: trafoX + 220,
    height: hv.y + 60,
    levels: [top, hv],
    transformers: [
      {
        key: "GSU",
        x: trafoX,
        yTop: top.y,
        yBottom: hv.y,
        hvKv: null,
        lvKv: hvKv,
        pDownMw: dispatch,
        label: `Step-up · ?/${hvKv ?? "?"} kV`,
        note: "estimated, rating not published",
      },
    ],
    busId: plant.id,
    energised: running || (!out && subEnergised),
    kind: "plant",
  };
}
