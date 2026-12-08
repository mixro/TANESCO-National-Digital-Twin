import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { runContingencies } from "../src/sim/contingency";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets;

describe("N-1 contingency screening", () => {
  const res = runContingencies(assets, DEFAULT_INPUTS);

  it("runs one case per energised line, transformer and dispatched plant", () => {
    const base = runSimulation(assets, DEFAULT_INPUTS);
    const lines = assets.lines.filter((l) => base.lines[l.id]?.energised).length;
    const trs = Object.values(base.transformers).filter((t) => t.energised).length;
    const plants = assets.plants.filter((p) => (base.plants[p.id]?.dispatchMw ?? 0) > 0).length;
    expect(trs).toBeGreaterThan(20);
    expect(res.cases.length).toBe(lines + trs + plants);
    expect(res.cases.filter((c) => c.kind === "transformer").length).toBe(trs);
    expect(Object.values(res.counts).reduce((a, b) => a + b, 0)).toBe(res.cases.length);
  });

  it("ranks cases by severity", () => {
    for (let i = 1; i < res.cases.length; i++) expect(res.cases[i - 1]?.severity).toBeGreaterThanOrEqual(res.cases[i]?.severity as number);
  });

  it("reports load lost when a radial line goes out", () => {
    // a substation fed by a single line loses its load when that line trips
    const degree = new Map<string, number>();
    for (const l of assets.lines) for (const e of [l.from, l.to]) degree.set(e, (degree.get(e) ?? 0) + 1);
    const radial = assets.lines.find((l) => {
      const end = [l.from, l.to].find((e) => degree.get(e) === 1);
      const s = assets.substations.find((x) => x.id === end);
      return s && (s.peakLoadMva.value ?? 0) > 5 && !assets.plants.some((p) => p.connectsTo === end);
    });
    expect(radial).toBeDefined();
    const c = res.cases.find((x) => x.id === radial?.id);
    expect(c?.outcome).toBe("loss-of-load");
    expect(c?.lostLoadMw).toBeGreaterThan(1);
  });

  it("does not count base-case problems as new", () => {
    for (const c of res.cases)
      for (const v of c.violations) {
        const b = res.baseViolations.find((x) => x.kind === v.kind && x.id === v.id);
        if (b && v.kind === "overload") expect(v.value - b.value).toBeGreaterThan(2);
      }
  });

  it("finishes the full scan quickly", () => {
    expect(res.ms).toBeLessThan(15000);
  });
});
