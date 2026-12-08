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
import { ASSUMED_TIES } from "@/sim/network";

export type BayKind = "line" | "gen" | "load" | "tie";

export interface Bay {
  kind: BayKind;
  key: string;
  /** Asset that the breaker switches (line or plant id); null = not switchable. */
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
}

export interface Level {
  kv: Kv | null;
  y: number;
  x0: number;
  x1: number;
  vm: number | null;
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
const ROW_H = 330;
const TOP = 210;
const MARGIN_X = 70;

export interface SldInput {
  bus: Substation | GridNode;
  lines: Line[];
  plants: Plant[];
  result: SimResult | null;
  outages: string[];
  plantOutages: string[];
  nameOf: (id: string) => string;
}

export function buildSld({ bus, lines, plants, result, outages, plantOutages, nameOf }: SldInput): SldModel {
  const connected = lines.filter((l) => l.from === bus.id || l.to === bus.id);
  const myPlants = plants.filter((p) => p.connectsTo === bus.id);
  const ties = ASSUMED_TIES.filter((t) => t.a === bus.id || t.b === bus.id);
  const br = result?.buses[bus.id];
  const energised = !!br?.energised;

  // voltage levels, highest first
  const kvs: (Kv | null)[] = [...new Set(connected.map((l) => l.kv))].sort((a, b) => b - a);
  if (kvs.length === 0) kvs.push(null);
  // ties join stations at their shared level; give them the matching kv if obvious
  const tieKv = (otherId: string): Kv | null => {
    const m = /-(400|220|132)$/.exec(otherId);
    return m ? (Number(m[1]) as Kv) : (kvs[0] ?? null);
  };

  const lineInto = (l: Line): number | null => {
    const r = result?.lines[l.id];
    if (!r?.energised) return null;
    return l.from === bus.id ? r.pFromMw : r.pToMw; // power leaving this bus into the line
  };

  const levels: Level[] = kvs.map((kv, i) => {
    const bays: Bay[] = [];
    // generators first on the top level
    if (i === 0) {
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
          energised: !out && energised,
          pOutMw: pr && !out ? -pr.dispatchMw : null,
          loadingPct: pr && p.capacityMw.value && !out ? (pr.dispatchMw / p.capacityMw.value) * 100 : null,
        });
      }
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
    for (const t of ties) {
      const other = t.a === bus.id ? t.b : t.a;
      if (tieKv(other) !== kv && !(kv === kvs[0] && !kvs.includes(tieKv(other)))) continue;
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
        energised,
        pOutMw: tr && energised ? (t.a === bus.id ? tr.pFromMw : tr.pToMw) : null,
        loadingPct: null,
      });
    }
    return { kv, y: TOP + i * ROW_H, x0: 0, x1: 0, vm: br?.vm ?? null, bays };
  });

  // aggregated load on the lowest level
  const lowest = levels[levels.length - 1] as Level;
  const loadMw = br?.loadMw ?? 0;
  const publishedPeak = "installedMva" in bus ? bus.peakLoadMva.value : null;
  if (bus.kind === "substation") {
    lowest.bays.push({
      kind: "load",
      key: "load",
      switchId: null,
      targetId: null,
      x: 0,
      label: "Load (aggregated)",
      sublabel: publishedPeak ? `peak ${publishedPeak} MVA published` : "no published peak",
      closed: true,
      energised,
      pOutMw: energised ? loadMw : null,
      loadingPct: null,
    });
  }

  // x positions: one transformer column at the right of every level
  const maxBays = Math.max(1, ...levels.map((l) => l.bays.length));
  const trafoX = MARGIN_X + maxBays * BAY_W + (levels.length > 1 ? BAY_W * 0.6 : 0);
  for (const lv of levels) {
    lv.bays.forEach((b, k) => (b.x = MARGIN_X + BAY_W / 2 + k * BAY_W));
    lv.x0 = MARGIN_X - 20;
    lv.x1 = Math.max(MARGIN_X + lv.bays.length * BAY_W, levels.length > 1 ? trafoX + 30 : 0) - 10;
  }

  // transformer flows: cumulative injection from the top down (ideal, lossless)
  const transformers: Transformer[] = [];
  let cum = 0;
  for (let i = 0; i < levels.length - 1; i++) {
    const lv = levels[i] as Level;
    const next = levels[i + 1] as Level;
    const inj = lv.bays.reduce((a, b) => a + (b.pOutMw === null ? 0 : -b.pOutMw), 0);
    cum += inj;
    transformers.push({
      key: `T${i + 1}`,
      x: trafoX,
      yTop: lv.y,
      yBottom: next.y,
      hvKv: lv.kv,
      lvKv: next.kv,
      pDownMw: energised ? cum : null,
    });
  }

  const width = Math.max(trafoX + 160, MARGIN_X + maxBays * BAY_W + 60);
  const height = lowest.y + (bus.kind === "substation" ? 170 : 60);
  return { width, height, levels, transformers, busId: bus.id, energised, kind: bus.kind };
}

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
  const vm = sub ? (result?.buses[sub]?.vm ?? null) : null;
  const cap = plant.capacityMw.value;

  const x = MARGIN_X + BAY_W / 2;
  const top: Level = {
    kv: null,
    y: TOP,
    x0: MARGIN_X - 20,
    x1: MARGIN_X + BAY_W - 10,
    vm: null,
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
