import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BASE_MVA, DEFAULT_INPUTS, type SimAssets } from "../src/sim/network";
import { faultAt, faultLevels, runShortCircuit, type ScNetwork } from "../src/sim/shortcircuit";

type Fixture = {
  kv: number;
  c: number;
  lines: { a: number; b: number; km: number; r: number; x: number }[];
  extGrids: { bus: number; skMva: number; rx: number }[];
  gen: { bus: number; sn_mva: number; xdss_pu: number; rdss_ohm: number; cos_phi: number };
  ikss_ka: number[];
  ip_ka: number[];
};
const fx = JSON.parse(readFileSync(join(__dirname, "fixtures", "sc-pandapower.json"), "utf8")) as Fixture;

function fixtureNetwork(): ScNetwork {
  const zb = (fx.kv * fx.kv) / BASE_MVA;
  const n = 1 + Math.max(...fx.lines.flatMap((l) => [l.a, l.b]));
  const ext = fx.extGrids.map((e, i) => {
    const z = (fx.c * fx.kv * fx.kv) / e.skMva / zb;
    const x = z / Math.sqrt(1 + e.rx * e.rx);
    return { id: `EXT${i}`, bus: e.bus, r: e.rx * x, x };
  });
  const g = fx.gen;
  const kg = fx.c / (1 + g.xdss_pu * Math.sqrt(1 - g.cos_phi ** 2));
  const gen = { id: "G", bus: g.bus, r: (kg * g.rdss_ohm) / zb, x: (kg * g.xdss_pu * BASE_MVA) / g.sn_mva };
  return {
    busIds: Array.from({ length: n }, (_, i) => `B${i}`),
    busKv: Array.from({ length: n }, () => [fx.kv]),
    branches: fx.lines.map((l, i) => ({ id: `L${i}`, a: l.a, b: l.b, r: (l.r * l.km) / zb, x: (l.x * l.km) / zb, kv: fx.kv })),
    sources: [...ext, gen],
  };
}

describe("short-circuit engine", () => {
  it("matches a hand calculation on a radial two-bus case", () => {
    // source 0.2 pu reactive, line 0.1 pu: I"k at the far end = c / 0.3 pu
    const net: ScNetwork = {
      busIds: ["A", "B"],
      busKv: [[220], [220]],
      branches: [{ id: "L", a: 0, b: 1, r: 0, x: 0.1, kv: 220 }],
      sources: [{ id: "G", bus: 0, r: 0, x: 0.2 }],
    };
    const r = faultLevels(net, 1.1);
    expect(r.buses.B?.skMva).toBeCloseTo((1.1 / 0.3) * BASE_MVA, 6);
    expect(r.buses.A?.skMva).toBeCloseTo((1.1 / 0.2) * BASE_MVA, 6);
    expect(r.buses.B?.ikKa[0]?.ka).toBeCloseTo(((1.1 / 0.3) * BASE_MVA) / (Math.sqrt(3) * 220), 6);
  });

  it("matches pandapower 3.5.6 (IEC 60909, method B) on a meshed 6-bus network", () => {
    const r = faultLevels(fixtureNetwork(), fx.c);
    fx.ikss_ka.forEach((ref, i) => expect(r.buses[`B${i}`]?.ikKa[0]?.ka).toBeCloseTo(ref, 3));
    fx.ip_ka.forEach((ref, i) => expect(r.buses[`B${i}`]?.ipKa).toBeCloseTo(ref, 2));
  });

  it("splits the fault current between branches and sources consistently (KCL at the fault)", () => {
    const sc = faultLevels(fixtureNetwork(), fx.c);
    const f = faultAt(sc, "B2");
    expect(f).not.toBeNull();
    const ik = sc.buses.B2?.ikKa[0]?.ka as number;
    // all branch currents into B2 plus sources at B2 add (as phasors) to I"k; with similar angles the magnitudes sum to about I"k
    const into = (f?.branches ?? []).filter((b) => b.to === "B2").reduce((a, b) => a + b.ka, 0);
    expect(into).toBeGreaterThan(ik * 0.97);
    expect(into).toBeLessThan(ik * 1.03);
    const vFault = f?.voltages.find((v) => v.id === "B2")?.vm as number;
    expect(vFault).toBeLessThan(1e-9);
    for (const v of f?.voltages ?? []) expect(v.vm).toBeLessThanOrEqual(1.0001);
  });

  it("gives plausible fault levels on the national model", () => {
    const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets;
    const sc = runShortCircuit(assets, DEFAULT_INPUTS);
    const fed = Object.values(sc.buses).filter((b) => b.hasSource);
    expect(fed.length).toBeGreaterThan(50);
    // EHV fault levels in a grid of this size are a few hundred to a few thousand MVA
    expect(sc.maxSk?.mva).toBeGreaterThan(1000);
    expect(sc.maxSk?.mva).toBeLessThan(40000);
    for (const b of fed) expect(b.skMva).toBeGreaterThan(10);
    // transformer impedance makes each level of a multi-voltage substation its own fault level
    const ch = sc.buses["SS-PWA-CHALINZE-400"];
    expect(ch?.levels?.map((l) => l.kv)).toEqual([400, 220, 132]);
    const mva = ch?.levels?.map((l) => l.skMva) ?? [];
    expect(new Set(mva.map((x) => Math.round(x))).size).toBe(3);
    // switching out every plant leaves no source
    const none = runShortCircuit(assets, { outages: [], plantOutages: assets.plants.map((p) => p.id) });
    expect(Object.values(none.buses).every((b) => !b.hasSource)).toBe(true);
  });
});
