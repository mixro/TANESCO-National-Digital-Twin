import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_INPUTS, runSimulation, type SimAssets } from "../src/sim/network";
import { History, LIMITS, evaluateAlarms, frequencyHz, initTelemetry, liveResult, startTransient, stepTelemetry, trendSample } from "../src/sim/telemetry";

const assets = JSON.parse(readFileSync(join(__dirname, "..", "public", "data", "assets.json"), "utf8")) as SimAssets;
const base = runSimulation(assets, DEFAULT_INPUTS);
const name = (id: string) => id;

describe("simulated telemetry", () => {
  it("is deterministic for a seed", () => {
    const a = initTelemetry(7);
    const b = initTelemetry(7);
    for (let i = 0; i < 50; i++) {
      stepTelemetry(a);
      stepTelemetry(b);
    }
    expect(liveResult(base, a).result.totals.loadMw).toBe(liveResult(base, b).result.totals.loadMw);
    expect(frequencyHz(a)).toBe(frequencyHz(b));
  });

  it("fluctuates a little around the load flow and leaves the base result untouched", () => {
    const s = initTelemetry(3);
    const before = JSON.stringify(base.totals);
    const loads: number[] = [];
    const freqs: number[] = [];
    for (let i = 0; i < 900; i++) {
      stepTelemetry(s);
      const live = liveResult(base, s);
      loads.push(live.result.totals.loadMw / base.totals.loadMw);
      freqs.push(live.frequencyHz);
      const g = live.result.totals;
      expect(g.genMw).toBeCloseTo(g.loadMw + g.lossesMw + g.exchangeMw, 6);
    }
    expect(JSON.stringify(base.totals)).toBe(before);
    expect(Math.max(...loads)).toBeLessThan(1.06);
    expect(Math.min(...loads)).toBeGreaterThan(0.94);
    expect(Math.max(...loads) - Math.min(...loads)).toBeGreaterThan(0.005); // it does move
    expect(Math.max(...freqs)).toBeLessThan(50.12);
    expect(Math.min(...freqs)).toBeGreaterThan(49.88);
    // consecutive samples change smoothly
    for (let i = 1; i < loads.length; i++) expect(Math.abs((loads[i] as number) - (loads[i - 1] as number))).toBeLessThan(0.01);
  });

  it("replays a frequency transient and then restores 50 Hz", () => {
    const s = initTelemetry(5);
    startTransient(s, [0, 1, 2, 10], [50, 49.4, 49.6, 49.8]);
    stepTelemetry(s);
    expect(frequencyHz(s)).toBeLessThan(49.6);
    for (let i = 0; i < 10; i++) stepTelemetry(s);
    expect(s.transient).toBeNull();
    expect(s.agcHz).toBeLessThan(-0.1);
    for (let i = 0; i < 300; i++) stepTelemetry(s);
    expect(Math.abs(s.agcHz)).toBeLessThan(0.002);
  });

  it("raises alarms with hysteresis", () => {
    const s = initTelemetry(1);
    const live = liveResult(base, s);
    const lineId = Object.keys(live.result.lines).find((id) => live.result.lines[id]!.loadingPct !== null && live.result.lines[id]!.energised)!;
    const at = (pct: number) => ({ ...live, result: { ...live.result, lines: { [lineId]: { ...live.result.lines[lineId]!, loadingPct: pct } }, buses: {}, transformers: {} }, frequencyHz: 50 });
    const keys = (pct: number, active: string[] = []) => evaluateAlarms(at(pct), name, new Set(active)).map((a) => a.key);
    expect(keys(101)).toContain(`ld:${lineId}:alarm`);
    expect(keys(LIMITS.loadingAlarm - 1, [`ld:${lineId}:alarm`])).toContain(`ld:${lineId}:alarm`);
    expect(keys(LIMITS.loadingAlarm - 1)).toContain(`ld:${lineId}:warn`);
    expect(keys(80)).toEqual([]);
    const f = (hz: number, active: string[] = []) => evaluateAlarms({ ...at(10), frequencyHz: hz }, name, new Set(active)).map((a) => a.key);
    expect(f(49.75)).toEqual(["freq:warn"]);
    expect(f(49.4)).toEqual(["freq:alarm"]);
    expect(f(49.81, ["freq:warn"])).toEqual(["freq:warn"]);
    expect(f(49.83, ["freq:warn"])).toEqual([]);
  });

  it("keeps trends in a ring buffer, oldest first", () => {
    const h = new History(3);
    for (let i = 1; i <= 5; i++) h.push(i, { a: i * 10, ...(i === 5 ? {} : { b: i }) });
    expect(h.get("a")).toEqual({ t: [3, 4, 5], v: [30, 40, 50] });
    expect(h.get("b").v.slice(0, 2)).toEqual([3, 4]);
    expect(Number.isNaN(h.get("b").v[2])).toBe(true);
    const sample = trendSample(liveResult(base, initTelemetry(2)));
    expect(sample["sys:freq"]).toBeGreaterThan(49.5);
    expect(Object.keys(sample).length).toBeGreaterThan(100);
  });
});
