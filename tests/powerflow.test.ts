import { describe, expect, it } from "vitest";
import { solveAc, solveDc, type PFCase } from "../src/sim/powerflow";

// IEEE 14-bus system (MATPOWER case14). Bus order 1..14 -> index 0..13.
const B = (type: "slack" | "pv" | "pq", pd: number, qd: number, vset = 1, pg = 0, bs = 0) => ({ type, pd, qd, vset, pg, bs });
const ieee14: PFCase = {
  baseMva: 100,
  buses: [
    B("slack", 0, 0, 1.06),
    B("pv", 21.7, 12.7, 1.045, 40),
    B("pv", 94.2, 19, 1.01, 0),
    B("pq", 47.8, -3.9),
    B("pq", 7.6, 1.6),
    B("pv", 11.2, 7.5, 1.07, 0),
    B("pq", 0, 0),
    B("pv", 0, 0, 1.09, 0),
    B("pq", 29.5, 16.6, 1, 0, 19),
    B("pq", 9, 5.8),
    B("pq", 3.5, 1.8),
    B("pq", 6.1, 1.6),
    B("pq", 13.5, 5.8),
    B("pq", 14.9, 5),
  ],
  branches: (
    [
      [1, 2, 0.01938, 0.05917, 0.0528],
      [1, 5, 0.05403, 0.22304, 0.0492],
      [2, 3, 0.04699, 0.19797, 0.0438],
      [2, 4, 0.05811, 0.17632, 0.034],
      [2, 5, 0.05695, 0.17388, 0.0346],
      [3, 4, 0.06701, 0.17103, 0.0128],
      [4, 5, 0.01335, 0.04211, 0],
      [4, 7, 0, 0.20912, 0, 0.978],
      [4, 9, 0, 0.55618, 0, 0.969],
      [5, 6, 0, 0.25202, 0, 0.932],
      [6, 11, 0.09498, 0.1989, 0],
      [6, 12, 0.12291, 0.25581, 0],
      [6, 13, 0.06615, 0.13027, 0],
      [7, 8, 0, 0.17615, 0],
      [7, 9, 0, 0.11001, 0],
      [9, 10, 0.03181, 0.0845, 0],
      [9, 14, 0.12711, 0.27038, 0],
      [10, 11, 0.08205, 0.19207, 0],
      [12, 13, 0.22092, 0.19988, 0],
      [13, 14, 0.17093, 0.34802, 0],
    ] as number[][]
  ).map(([f, t, r, x, b, tap]) => ({ from: (f as number) - 1, to: (t as number) - 1, r: r as number, x: x as number, b: b as number, tap })),
};

// Published MATPOWER runpf(case14) solution (Q limits not enforced).
const VM = [1.06, 1.045, 1.01, 1.018, 1.02, 1.07, 1.062, 1.09, 1.056, 1.051, 1.057, 1.055, 1.05, 1.036];
const VA = [0, -4.98, -12.72, -10.32, -8.78, -14.22, -13.37, -13.36, -14.94, -15.1, -14.79, -15.07, -15.16, -16.04];

describe("AC Newton-Raphson on IEEE 14-bus", () => {
  const r = solveAc(ieee14);
  it("converges quickly", () => {
    expect(r.converged).toBe(true);
    expect(r.iterations).toBeLessThanOrEqual(6);
  });
  it("matches published voltage magnitudes and angles", () => {
    r.vm.forEach((v, i) => expect(Math.abs(v - (VM[i] as number)), `Vm bus ${i + 1}`).toBeLessThan(0.0015));
    r.va.forEach((a, i) => expect(Math.abs(a - (VA[i] as number)), `Va bus ${i + 1}`).toBeLessThan(0.02));
  });
  it("matches slack generation and losses", () => {
    expect(r.pg[0]).toBeCloseTo(232.39, 1);
    expect(r.lossesMw).toBeCloseTo(13.39, 1);
  });
});

describe("DC power flow", () => {
  it("solves a 3-bus hand case exactly", () => {
    const c: PFCase = {
      baseMva: 100,
      buses: [B("slack", 0, 0), B("pq", 60, 0), B("pq", 40, 0)],
      branches: [
        { from: 0, to: 1, r: 0, x: 0.1, b: 0 },
        { from: 0, to: 2, r: 0, x: 0.1, b: 0 },
        { from: 1, to: 2, r: 0, x: 0.1, b: 0 },
      ],
    };
    const r = solveDc(c);
    // By symmetry: flow 0->1 = 53.33, 0->2 = 46.67, 1->2 = -6.67
    expect(r.flows[0]?.pf).toBeCloseTo(53.333, 2);
    expect(r.flows[1]?.pf).toBeCloseTo(46.667, 2);
    expect(r.flows[2]?.pf).toBeCloseTo(-6.667, 2);
    expect(r.pg[0]).toBeCloseTo(100, 6);
  });
  it("is close to AC angles on IEEE 14-bus", () => {
    const dc = solveDc(ieee14);
    dc.va.forEach((a, i) => expect(Math.abs(a - (VA[i] as number)), `bus ${i + 1}`).toBeLessThan(2.5));
  });
});
