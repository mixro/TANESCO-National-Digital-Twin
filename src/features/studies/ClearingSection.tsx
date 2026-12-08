import { useMemo, useState } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EChart, useChartColors } from "@/components/EChart";
import { useAssets } from "@/data/api";
import { useNameOf } from "@/data";
import { cn, fmt } from "@/lib/utils";
import { useProtection } from "@/state/protection";
import { useSim } from "@/state/sim";
import { PROTECTION_ASSUMPTIONS, RELAY_LABEL, clearFault, type FaultLocation } from "@/sim/protection";
import type { ScResult } from "@/sim/shortcircuit";

/** Fault-clearing sequence for a fault at (or next to) one substation. */
export function ClearingSection({ sc, asset }: { sc: ScResult; asset: string }) {
  const prot = useProtection();
  const { data: assets } = useAssets();
  const nameOf = useNameOf();
  const c = useChartColors();
  const outages = useSim((s) => s.inputs.outages);
  const plantOutages = useSim((s) => s.inputs.plantOutages);
  const setInputs = useSim((s) => s.setInputs);
  const [where, setWhere] = useState<string>("bus");
  const [pct, setPct] = useState(50);
  const [busbar, setBusbar] = useState(true);
  const [pott, setPott] = useState(true);
  const [showAssumptions, setShowAssumptions] = useState(false);

  const levels = useMemo(() => sc.network.busIds.map((k, i) => ({ k, i })).filter(({ i }) => (sc.network.assetOf?.[i] ?? sc.network.busIds[i]) === asset), [sc, asset]);
  const [levelKey, setLevelKey] = useState<string | null>(null);
  const bus = levels.find((l) => l.k === levelKey) ?? levels[0];
  const lines = useMemo(
    () => (assets?.lines ?? []).filter((l) => (l.from === asset || l.to === asset) && sc.network.branches.some((b) => b.id === l.id)),
    [assets, asset, sc],
  );
  const line = lines.find((l) => l.id === where);

  const loc: FaultLocation | null = useMemo(() => {
    if (where === "bus") return bus ? { kind: "bus", bus: bus.i } : null;
    const br = sc.network.branches.find((b) => b.id === where);
    if (!br) return null;
    const aIsHere = (sc.network.assetOf?.[br.a] ?? sc.network.busIds[br.a]) === asset;
    return { kind: "line", branch: where, x: aIsHere ? pct / 100 : 1 - pct / 100 };
  }, [where, bus, pct, sc, asset]);

  const res = useMemo(() => {
    if (!prot || !loc) return null;
    try {
      return clearFault(prot.scheme, sc.network, loc, { busbarProtection: busbar, teleprotection: pott });
    } catch {
      return null;
    }
  }, [prot, loc, sc, busbar, pott]);

  const relayName = (id: string) => prot?.scheme.relays.find((r) => r.id === id);
  const option = useMemo<EChartsCoreOption | null>(() => {
    if (!res) return null;
    const rows = res.relays.slice(0, 14).reverse();
    const cats = rows.map((v) => {
      const r = relayName(v.relay);
      return r ? `${r.kind} · ${r.name}` : v.relay;
    });
    const end = (v: (typeof rows)[number]) => v.operateMs ?? v.resetMs ?? res.clearedMs ?? v.pickupMs;
    return {
      animation: false,
      grid: { left: 300, right: 24, top: 30, bottom: 30 },
      legend: { top: 0, left: 300, textStyle: { color: c.text }, data: ["Timing until it operates", "Picked up, then reset"] },
      tooltip: {
        trigger: "item",
        formatter: (p: { seriesName: string; dataIndex: number }) => {
          const v = rows[p.dataIndex]!;
          return `${cats[p.dataIndex]}<br/>Picks up ${fmt(v.pickupMs)} ms${v.zone ? `, zone ${v.zone}` : ""}<br/>${v.operateMs !== null ? `Operates at ${fmt(v.operateMs)} ms` : `Resets at ${fmt(v.resetMs)} ms`}`;
        },
      },
      xAxis: { type: "value", name: "ms", axisLabel: { color: c.text }, splitLine: { lineStyle: { color: c.grid } } },
      yAxis: { type: "category", data: cats, axisLabel: { color: c.text, fontSize: 10, width: 290, overflow: "truncate" }, axisTick: { show: false }, axisLine: { lineStyle: { color: c.grid } } },
      series: [
        { name: "offset", type: "bar", stack: "t", silent: true, itemStyle: { color: "transparent" }, data: rows.map((v) => v.pickupMs), barWidth: 10 },
        {
          name: "Timing until it operates",
          type: "bar",
          stack: "t",
          itemStyle: { color: c.series[0], borderRadius: 4 },
          data: rows.map((v) => (v.operateMs !== null ? Math.max(2, end(v) - v.pickupMs) : 0)),
        },
        {
          name: "Picked up, then reset",
          type: "bar",
          stack: "t",
          itemStyle: { color: c.muted, borderRadius: 4 },
          data: rows.map((v) => (v.operateMs === null ? Math.max(2, end(v) - v.pickupMs) : 0)),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, c]);

  const lostPlants = res?.elementsOut.filter((id) => id.startsWith("PP-")) ?? [];
  const lostBranches = res?.elementsOut.filter((id) => !id.startsWith("PP-")) ?? [];
  const apply = () =>
    setInputs({ outages: [...new Set([...outages, ...lostBranches])], plantOutages: [...new Set([...plantOutages, ...lostPlants])] });

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Fault-clearing sequence</h2>
        <Badge variant="simulated">Simulated</Badge>
        <Badge variant="estimated">Estimated relay settings</Badge>
        <button className="ml-auto text-xs text-sky-700 hover:underline" onClick={() => setShowAssumptions((v) => !v)}>
          {showAssumptions ? "Hide protection assumptions" : "Protection assumptions"}
        </button>
      </div>
      {showAssumptions && (
        <ul className="list-disc space-y-1 rounded-md border border-slate-200 p-3 pl-7 text-xs text-slate-600">
          {PROTECTION_ASSUMPTIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Fault on
          <select aria-label="Fault on" value={where} onChange={(e) => setWhere(e.target.value)} className="h-8 max-w-80 rounded-md border border-slate-300 bg-white px-2 text-sm">
            <option value="bus">the busbar at {nameOf(asset)}</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                line {l.name}
              </option>
            ))}
          </select>
        </label>
        {where === "bus" && levels.length > 1 && (
          <select aria-label="Busbar voltage" value={bus?.k} onChange={(e) => setLevelKey(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm">
            {levels.map((l) => (
              <option key={l.k} value={l.k}>
                {sc.network.busKv[l.i]?.[0] ?? "—"} kV
              </option>
            ))}
          </select>
        )}
        {line && (
          <label className="flex items-center gap-2">
            <input type="range" min={1} max={99} value={pct} onChange={(e) => setPct(Number(e.target.value))} aria-label="Distance along the line" />
            <span className="w-40 text-xs text-slate-600">
              {pct}% from {nameOf(asset)}
            </span>
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={busbar} onChange={(e) => setBusbar(e.target.checked)} className="accent-slate-800" />
          Busbar protection in service
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={pott} onChange={(e) => setPott(e.target.checked)} className="accent-slate-800" />
          Teleprotection on 220/400 kV
        </label>
      </div>

      {!res ? (
        <p className="text-sm text-slate-500">{prot ? "No fault current reaches this point in the current case." : "Building the protection scheme…"}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Initial fault current</p>
              <p className="mt-1 font-mono text-lg font-semibold">{res.initialIkKa !== null ? `${fmt(res.initialIkKa, 2)} kA` : "—"}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Cleared after</p>
              <p className={cn("mt-1 font-mono text-lg font-semibold", res.clearedMs === null ? "text-red-600" : res.clearedMs > 500 ? "text-amber-600" : "text-emerald-600")}>
                {res.clearedMs !== null ? `${fmt(res.clearedMs)} ms` : "Not cleared"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Breakers opened</p>
              <p className="mt-1 font-mono text-lg font-semibold">{res.opened.length}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Relays that picked up</p>
              <p className="mt-1 font-mono text-lg font-semibold">{res.relays.length}</p>
              <p className="text-xs text-slate-500">{res.relays.filter((r) => r.operateMs !== null).length} operated</p>
            </div>
          </div>
          {option && <EChart option={option} height={Math.max(180, Math.min(14, res.relays.length) * 26 + 70)} ariaLabel="Relay timing from pickup to operation or reset" />}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="py-1 pr-3 text-right font-medium">Time</th>
                  <th className="py-1 pr-3 font-medium">Event</th>
                  <th className="py-1 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody>
                {res.events
                  .filter((e) => e.type !== "pickup" || res.relays.find((r) => r.relay === e.relay)?.operateMs != null || e.tMs === 0)
                  .map((e, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      <td className="py-1 pr-3 text-right font-mono">{fmt(e.tMs)} ms</td>
                      <td className={cn("py-1 pr-3", (e.type === "open" || e.type === "operate") && "font-medium", e.type === "cleared" && "text-emerald-600", e.type === "not-cleared" && "text-red-600")}>
                        {{ fault: "Fault", pickup: "Pickup", operate: "Relay operates", open: "Breaker opens", reset: "Relay resets", cleared: "Cleared", "not-cleared": "Not cleared" }[e.type]}
                      </td>
                      <td className="py-1 text-slate-600">{e.text}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {res.elementsOut.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              Left out of service: {res.elementsOut.map((id) => nameOf(id)).join(", ")}.
              <Button variant="outline" className="h-7 px-2 text-xs" onClick={apply}>
                Apply these trips to the load flow
              </Button>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Relay kinds: {Object.entries(RELAY_LABEL).map(([k, v]) => `${k} ${v.replace(/ \(.+\)$/, "").toLowerCase()}`).join(" · ")}.
          </p>
        </>
      )}
    </section>
  );
}
