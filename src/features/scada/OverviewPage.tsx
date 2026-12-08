import { useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { EChartsCoreOption } from "echarts/core";
import { useAssets } from "@/data/api";
import { useNameOf } from "@/data";
import { useSim } from "@/state/sim";
import { useUi } from "@/state/ui";
import { history, trendWithTime, useTelemetry, useTrend } from "@/state/telemetry";
import { LIMITS, TELEMETRY_ASSUMPTIONS } from "@/sim/telemetry";
import { EChart, useChartColors } from "@/components/EChart";
import { Sparkline } from "@/components/scada/Sparkline";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { SEVERITY, timeFmt } from "@/components/scada/severity";
import { FUEL_COLORS, KV_COLORS } from "@/lib/grid";
import { loadingColor } from "@/features/simulation/loading";
import { cn, fmt } from "@/lib/utils";
import { FREQ_TEXT, freqState } from "./StatusBar";

function Panel({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white", className)}>
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-wider text-slate-600">{title}</h2>
        <div className="ml-auto text-[11px] text-slate-500">{right}</div>
      </div>
      <div className="min-h-0 flex-1 p-3">{children}</div>
    </section>
  );
}

/** Change over the last minute, from the trend buffer. */
function delta(key: string): number | null {
  const v = history.get(key).v;
  if (v.length < 61) return null;
  const a = v[v.length - 61] as number;
  const b = v[v.length - 1] as number;
  return Number.isFinite(a) && Number.isFinite(b) ? b - a : null;
}

function Tile({ label, value, unit, k, digits = 0, color, valueClass, band, note }: { label: string; value: number | null | undefined; unit: string; k?: string; digits?: number; color?: string; valueClass?: string; band?: [number, number]; note?: string }) {
  const trend = useTrend(k ?? null);
  const d = k ? delta(k) : null;
  const small = 10 ** -(digits + 1);
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <div className="flex items-end justify-between gap-2">
        <p className={cn("font-mono text-2xl font-semibold tabular text-slate-900", valueClass)}>
          {value === null || value === undefined ? "—" : fmt(value, digits)}
          <span className="ml-1 text-xs font-normal text-slate-500">{unit}</span>
        </p>
        {k && <Sparkline values={trend.slice(-120)} width={84} height={30} color={color ?? "#3b82f6"} band={band} label={`${label}, last 2 minutes`} />}
      </div>
      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
        {d !== null && (
          <>
            {d > small ? <ArrowUpRight className="size-3" /> : d < -small ? <ArrowDownRight className="size-3" /> : <ArrowRight className="size-3" />}
            <span className="font-mono tabular">
              {d >= 0 ? "+" : "−"}
              {fmt(Math.abs(d), digits + (digits ? 0 : 1))}
            </span>
            <span>in 1 min</span>
          </>
        )}
        {note && <span className="ml-auto">{note}</span>}
      </p>
    </div>
  );
}

const axisTime = (v: number) => timeFmt.format(v).slice(0, 5 + 3);

