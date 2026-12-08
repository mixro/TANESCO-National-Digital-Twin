import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { buildTopology } from "../src/sim/topology";
import { runShortCircuit } from "../src/sim/shortcircuit";
import {
  feederFault,
  generateDistribution,
  localMva,
  mvBusVoltage,
  MV_SETPOINT,
  solveDistribution,
  solveFeeder,
  suppliesFrom,
  syntheticReliability,
  type Feeder,
} from "../src/sim/distribution";
import { DIST_STATS, REGIONS } from "../src/sim/distributionStats";
import type { Substation } from "../src/schemas/assets";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets & { substations: Substation[] };
const geo = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "substations.geojson"), "utf8")) as {
  features: { properties: { id: string }; geometry: { type: string; coordinates: [number, number] } }[];
};
const positions: Record<string, [number, number]> = {};
for (const f of geo.features) if (f.geometry.type === "Point") positions[f.properties.id] = f.geometry.coordinates;

const net = generateDistribution(assets, positions);
const topo = buildTopology(assets, positions);
const sim = runSimulation(assets, DEFAULT_INPUTS, positions, { topology: topo });
const sc = runShortCircuit(assets, DEFAULT_INPUTS, positions, topo);
const supplies = suppliesFrom(assets.substations, sim, sc);
const none = { tripped: [], fault: null };

describe("synthetic distribution network", () => {
  it("is deterministic", () => {
    const again = generateDistribution(assets, positions);
    expect(again.feeders.map((f) => f.id)).toEqual(net.feeders.map((f) => f.id));
    expect(again.feeders[5]!.sections[2]!.coords).toEqual(net.feeders[5]!.sections[2]!.coords);
  });

  it("gives every substation with a published peak at least one feeder, and Dar es Salaam 11 kV feeders", () => {
    for (const s of assets.substations) {
      if ((s.peakLoadMva.value ?? 0) > 0 && positions[s.id]) expect(net.bySub.get(s.id)?.length ?? 0).toBeGreaterThan(0);
    }
    const ilala = net.bySub.get("SS-DSM-ILALA") ?? [];
    expect(ilala.some((f) => f.kv === 11)).toBe(true);
    expect(ilala.some((f) => f.kv === 33)).toBe(true);
  });

  it("splits each substation's load fully between its feeders and shares out the national customers", () => {
    for (const [id, fs] of net.bySub) {
      const sub = assets.substations.find((s) => s.id === id)!;
      const share = fs.reduce((a, f) => a + f.subShare, 0);
      expect(share).toBeCloseTo(localMva(sub) / sub.peakLoadMva.value!, 6);
      if (sub.peakLoadMva.value! < 100) expect(share).toBeCloseTo(1, 6);
    }
    // Chalinze 400 kV's published peak looks like through-flow: only part goes on local feeders
    expect(net.bySub.get("SS-PWA-CHALINZE-400")!.reduce((a, f) => a + f.subShare, 0)).toBeLessThan(0.2);
    expect(Math.abs(net.totalCustomers - DIST_STATS.customers.value) / DIST_STATS.customers.value).toBeLessThan(0.001);
  });

  it("builds radial trees: every node has one path from the busbar", () => {
    for (const f of net.feeders) {
      expect(f.sections.length).toBe(f.nodes.length - 1);
      for (const n of f.nodes.slice(1)) {
        const p = f.paths[n.idx]!;
        expect(f.sections[p[0]!]!.from).toBe(0);
        expect(f.sections[p.at(-1)!]!.to).toBe(n.idx);
      }
    }
  });

  it("generates no feeders in Zanzibar (ZECO)", () => {
    const zeco = REGIONS.filter((r) => r.utility === "ZECO").map((r) => r.code);
    expect(net.feeders.some((f) => zeco.includes(f.region))).toBe(false);
  });
});

describe("feeder load flow", () => {
  const res = solveDistribution(net, supplies, none);

  it("balances: head power = feeder load share + losses, voltage falls along the feeder", () => {
    for (const f of net.feeders.slice(0, 40)) {
      const r = res.feeders.get(f.id)!;
      const sup = supplies.get(f.sub)!;
      if (r.state !== "on") continue;
      expect(r.pMw).toBeCloseTo(sup.loadMw * f.subShare + r.lossesKw / 1000, 3);
      for (const s of f.sections) expect(r.nodeV[s.to]!).toBeLessThanOrEqual(r.nodeV[s.from]! + 1e-9);
    }
  });

  it("keeps typical feeders within a plausible range at the default scenario", () => {
    const loads = [...res.feeders.values()].filter((r) => r.state === "on").map((r) => r.headLoadingPct);
    const median = loads.sort((a, b) => a - b)[Math.floor(loads.length / 2)]!;
    expect(median).toBeGreaterThan(15);
    expect(median).toBeLessThan(90);
  });

  it("holds the MV busbar at the setpoint inside the tap range", () => {
    expect(mvBusVoltage(1.0)).toBe(MV_SETPOINT);
    expect(mvBusVoltage(0.8)).toBeLessThan(MV_SETPOINT);
  });

  it("de-energises a tripped feeder and every feeder of a dead substation", () => {
    const f = net.feeders[0]!;
    const r = solveFeeder(f, supplies.get(f.sub), { tripped: [f.id], fault: null });
    expect(r.state).toBe("tripped");
    expect(r.customersOff).toBe(f.customers);
    const dead = solveFeeder(f, { ...supplies.get(f.sub)!, energised: false }, none);
    expect(dead.state).toBe("no-supply");
  });
});

describe("feeder faults", () => {
  const rural = net.feeders.find((f) => f.recloserAt !== null) as Feeder;
  const sup = supplies.get(rural.sub);

  it("trips the recloser for faults beyond it and the breaker otherwise", () => {
    const far = rural.sections.find((s) => s.behindRecloser)!;
    const near = rural.sections.find((s) => !s.behindRecloser)!;
    const a = feederFault(rural, far.id, sup)!;
    const b = feederFault(rural, near.id, sup)!;
    expect(a.device).toBe("recloser");
    expect(b.device).toBe("breaker");
    expect(a.customersAtTrip).toBeLessThan(b.customersAtTrip);
    expect(b.customersAtTrip).toBe(rural.customers);
    expect(a.customersAfterSwitching).toBeLessThanOrEqual(a.customersAtTrip);
  });

  it("gives lower fault current further out", () => {
    const k1 = feederFault(rural, rural.sections[0]!.id, sup)!.ikKa!;
    const k5 = feederFault(rural, rural.sections[4]!.id, sup)!.ikKa!;
    expect(k1).toBeGreaterThan(k5);
    expect(k1).toBeLessThan(20);
    expect(k5).toBeGreaterThan(0.1);
  });

  it("leaves upstream sections in service after isolating a fault", () => {
    const last = rural.sections[rural.recloserAt! + 1]!;
    const r = solveFeeder(rural, sup, { tripped: [], fault: last.id });
    expect(r.state).toBe("faulted");
    expect(r.sections[0]!.energised).toBe(true);
    expect(r.sections[last.idx]!.energised).toBe(false);
  });
});

describe("synthetic reliability", () => {
  it("is calibrated to the published national SAIFI", () => {
    const rel = syntheticReliability(net);
    let ci = 0;
    let c = 0;
    for (const [code, r] of rel.region) {
      expect(code).toBeTruthy();
      ci += r.saifi * r.customers;
      c += r.customers;
    }
    expect(ci / c).toBeCloseTo(DIST_STATS.saifi.value, 6);
    expect(rel.faultRatePerKm).toBeGreaterThan(0);
  });
});
