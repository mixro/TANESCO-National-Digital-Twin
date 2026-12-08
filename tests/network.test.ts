import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets;

describe("national grid load flow", () => {
  const ac = runSimulation(assets, DEFAULT_INPUTS);
  const dc = runSimulation(assets, { ...DEFAULT_INPUTS, method: "dc" });

  it("AC converges for the default scenario", () => {
    expect(ac.converged, ac.warnings.join("; ")).toBe(true);
    expect(ac.methodUsed).toBe("ac");
  });

  it("balances power: generation = load + losses", () => {
    expect(ac.totals.genMw - ac.totals.loadMw).toBeCloseTo(ac.totals.lossesMw, 6);
    expect(ac.totals.lossesMw).toBeGreaterThan(0);
    expect(ac.totals.lossesMw / ac.totals.loadMw).toBeLessThan(0.1);
    expect(Math.abs(dc.totals.genMw - dc.totals.loadMw)).toBeLessThan(1e-6);
  });

  it("keeps voltages in a plausible band", () => {
    // Radial 66 kV ends still sag; the far 132 kV lines in the west run high at light load (no 132 kV reactors).
    expect(ac.minVoltage?.vm).toBeGreaterThan(0.75);
    expect(ac.maxVoltage?.vm).toBeLessThan(1.15);
  });

  it("DC and AC flows agree in direction on the main 400 kV lines", () => {
    for (const id of Object.keys(ac.lines).filter((k) => k.startsWith("LN-400"))) {
      const a = ac.lines[id];
      const d = dc.lines[id];
      if (!a?.energised || !d || Math.abs(d.pFromMw) < 20) continue;
      expect(Math.sign(a.pFromMw), id).toBe(Math.sign(d.pFromMw));
    }
  });

  it("an outage that splits the grid leaves load unserved", () => {
    const radial = "LN-220-MADABA-SONGEA-1";
    const r = runSimulation(assets, { ...DEFAULT_INPUTS, outages: [radial] });
    expect(r.lines[radial]?.inService).toBe(false);
    expect(r.buses["SS-RUV-SONGEA"]?.energised).toBe(false);
    expect(r.totals.unservedMw).toBeGreaterThan(ac.totals.unservedMw);
  });

  it("keeps the energy balance when an outage leaves an island short of generation", () => {
    const r = runSimulation(assets, { ...DEFAULT_INPUTS, outages: ["LN-400-JNHPP-CHALINZE-400-1"] });
    expect(r.totals.lossesMw).toBeGreaterThan(0);
    expect(r.totals.unservedMw).toBeGreaterThan(0);
    expect(r.totals.genMw).toBeLessThanOrEqual(r.totals.capacityMw);
  });

  it("splits multi-voltage substations into one bus per level joined by transformers", () => {
    const ch = ac.buses["SS-PWA-CHALINZE-400"];
    expect(ch?.levels.map((l) => l.kv)).toEqual([400, 220, 132]);
    const trs = Object.values(ac.transformers).filter((t) => t.sub === "SS-PWA-CHALINZE-400");
    expect(trs.length).toBe(4); // two units per level pair
    for (const t of trs) expect(t.energised).toBe(true);
    // with no transformer losses beyond I²R, both units of a pair share the flow equally
    const pair = trs.filter((t) => t.hvKv === 400);
    expect(pair[0]?.sMva).toBeCloseTo(pair[1]?.sMva as number, 6);
  });

  it("automatic control keeps tap changers in range and brings load buses closer to 1 pu", () => {
    const off = runSimulation(assets, { ...DEFAULT_INPUTS, autoControl: false });
    for (const t of Object.values(ac.transformers)) {
      expect(t.tap).toBeGreaterThanOrEqual(0.9 - 1e-9);
      expect(t.tap).toBeLessThanOrEqual(1.1 + 1e-9);
    }
    const spread = (r: typeof ac) =>
      Object.values(r.buses)
        .flatMap((b) => b.levels)
        .filter((l) => l.energised && l.vm !== null)
        .reduce((s, l) => s + Math.abs((l.vm as number) - 1), 0);
    if (off.converged) expect(spread(ac)).toBeLessThan(spread(off));
  });

  it("switching out one transformer unit moves its flow onto the other", () => {
    const id = Object.values(ac.transformers).find((t) => t.sub === "SS-PWA-CHALINZE-400" && t.hvKv === 400 && t.unit === 1)?.id as string;
    const r = runSimulation(assets, { ...DEFAULT_INPUTS, outages: [id] }, {}, { control: ac.control });
    const other = id.replace(/-1$/, "-2");
    expect(r.transformers[id]?.energised).toBe(false);
    expect(r.transformers[other]?.sMva).toBeGreaterThan((ac.transformers[other]?.sMva ?? 0) * 1.5);
  });

  it("is fast enough to rerun on every toggle", () => {
    expect(ac.ms).toBeLessThan(500);
  });
});
