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
    // No capacitor banks or transformer taps are modelled, so radial ends sag.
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

  it("is fast enough to rerun on every toggle", () => {
    expect(ac.ms).toBeLessThan(500);
  });
});
