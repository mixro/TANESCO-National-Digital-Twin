import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { buildTopology } from "../src/sim/topology";
import { buildScNetwork } from "../src/sim/shortcircuit";
import { buildProtection, clearFault } from "../src/sim/protection";
import { SCENARIOS, type LabAction } from "../src/sim/lab";
import { INTERCONNECTIONS } from "../src/sim/interconnections";
import type { Plant } from "../src/schemas/assets";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets & { plants: Plant[] };
const topo = buildTopology(assets);
const ids = new Set<string>([...assets.lines, ...assets.plants, ...assets.substations, ...assets.nodes].map((a) => a.id));
const trIds = new Set(topo.transformers.map((t) => t.id));

describe("simulation lab", () => {
  it("every predefined scenario refers to assets that exist", () => {
    const check = (a: LabAction) => {
      switch (a.kind) {
        case "tripLine":
        case "restoreLine":
        case "tripPlant":
        case "restorePlant":
          return ids.has(a.id);
        case "tripTransformer":
          return trIds.has(a.id);
        case "busFault":
          return ids.has(a.asset);
        case "lineFault":
          return ids.has(a.line);
        case "exchange":
          return ids.has(a.point);
        case "interconnectorTrip":
          return ids.has(a.point) && ids.has(a.line) && INTERCONNECTIONS.some((ic) => ic.model?.point === a.point);
        default:
          return true;
      }
    };
    for (const sc of SCENARIOS) {
      expect(sc.steps.length).toBeGreaterThan(0);
      for (const st of sc.steps) expect(check(st.action), `${sc.id}: ${JSON.stringify(st.action)}`).toBe(true);
      const times = sc.steps.map((s) => s.atS);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
    }
  });

  it("a drought derate cuts hydro output and shifts load to other plants", () => {
    const base = runSimulation(assets, DEFAULT_INPUTS);
    const dry = runSimulation(assets, { ...DEFAULT_INPUTS, fuelDerate: { Hydro: 0.45 } });
    const hydro = (r: typeof base) => assets.plants.filter((p) => p.fuel === "Hydro").reduce((a, p) => a + (r.plants[p.id]?.dispatchMw ?? 0), 0);
    const gas = (r: typeof base) => assets.plants.filter((p) => p.fuel === "Gas").reduce((a, p) => a + (r.plants[p.id]?.dispatchMw ?? 0), 0);
    expect(hydro(dry)).toBeLessThan(hydro(base));
    expect(gas(dry)).toBeGreaterThan(gas(base));
    for (const p of assets.plants.filter((p) => p.fuel === "Hydro" && p.capacityMw.value))
      expect(dry.plants[p.id]!.dispatchMw).toBeLessThanOrEqual(p.capacityMw.value! * 0.45 * 1.01 + 1);
  });

  it("the Tagamenda 220 kV busbar fault scenario opens elements that the load flow then loses", () => {
    const scheme = buildProtection(topo, assets.plants);
    const net = buildScNetwork(assets, DEFAULT_INPUTS, {}, topo);
    const i = net.busIds.findIndex((_, k) => (net.assetOf?.[k] ?? net.busIds[k]) === "SS-IRI-TAGAMENDA" && net.busKv[k]?.[0] === 220);
    expect(i).toBeGreaterThanOrEqual(0);
    const res = clearFault(scheme, net, { kind: "bus", bus: i }, { busbarProtection: true, teleprotection: true });
    expect(res.clearedMs).not.toBeNull();
    expect(res.elementsOut.length).toBeGreaterThan(2);
    const after = runSimulation(assets, { ...DEFAULT_INPUTS, outages: res.elementsOut.filter((x) => !x.startsWith("PP-")) });
    for (const id of res.elementsOut.filter((x) => assets.lines.some((l) => l.id === x))) expect(after.lines[id]!.inService).toBe(false);
  });
});
