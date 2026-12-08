import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { buildTopology } from "../src/sim/topology";
import { buildScNetwork } from "../src/sim/shortcircuit";
import { BUSBAR_MIN_KV, T_POTT, T_Z2, buildProtection, clearFault, siTimeMs } from "../src/sim/protection";
import { UFLS_STAGES, dispatchedPlants, simulateFrequency, F0 } from "../src/sim/frequency";
import type { Line, Plant, Substation } from "../src/schemas/assets";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets & {
  substations: Substation[];
  plants: Plant[];
  lines: Line[];
};
const topo = buildTopology(assets);
const scheme = buildProtection(topo, assets.plants);
const net = buildScNetwork(assets, DEFAULT_INPUTS, {}, topo);
const on = { busbarProtection: true, teleprotection: true };

describe("estimated protection scheme", () => {
  it("puts relays at both ends of every line, on every transformer and on busbars of 132 kV and above", () => {
    for (const l of assets.lines) {
      const rs = (scheme.byElement.get(l.id) ?? []).filter((r) => r.kind === "21" || r.kind === "51");
      if (topo.edges.some((e) => e.id === l.id)) expect(rs.length).toBe(2);
    }
    for (const t of topo.transformers) expect(scheme.byElement.get(t.id)?.map((r) => r.kind).sort()).toEqual(["51", "87T"]);
    const busbars = scheme.relays.filter((r) => r.kind === "87B");
    expect(busbars.every((r) => (r.kv ?? 0) >= BUSBAR_MIN_KV)).toBe(true);
    expect(busbars.length).toBeGreaterThan(20);
  });

  it("grades distance zones: zone 1 < line < zone 2 < zone 3", () => {
    for (const r of scheme.relays.filter((x) => x.kind === "21")) {
      const [z1, z2, z3] = r.zones!.map((z) => Math.hypot(z.reach.r, z.reach.x));
      expect(z1!).toBeLessThan(z2!);
      expect(z2!).toBeLessThanOrEqual(z3!);
    }
  });

  it("uses the IEC standard inverse curve", () => {
    // TMS 1 at 10 × pickup: 0.14 / (10^0.02 − 1) = 2.97 s
    expect(siTimeMs(10, 1, 1)).toBeCloseTo(2971, -1);
    expect(siTimeMs(1, 1, 1)).toBe(Infinity);
  });
});

describe("fault-clearing sequence", () => {
  const tagamenda220 = topo.busAt("SS-IRI-TAGAMENDA", 220)!;

  it("clears a busbar fault with busbar protection in under 100 ms", () => {
    const r = clearFault(scheme, net, { kind: "bus", bus: tagamenda220 }, on);
    expect(r.clearedMs).not.toBeNull();
    expect(r.clearedMs!).toBeLessThan(100);
    expect(r.relays.find((v) => v.relay.startsWith("RL-87B"))?.operateMs).not.toBeNull();
  });

  it("falls back to remote zone 2 and slower backup when busbar protection is out", () => {
    const r = clearFault(scheme, net, { kind: "bus", bus: tagamenda220 }, { ...on, busbarProtection: false });
    expect(r.clearedMs!).toBeGreaterThan(T_Z2);
    // relays at the faulted bus look backwards and must not trip
    const local = r.relays.filter((v) => v.relay.startsWith("RL-21-") && v.relay.endsWith("@SS-IRI-TAGAMENDA"));
    expect(local.every((v) => v.operateMs === null)).toBe(true);
  });

  it("trips both ends of a 400 kV line fault fast with teleprotection, and the far end in zone 2 without", () => {
    const line = assets.lines.find((l) => l.id === "LN-400-CHALINZE-DODOMA-1") ?? assets.lines.find((l) => l.kv === 400 && net.branches.some((b) => b.id === l.id))!;
    const withPott = clearFault(scheme, net, { kind: "line", branch: line.id, x: 0.9 }, on);
    const without = clearFault(scheme, net, { kind: "line", branch: line.id, x: 0.9 }, { ...on, teleprotection: false });
    expect(withPott.clearedMs!).toBeLessThanOrEqual(T_POTT + 60);
    expect(without.clearedMs!).toBeGreaterThan(T_Z2);
    expect(withPott.elementsOut).toEqual([line.id]);
  });
});

describe("frequency response", () => {
  const sim = runSimulation(assets, DEFAULT_INPUTS, {}, { topology: topo });
  const plants = dispatchedPlants(assets.plants, sim.plants);

  it("stays at 50 Hz with no event and balances at the start", () => {
    const r = simulateFrequency(plants, { plant: "none" }, { ufls: true, durationS: 5, dtS: 0.01, tEventS: 1 });
    expect(Math.abs(r.nadirHz - F0)).toBeLessThan(1e-9);
  });

  it("has the textbook initial RoCoF: f0 · ΔP / 2ΣHS", () => {
    const r = simulateFrequency(plants, { plant: "PP-MOR-KIDATU" }, { ufls: true, durationS: 3, dtS: 0.001, tEventS: 1 });
    expect(r.rocofHzS).toBeCloseTo((-F0 * r.lostMw) / (2 * r.inertiaMws), 2);
  });

  it("rides through a small trip on governors, and sheds load for a whole JNHPP trip", () => {
    const small = simulateFrequency(plants, { plant: "PP-PWA-JNHPP", lostShare: 1 / 9 }, { ufls: true, durationS: 30, dtS: 0.01, tEventS: 1 });
    expect(small.stages.length).toBe(0);
    expect(small.nadirHz).toBeGreaterThan(UFLS_STAGES[0]!.hz);
    const big = simulateFrequency(plants, { plant: "PP-PWA-JNHPP" }, { ufls: true, durationS: 30, dtS: 0.01, tEventS: 1 });
    expect(big.stages.length).toBeGreaterThan(0);
    const noUfls = simulateFrequency(plants, { plant: "PP-PWA-JNHPP" }, { ufls: false, durationS: 30, dtS: 0.01, tEventS: 1 });
    expect(noUfls.nadirHz).toBeLessThan(big.nadirHz);
  });
});

describe("simulated cross-border exchange", () => {
  it("adds an export at Isinya as load and keeps it out of domestic load", () => {
    const base = runSimulation(assets, DEFAULT_INPUTS, {}, { topology: topo });
    const exp = runSimulation(assets, { ...DEFAULT_INPUTS, interchange: { "XN-KEN-ISINYA": 100 } }, {}, { topology: topo });
    expect(exp.totals.exchangeMw).toBeCloseTo(100, 3);
    expect(exp.totals.loadMw).toBeCloseTo(base.totals.loadMw, 3);
    expect(exp.totals.genMw).toBeGreaterThan(base.totals.genMw + 99);
    expect(Math.abs(exp.lines["LN-400-LEMUGUR-ISINYA-1"]!.pFromMw)).toBeGreaterThan(95);
  });
});
