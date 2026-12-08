import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { buildPlantSld, buildSld } from "../src/features/sld/layout";
import type { Plant, Substation } from "../src/schemas/assets";
import { buildTopology } from "../src/sim/topology";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets & {
  substations: Substation[];
  plants: Plant[];
};
const nameOf = (id: string) => id;
const topo = buildTopology(assets);
const base = runSimulation(assets, DEFAULT_INPUTS, {}, { topology: topo });
const degree = (id: string) => assets.lines.filter((l) => l.from === id || l.to === id).length;
const busiest = [...assets.substations].sort((a, b) => degree(b.id) - degree(a.id))[0] as Substation;

const sld = (bus: Substation, result = base, outages: string[] = [], plantOutages: string[] = []) =>
  buildSld({ bus, lines: assets.lines, plants: assets.plants, topo, result, outages, plantOutages, nameOf });

describe("single-line diagram layout", () => {
  it("draws one bay for every connected line, on its own voltage level, for every substation", () => {
    for (const s of assets.substations) {
      const m = sld(s);
      const lineBays = m.levels.flatMap((lv) => lv.bays.filter((b) => b.kind === "line").map((b) => ({ id: b.key, kv: lv.kv })));
      const connected = assets.lines.filter((l) => l.from === s.id || l.to === s.id);
      expect(lineBays.map((b) => b.id).sort()).toEqual(connected.map((l) => l.id).sort());
      for (const b of lineBays) expect(b.kv).toBe(connected.find((l) => l.id === b.id)?.kv);
    }
  });

  it("orders levels highest voltage first, two switchable transformer units between each pair", () => {
    for (const s of assets.substations) {
      const m = sld(s);
      const kvs = m.levels.map((l) => l.kv ?? 0);
      expect(kvs).toEqual([...kvs].sort((a, b) => b - a));
      expect(m.transformers.length).toBe(2 * Math.max(0, m.levels.length - 1));
      for (const t of m.transformers) expect(t.switchId).toBeTruthy();
    }
  });

  it("shows an opened transformer breaker and its partner carrying the flow", () => {
    const s = assets.substations.find((x) => x.id === "SS-PWA-CHALINZE-400") as Substation;
    const t = sld(s).transformers[0];
    const id = t?.switchId as string;
    const after = runSimulation(assets, { ...DEFAULT_INPUTS, outages: [id] }, {}, { topology: topo, control: base.control });
    const m = sld(s, after, [id]);
    const opened = m.transformers.find((x) => x.switchId === id);
    expect(opened?.closed).toBe(false);
    expect(opened?.pDownMw).toBeNull();
    const partner = m.transformers.find((x) => x.switchId !== id && x.yTop === opened?.yTop);
    expect(Math.abs(partner?.pDownMw ?? 0)).toBeGreaterThan(Math.abs(t?.pDownMw ?? 0) * 1.5);
  });

  it("draws a capacitor bank on every substation with a published peak load", () => {
    for (const s of assets.substations) {
      if (!s.peakLoadMva.value) continue;
      expect(sld(s).levels.at(-1)?.bays.some((b) => b.shunt === "capacitor"), s.id).toBe(true);
    }
  });

  it("places generators on the top level and the load on the lowest", () => {
    for (const s of assets.substations) {
      const m = sld(s);
      const gens = assets.plants.filter((p) => p.connectsTo === s.id).length;
      expect(m.levels[0]?.bays.filter((b) => b.kind === "gen").length).toBe(gens);
      expect(m.levels.at(-1)?.bays.some((b) => b.kind === "load")).toBe(true);
    }
  });

  it("shows an opened breaker and the rerun flow for a switched-out line", () => {
    const line = assets.lines.find((l) => l.from === busiest.id || l.to === busiest.id);
    expect(line).toBeDefined();
    const id = (line as { id: string }).id;
    const after = runSimulation(assets, { ...DEFAULT_INPUTS, outages: [id] });
    const bay = sld(busiest, after, [id]).levels.flatMap((l) => l.bays).find((b) => b.key === id);
    expect(bay?.closed).toBe(false);
    expect(bay?.energised).toBe(false);
    expect(bay?.pOutMw).toBeNull();
  });

  it("balances each energised substation: bay flows plus load sum to the transformer losses", () => {
    for (const s of [busiest, assets.substations.find((x) => x.id === "SS-PWA-CHALINZE-400") as Substation]) {
      const m = sld(s);
      expect(m.energised).toBe(true);
      const net = m.levels.flatMap((l) => l.bays).reduce((a, b) => a + (b.pOutMw ?? 0), 0);
      // in-site transformers lose a little power between the levels
      const inSite = new Set(topo.transformers.filter((t) => t.sub === s.id && t.lvSub === s.id).map((t) => t.id));
      const trLoss = Object.values(base.transformers)
        .filter((t) => inSite.has(t.id) && t.energised)
        .reduce((a, t) => a + t.lossMw, 0);
      expect(Math.abs(net + trLoss)).toBeLessThan(0.5);
    }
  });

  it("switches a plant out through its generator breaker", () => {
    const plant = assets.plants.find((p) => p.connectsTo && p.capacityMw.value && p.capacityMw.value > 100) as Plant;
    const on = buildPlantSld({ plant, lines: assets.lines, result: base, plantOutages: [], nameOf });
    expect(on.levels[0]?.bays[0]?.closed).toBe(true);
    expect(on.transformers[0]?.pDownMw).toBeGreaterThan(0);
    const after = runSimulation(assets, { ...DEFAULT_INPUTS, plantOutages: [plant.id] });
    expect(after.plants[plant.id]?.dispatchMw ?? 0).toBe(0);
    const off = buildPlantSld({ plant, lines: assets.lines, result: after, plantOutages: [plant.id], nameOf });
    expect(off.levels[0]?.bays[0]?.closed).toBe(false);
    expect(off.transformers[0]?.pDownMw).toBeNull();
  });
});