function useTrendOption(): { mw: EChartsCoreOption; hz: EChartsCoreOption } {
  const c = useChartColors();
  const at = useTelemetry((s) => s.at);
  return useMemo(() => {
    const load = trendWithTime("sys:load");
    const gen = trendWithTime("sys:gen");
    const freq = trendWithTime("sys:freq");
    const fv = freq.map((p) => p[1]).filter(Number.isFinite);
    const fMin = Math.min(49.85, ...fv);
    const fMax = Math.max(50.15, ...fv);
    const base = {
      animation: false,
      textStyle: { color: c.text, fontFamily: "inherit" },
      tooltip: {
        trigger: "axis",
        backgroundColor: c.surface,
        borderColor: c.grid,
        textStyle: { color: c.text },
        axisPointer: { type: "line", lineStyle: { color: c.muted } },
        valueFormatter: (v: number) => (typeof v === "number" ? v.toFixed(v < 100 ? 3 : 0) : String(v)),
      },
      xAxis: {
        type: "time",
        axisLine: { lineStyle: { color: c.grid } },
        axisLabel: { color: c.muted, formatter: axisTime, hideOverlap: true },
        splitLine: { show: false },
      },
    };
    const mw: EChartsCoreOption = {
      ...base,
      grid: { left: 52, right: 16, top: 30, bottom: 28 },
      legend: { top: 0, right: 0, textStyle: { color: c.text }, itemWidth: 14, itemHeight: 2, icon: "rect" },
      yAxis: { type: "value", name: "MW", scale: true, nameTextStyle: { color: c.muted, align: "right" }, axisLabel: { color: c.muted }, splitLine: { lineStyle: { color: c.grid } } },
      series: [
        { name: "Generation", type: "line", data: gen, showSymbol: false, lineStyle: { width: 2, color: c.series[0] }, itemStyle: { color: c.series[0] } },
        { name: "Demand", type: "line", data: load, showSymbol: false, lineStyle: { width: 2, color: c.series[1] }, itemStyle: { color: c.series[1] } },
      ],
    };
    const hz: EChartsCoreOption = {
      ...base,
      grid: { left: 52, right: 16, top: 16, bottom: 28 },
      yAxis: {
        type: "value",
        name: "Hz",
        min: Math.floor((fMin - 0.02) * 20) / 20,
        max: Math.ceil((fMax + 0.02) * 20) / 20,
        nameTextStyle: { color: c.muted, align: "right" },
        axisLabel: { color: c.muted, formatter: (v: number) => v.toFixed(2) },
        splitLine: { lineStyle: { color: c.grid } },
      },
      series: [
        {
          name: "Frequency",
          type: "line",
          data: freq,
          showSymbol: false,
          lineStyle: { width: 2, color: c.series[0] },
          itemStyle: { color: c.series[0] },
          markArea: { silent: true, itemStyle: { color: c.grid, opacity: 0.5 }, data: [[{ yAxis: LIMITS.fWarn[0] }, { yAxis: LIMITS.fWarn[1] }]] },
          markLine: { silent: true, symbol: "none", lineStyle: { color: c.muted, type: "dashed" }, label: { show: false }, data: [{ yAxis: 50 }] },
        },
      ],
    };
    return { mw, hz };
    // `at` changes every tick; the trend buffers are read inside
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, c]);
}

function useOpen() {
  const select = useUi((s) => s.select);
  const navigate = useNavigate();
  return (id: string) => {
    select(id, { focus: true });
    void navigate({ to: "/map", search: { asset: id } });
  };
}

