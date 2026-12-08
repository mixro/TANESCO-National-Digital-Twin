import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GridNode, Line, Plant, Substation } from "../src/schemas/assets";

// Run `npm run data` first; these check the generated files the app ships.
const read = (f: string) => JSON.parse(readFileSync(join(__dirname, "..", "public", "data", f), "utf8"));
const assets = read("assets.json");

describe("generated data", () => {
  it("passes the schemas", () => {
    expect(() => z.array(Substation).parse(assets.substations)).not.toThrow();
    expect(() => z.array(Line).parse(assets.lines)).not.toThrow();
    expect(() => z.array(Plant).parse(assets.plants)).not.toThrow();
    expect(() => z.array(GridNode).parse(assets.nodes)).not.toThrow();
  });

  it("matches the EWURA annex counts and totals", () => {
    expect(assets.substations).toHaveLength(72);
    expect(assets.lines).toHaveLength(85);
    const installed = assets.substations.reduce((a: number, s: Substation) => a + (s.installedMva.value ?? 0), 0);
    expect(installed).toBe(7877); // Annex 22 total row
  });

  it("has unique ids and resolvable line endpoints", () => {
    const ids = [...assets.substations, ...assets.nodes, ...assets.lines, ...assets.plants].map((a: { id: string }) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const nodeIds = new Set([...assets.substations, ...assets.nodes].map((a: { id: string }) => a.id));
    for (const l of assets.lines as Line[]) {
      expect(nodeIds.has(l.from), l.id).toBe(true);
      expect(nodeIds.has(l.to), l.id).toBe(true);
    }
  });

  it("never marks a position as surveyed and never fakes a missing one", () => {
    for (const s of assets.substations as Substation[]) expect(s.location.precision).not.toBe("surveyed");
    const fc = read("substations.geojson");
    const unknown = (assets.substations as Substation[]).filter((s) => s.location.precision === "unknown").map((s) => s.id);
    for (const f of fc.features) expect(unknown).not.toContain(f.properties.id);
  });

  it("marks every line's electrical parameters as estimated", () => {
    for (const l of assets.lines as Line[]) expect(l.params.confidence).toBe("estimated");
  });
});
