import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { EChartsCoreOption } from "echarts/core";
import { Badge } from "@/components/ui/badge";
import { EChart, useChartColors } from "@/components/EChart";
import { cn, fmt } from "@/lib/utils";
import { useAssets } from "@/data/api";
import { useSim } from "@/state/sim";
import { Seg, Stat } from "@/features/simulation/LoadFlowPage";
import {
  DEFAULT_FREQ_OPTIONS,
  F0,
  FREQUENCY_ASSUMPTIONS,
  UFLS_STAGES,
  dispatchedPlants,
  simulateFrequency,
  type FrequencyResult,
} from "@/sim/frequency";
import { UF_TRIP_HZ } from "@/sim/protection";

/** JNHPP: nine 235 MW units (public project description); other plants are tripped whole. */
const UNITS: Record<string, number> = { "PP-PWA-JNHPP": 9 };

type Amount = "plant" | "unit";

export function FrequencyPage() {
  const { data: assets } = useAssets();
  const sim = useSim((s) => s.result);
  const demand = useSim((s) => s.inputs.demandPct);
  const [plantId, setPlantId] = useState("PP-PWA-JNHPP");
  const [amount, setAmount] = useState<Amount>("unit");
  const [ufls, setUfls] = useState(true);
  const [showAssumptions, setShowAssumptions] = useState(false);

  const plants = useMemo(() => (assets && sim ? dispatchedPlants(assets.plants, sim.plants) : []), [assets, sim]);
  const online = plants.filter((p) => p.dispatchMw > 0).sort((a, b) => b.dispatchMw - a.dispatchMw);
  const units = UNITS[plantId];
  const share = amount === "unit" && units ? 1 / units : 1;
  const result = useMemo(
    () => (online.length ? simulateFrequency(plants, { plant: plantId, lostShare: share }, { ...DEFAULT_FREQ_OPTIONS, ufls }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plants, plantId, share, ufls],
  );
  const ranking = useMemo(() => {
    const cases = online.flatMap((p) => [
      { p, share: 1, label: "Whole plant" },
      ...(UNITS[p.id] ? [{ p, share: 1 / UNITS[p.id]!, label: `One unit (1 of ${UNITS[p.id]})` }] : []),
    ]);
    return cases
      .map((c) => ({ ...c, r: simulateFrequency(plants, { plant: c.p.id, lostShare: c.share }, { ...DEFAULT_FREQ_OPTIONS, dtS: 0.01, ufls }) }))
      .sort((a, b) => a.r.nadirHz - b.r.nadirHz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plants, ufls]);

  const plant = plants.find((p) => p.id === plantId);

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Frequency response</h1>
        <Badge variant="simulated">Simulated</Badge>
        <Badge variant="estimated">Estimated parameters</Badge>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        What happens to system frequency when a generator trips. One aggregate swing equation for the whole grid with governor response,
        load relief and under-frequency load shedding. Dispatch comes from the{" "}
        <Link to="/load-flow" className="text-sky-700 hover:underline">
          load flow
        </Link>{" "}
        ({fmt(demand)}% demand, {fmt(result?.loadMw)} MW generation).{" "}
        <button className="text-sky-700 hover:underline" onClick={() => setShowAssumptions((v) => !v)}>
          {showAssumptions ? "Hide assumptions" : "Assumptions"}
        </button>
      </p>
      {showAssumptions && (
        <ul className="mt-2 max-w-3xl list-disc space-y-1 rounded-lg border border-slate-200 bg-white p-3 pl-7 text-xs text-slate-600">
          {FREQUENCY_ASSUMPTIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      {!sim ? (
        <p className="mt-6 text-sm text-slate-500">Waiting for the load flow…</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
            <label className="flex items-center gap-2">
              Trip
              <select
                aria-label="Plant to trip"
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={plantId}
                onChange={(e) => setPlantId(e.target.value)}
              >
                {online.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({fmt(p.dispatchMw)} MW)
                  </option>
                ))}
              </select>
            </label>
            {units && (
              <Seg<Amount>
                value={amount}
                onChange={setAmount}
                options={[
                  { v: "unit", label: `One unit (1 of ${units})` },
                  { v: "plant", label: "Whole plant" },
                ]}
              />
            )}
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={ufls} onChange={(e) => setUfls(e.target.checked)} className="accent-slate-800" />
              Under-frequency load shedding
            </label>
            {!plant?.dispatchMw && <span className="text-xs text-amber-800">This plant is not dispatched in the current load flow.</span>}
          </div>

          {result && <Results r={result} />}

          <h2 className="mt-8 text-sm font-semibold">Every single generator trip, worst first</h2>
          <p className="mt-1 text-xs text-slate-500">Same dispatch and settings, {ufls ? "with" : "without"} load shedding.</p>
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-1.5 font-medium">Plant</th>
                  <th className="px-3 py-1.5 font-medium">Event</th>
                  <th className="px-3 py-1.5 text-right font-medium">MW lost</th>
                  <th className="px-3 py-1.5 text-right font-medium">RoCoF</th>
                  <th className="px-3 py-1.5 text-right font-medium">Nadir</th>
                  <th className="px-3 py-1.5 text-right font-medium">Load shed</th>
                  <th className="px-3 py-1.5 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map(({ p, share: sh, label, r }) => (
                  <tr
                    key={p.id + sh}
                    className={cn("cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50", p.id === plantId && Math.abs(sh - share) < 1e-9 && "bg-sky-50")}
                    onClick={() => {
                      setPlantId(p.id);
                      setAmount(sh < 1 ? "unit" : "plant");
                    }}
                  >
                    <td className="px-3 py-1.5">{p.name}</td>
                    <td className="px-3 py-1.5 text-slate-600">{label}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{fmt(r.lostMw)}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{fmt(r.rocofHzS, 2)} Hz/s</td>
                    <td className="px-3 py-1.5 text-right font-mono">{fmt(r.nadirHz, 2)} Hz</td>
                    <td className="px-3 py-1.5 text-right font-mono">{fmt(r.stages.reduce((a, s) => a + s.mw, 0))} MW</td>
                    <td className="px-3 py-1.5">
                      <Outcome r={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Outcome({ r }: { r: FrequencyResult }) {
  if (r.collapse) return <span className="text-red-600">Collapse: generators trip at {UF_TRIP_HZ} Hz</span>;
  if (r.stages.length) return <span className="text-amber-700">Recovers after {r.stages.length} shedding stage{r.stages.length > 1 ? "s" : ""}</span>;
  return <span className="text-emerald-600">Recovers on governor response</span>;
}

function Results({ r }: { r: FrequencyResult }) {
  const c = useChartColors();
  const shed = r.stages.reduce((a, s) => a + s.mw, 0);
  const yMin = Math.floor(Math.min(r.nadirHz, UF_TRIP_HZ) * 2 - 1) / 2;
  const fOption = useMemo<EChartsCoreOption>(
    () => ({
      animation: false,
      grid: { left: 52, right: 120, top: 16, bottom: 36 },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => `${v.toFixed(3)} Hz`, axisPointer: { type: "line" } },
      xAxis: { type: "value", name: "s", nameLocation: "end", min: 0, max: r.t.at(-1), axisLabel: { color: c.text }, axisLine: { lineStyle: { color: c.grid } }, splitLine: { show: false } },
      yAxis: { type: "value", name: "Hz", min: yMin, max: 50.5, axisLabel: { color: c.text }, splitLine: { lineStyle: { color: c.grid } } },
      series: [
        {
          name: "Frequency",
          type: "line",
          showSymbol: false,
          lineStyle: { width: 2, color: c.series[0] },
          itemStyle: { color: c.series[0] },
          data: r.t.map((t, i) => [t, r.f[i]]),
          markLine: {
            symbol: "none",
            silent: true,
            label: { position: "end", color: c.text, fontSize: 10 },
            data: [
              { yAxis: F0, lineStyle: { color: c.muted, type: "solid", width: 1 }, label: { formatter: "50 Hz" } },
              ...UFLS_STAGES.map((s, i) => ({ yAxis: s.hz, lineStyle: { color: c.muted, type: "dashed", width: 1 }, label: { formatter: `UFLS ${i + 1} · ${s.hz} Hz` } })),
              { yAxis: UF_TRIP_HZ, lineStyle: { color: c.critical, type: "dashed", width: 1 }, label: { formatter: `Gen trip · ${UF_TRIP_HZ} Hz`, color: c.critical } },
            ],
          },
        },
      ],
    }),
    [r, c, yMin],
  );
  const pOption = useMemo<EChartsCoreOption>(
    () => ({
      animation: false,
      grid: { left: 52, right: 120, top: 36, bottom: 36 },
      legend: { top: 0, right: 120, textStyle: { color: c.text }, itemWidth: 14, itemHeight: 2 },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => `${v.toFixed(0)} MW` },
      xAxis: { type: "value", name: "s", min: 0, max: r.t.at(-1), axisLabel: { color: c.text }, axisLine: { lineStyle: { color: c.grid } }, splitLine: { show: false } },
      yAxis: { type: "value", name: "MW", axisLabel: { color: c.text }, splitLine: { lineStyle: { color: c.grid } } },
      series: [
        { name: "Governor response", type: "line", showSymbol: false, lineStyle: { width: 2, color: c.series[0] }, itemStyle: { color: c.series[0] }, data: r.t.map((t, i) => [t, r.govMw[i]]) },
        { name: "Load shed", type: "line", step: "end", showSymbol: false, lineStyle: { width: 2, color: c.series[1] }, itemStyle: { color: c.series[1] }, data: r.t.map((t, i) => [t, r.shedMw[i]]) },
      ],
    }),
    [r, c],
  );
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Generation lost" value={`${fmt(r.lostMw)} MW`} sub={`of ${fmt(r.loadMw)} MW`} />
        <Stat label="Initial RoCoF" value={`${fmt(r.rocofHzS, 2)} Hz/s`} sub={`${fmt(r.inertiaMws / 1000, 1)} GWs inertia left`} tone={r.rocofHzS < -1 ? "warn" : undefined} />
        <Stat label="Nadir" value={`${fmt(r.nadirHz, 2)} Hz`} sub={`${fmt(r.nadirS - DEFAULT_FREQ_OPTIONS.tEventS, 1)} s after the trip`} tone={r.collapse ? "bad" : r.nadirHz < UFLS_STAGES[0]!.hz ? "warn" : "good"} />
        <Stat label="Load shed" value={`${fmt(shed)} MW`} sub={`${r.stages.length} of ${UFLS_STAGES.length} stages`} tone={shed ? "warn" : undefined} />
        <Stat label="Primary reserve" value={`${fmt(r.reserveMw)} MW`} sub={r.reserveMw < r.lostMw ? "Less than the loss" : "Covers the loss"} tone={r.reserveMw < r.lostMw ? "warn" : undefined} />
        <Stat
          label={r.collapse ? "Outcome" : "Frequency after 30 s"}
          value={r.collapse ? "Collapse" : `${fmt(r.finalHz, 2)} Hz`}
          sub={r.collapse ? `Generators trip ${fmt((r.collapseS ?? 0) - DEFAULT_FREQ_OPTIONS.tEventS, 1)} s after the event` : r.settlingHz < UF_TRIP_HZ ? "Without shedding, governors could not hold it" : `Governors alone settle at ${fmt(r.settlingHz, 2)} Hz`}
          tone={r.collapse ? "bad" : undefined}
        />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <h2 className="text-sm font-semibold">System frequency</h2>
          <EChart option={fOption} height={300} ariaLabel={`System frequency after the trip: nadir ${r.nadirHz.toFixed(2)} Hz`} />
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <h2 className="text-sm font-semibold">Governor response and load shed</h2>
          <EChart option={pOption} height={300} ariaLabel="Governor response and load shed in MW over time" />
        </div>
      </div>
      {r.stages.length > 0 && (
        <p className="mt-2 text-xs text-slate-600">
          Shedding:{" "}
          {r.stages.map((s, i) => (
            <span key={i} className="mr-3 font-mono">
              {s.hz} Hz at {fmt(s.tS - DEFAULT_FREQ_OPTIONS.tEventS, 2)} s, {fmt(s.mw)} MW
            </span>
          ))}
        </p>
      )}
    </>
  );
}