export function OverviewPage() {
  const live = useTelemetry((s) => s.live);
  const paused = useTelemetry((s) => s.paused);
  const alarms = useTelemetry((s) => s.alarms);
  const setPanel = useTelemetry((s) => s.setPanel);
  const at = useTelemetry((s) => s.at);
  const inputs = useSim((s) => s.inputs);
  const { data: assets } = useAssets();
  const nameOf = useNameOf();
  const open = useOpen();
  const opts = useTrendOption();
  const r = live?.result ?? null;

  const plants = useMemo(() => {
    if (!r || !assets) return [];
    return assets.plants
      .map((p) => ({ p, mw: r.plants[p.id]?.inService ? (r.plants[p.id]?.dispatchMw ?? 0) : 0, on: !!r.plants[p.id]?.inService, cap: p.capacityMw.value ?? 0 }))
      .filter((x) => x.cap > 0 && r.plants[x.p.id])
      .sort((a, b) => b.mw - a.mw || b.cap - a.cap)
      .slice(0, 10);
  }, [r, assets]);

  const fuelMix = useMemo(() => {
    if (!r || !assets) return [];
    const m = new Map<string, number>();
    for (const p of assets.plants) {
      const x = r.plants[p.id];
      if (x?.inService) m.set(p.fuel, (m.get(p.fuel) ?? 0) + x.dispatchMw);
    }
    const tot = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return [...m.entries()].filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).map(([fuel, mw]) => ({ fuel, mw, share: mw / tot }));
  }, [r, assets]);

  const topLines = useMemo(() => {
    if (!r) return [];
    return Object.values(r.lines)
      .filter((l) => l.energised && l.loadingPct !== null)
      .sort((a, b) => (b.loadingPct ?? 0) - (a.loadingPct ?? 0))
      .slice(0, 10);
  }, [r]);

  const voltages = useMemo(() => {
    if (!r || !assets) return [];
    const out: { id: string; key: string; name: string; kv: number; vm: number | null; on: boolean }[] = [];
    for (const s of assets.substations) {
      const b = r.buses[s.id];
      if (!b?.inModel) continue;
      for (const lv of b.levels) if (lv.kv !== null && lv.kv >= 220) out.push({ id: s.id, key: lv.key, name: s.name, kv: lv.kv, vm: lv.energised ? lv.vm : null, on: lv.energised });
    }
    return out.sort((a, b) => b.kv - a.kv || a.name.localeCompare(b.name));
  }, [r, assets]);

  const fs = live ? freqState(live.frequencyHz) : "normal";
  const reserve = useMemo(() => {
    if (!r || !assets) return null;
    let cap = 0;
    for (const p of assets.plants) if (r.plants[p.id]?.inService) cap += p.capacityMw.value ?? 0;
    return cap - r.totals.genMw;
  }, [r, assets]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1500px] space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-lg font-semibold">System overview</h1>
            <p className="text-xs text-slate-500">
              National grid at {inputs.demandPct}% of published substation peaks · {inputs.method.toUpperCase()} load flow · last update{" "}
              <span className="font-mono tabular">{at ? timeFmt.format(at) : "—"}</span>
            </p>
          </div>
          <LiveBadge paused={paused} className="ml-auto" />
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Tile label="Frequency" value={live?.frequencyHz} unit="Hz" k="sys:freq" digits={3} band={[49.95, 50.05]} valueClass={cn(FREQ_TEXT[fs], fs === "critical" && "scada-blink")} />
          <Tile label="Demand" value={r?.totals.loadMw} unit="MW" k="sys:load" />
          <Tile label="Generation" value={r?.totals.genMw} unit="MW" k="sys:gen" />
          <Tile label="Losses" value={r?.totals.lossesMw} unit="MW" k="sys:loss" digits={1} note={r ? `${fmt((r.totals.lossesMw / Math.max(1, r.totals.genMw)) * 100, 1)}% of gen.` : undefined} />
          <Tile label="Net exchange" value={r ? Math.abs(r.totals.exchangeMw) : null} unit={r && r.totals.exchangeMw < -0.5 ? "MW in" : r && r.totals.exchangeMw > 0.5 ? "MW out" : "MW"} k="sys:exch" />
          <Tile label="Spinning reserve" value={reserve} unit="MW" note="online capacity − generation" />
        </div>

        <div className="grid gap-3 xl:grid-cols-3">
          <Panel title="Demand and generation" right="last 4 minutes · simulated" className="xl:col-span-2">
            <EChart option={opts.mw} height={230} ariaLabel="System demand and generation over the last minutes" />
          </Panel>
          <Panel title="System frequency" right={`normal band ${LIMITS.fWarn[0]}–${LIMITS.fWarn[1]} Hz`}>
            <EChart option={opts.hz} height={230} ariaLabel="System frequency over the last minutes" />
          </Panel>
        </div>

        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          <Panel title="Generation" right={`${fmt(r?.totals.genMw)} MW`}>
            <div className="mb-3 flex h-3 w-full gap-0.5 overflow-hidden rounded" aria-label="Generation by fuel">
              {fuelMix.map((x) => (
                <div key={x.fuel} title={`${x.fuel}: ${fmt(x.mw)} MW`} className="h-full transition-[width] duration-700" style={{ width: `${x.share * 100}%`, background: FUEL_COLORS[x.fuel] }} />
              ))}
            </div>
            <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
              {fuelMix.map((x) => (
                <span key={x.fuel} className="flex items-center gap-1">
                  <span className="size-2 rounded-sm" style={{ background: FUEL_COLORS[x.fuel] }} />
                  {x.fuel} <span className="font-mono tabular text-slate-900">{fmt(x.share * 100)}%</span>
                </span>
              ))}
            </div>
            <table className="w-full text-[12px]">
              <tbody>
                {plants.map(({ p, mw, on, cap }) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-slate-100" onClick={() => open(p.id)}>
                    <td className="py-1 pr-2">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("size-1.5 shrink-0 rounded-full", on ? "bg-emerald-500" : "bg-slate-400")} aria-label={on ? "in service" : "out of service"} />
                        <span className="truncate">{p.name}</span>
                      </span>
                    </td>
                    <td className="w-28 py-1">
                      <div className="h-1.5 w-full rounded bg-slate-100">
                        <div className="h-full rounded transition-[width] duration-700" style={{ width: `${Math.min(100, (mw / cap) * 100)}%`, background: FUEL_COLORS[p.fuel] }} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-1 pl-2 text-right font-mono tabular">{on ? fmt(mw, 1) : "off"}</td>
                    <td className="whitespace-nowrap py-1 pl-1 text-[10px] text-slate-500">/ {fmt(cap)} MW</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel title="Most loaded lines" right={<Link to="/load-flow" className="text-sky-700 hover:underline">Load flow</Link>}>
            <table className="w-full text-[12px]">
              <tbody>
                {topLines.map((l) => (
                  <tr key={l.id} className="cursor-pointer hover:bg-slate-100" onClick={() => open(l.id)}>
                    <td className="max-w-0 truncate py-1 pr-2" title={nameOf(l.id)}>
                      {nameOf(l.id)}
                    </td>
                    <td className="w-28 py-1">
                      <div className="h-1.5 w-full rounded bg-slate-100">
                        <div className="h-full rounded transition-[width] duration-700" style={{ width: `${Math.min(100, l.loadingPct ?? 0)}%`, background: loadingColor(l.loadingPct) }} />
                      </div>
                    </td>
                    <td className={cn("w-12 py-1 pl-2 text-right font-mono tabular", (l.loadingPct ?? 0) > 100 && "scada-blink font-semibold text-red-600 dark:text-red-400")}>{fmt(l.loadingPct)}%</td>
                    <td className="w-16 py-1 pl-1 text-right font-mono text-[11px] tabular text-slate-500">{fmt(Math.abs(l.pFromMw))} MW</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel
            title="Active alarms"
            right={
              <button className="text-sky-700 hover:underline" onClick={() => setPanel("alarms")}>
                View all ({alarms.length})
              </button>
            }
            className="lg:col-span-2 2xl:col-span-1"
          >
            {alarms.length ? (
              <ul className="space-y-1">
                {alarms.slice(0, 10).map((a) => {
                  const sev = SEVERITY[a.severity];
                  return (
                    <li key={a.key}>
                      <button className="flex w-full items-start gap-2 rounded px-1 py-1 text-left text-[12px] hover:bg-slate-100" onClick={() => a.element && open(a.element)}>
                        <sev.Icon className={cn("mt-0.5 size-3.5 shrink-0", sev.text, !a.acked && "scada-blink")} aria-label={sev.label} />
                        <span className="min-w-0 flex-1">{a.text}</span>
                        <span className="font-mono text-[11px] tabular text-slate-500">{timeFmt.format(a.raisedAt)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-slate-500">No active alarms.</p>
            )}
          </Panel>
        </div>

        <Panel title="Busbar voltages, 400 and 220 kV" right={`normal ${LIMITS.vWarn[0]}–${LIMITS.vWarn[1]} pu`}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5">
            {voltages.map((v) => {
              const st = v.vm === null ? "dead" : v.vm < LIMITS.vAlarm[0] || v.vm > LIMITS.vAlarm[1] ? "critical" : v.vm < LIMITS.vWarn[0] || v.vm > LIMITS.vWarn[1] ? "warning" : "normal";
              return (
                <button
                  key={v.key}
                  onClick={() => open(v.id)}
                  className={cn(
                    "flex items-center gap-2 rounded border border-slate-200 border-l-4 px-2 py-1 text-left hover:bg-slate-100",
                    st === "critical" ? "border-l-red-500" : st === "warning" ? "border-l-amber-500" : st === "dead" ? "border-l-slate-400" : "border-l-emerald-500",
                  )}
                  title={`${v.name} ${v.kv} kV`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] text-slate-700">{v.name}</span>
                    <span className="text-[10px] font-semibold" style={{ color: KV_COLORS[v.kv as 400] }}>
                      {v.kv} kV
                    </span>
                  </span>
                  <span className={cn("font-mono text-[13px] tabular", st === "critical" ? "scada-blink font-semibold text-red-600 dark:text-red-400" : st === "warning" ? "text-amber-600 dark:text-amber-400" : "text-slate-900")}>
                    {v.vm === null ? "dead" : v.vm.toFixed(3)}
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">How the live readings are simulated</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {TELEMETRY_ASSUMPTIONS.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
