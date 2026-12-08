import { useMemo, useState, type ReactNode } from "react";
import { Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/data/api";
import { useNameOf } from "@/data";
import { Inspector } from "@/features/inspector/Inspector";
import { ConfidenceBadge } from "@/features/inspector/ConfidenceBadge";
import { ASSUMPTIONS, SCENARIOS } from "@/sim/network";
import { useSim } from "@/state/sim";
import { useUi } from "@/state/ui";
import { KV_COLORS } from "@/lib/grid";
import { cn, fmt } from "@/lib/utils";
import { loadingColor } from "./loading";

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bad" | "warn" | "good" }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p
        className={cn(
          "mt-1 font-mono text-lg font-semibold",
          tone === "bad" && "text-red-600",
          tone === "warn" && "text-amber-600",
          tone === "good" && "text-emerald-600",
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          onClick={() => onChange(o.v)}
          className={cn("rounded-md px-3 py-1 text-sm text-slate-600", value === o.v && "bg-white font-medium text-slate-900 shadow-sm")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function LoadFlowPage() {
  const { inputs, result, status, error, setInputs, toggleOutage, togglePlant, clearOutages } = useSim();
  const { data: assets } = useAssets();
  const select = useUi((s) => s.select);
  const selectedId = useUi((s) => s.selectedId);
  const [tab, setTab] = useState<"lines" | "transformers" | "buses" | "shunts" | "plants">("lines");
  const [kvFilter, setKvFilter] = useState<string>("");

  const scenario = SCENARIOS.find((s) => s.demandPct === inputs.demandPct);
  const lines = useMemo(() => {
    if (!assets || !result) return [];
    return assets.lines
      .filter((l) => !kvFilter || String(l.kv) === kvFilter)
      .map((l) => ({ l, r: result.lines[l.id] }))
      .sort((a, b) => (b.r?.loadingPct ?? -1) - (a.r?.loadingPct ?? -1));
  }, [assets, result, kvFilter]);

  const t = result?.totals;
  const nameOf = useNameOf();

  return (
    <div className="flex min-w-0 flex-1">
      <div className="min-w-0 flex-1 space-y-5 overflow-y-auto p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold">Load flow</h1>
              <ConfidenceBadge level="simulated" />
              {status === "running" && <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Running" />}
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              A steady-state power flow of the transmission model, solved in your browser. Results are <strong>Simulated</strong> from published loads and
              line lengths plus <strong>Estimated</strong> impedances and dispatch. They show how the network could behave, not TANESCO measurements.
            </p>
          </div>
        </header>

        {/* controls */}
        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-sm text-slate-500">Scenario</span>
            {SCENARIOS.map((s) => (
              <Button
                key={s.id}
                variant={inputs.demandPct === s.demandPct ? "default" : "outline"}
                onClick={() => setInputs({ demandPct: s.demandPct })}
                title={s.note}
              >
                {s.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="demand" className="w-28 text-sm text-slate-500">
              Demand level
            </label>
            <input
              id="demand"
              type="range"
              min={20}
              max={110}
              step={1}
              value={inputs.demandPct}
              onChange={(e) => setInputs({ demandPct: Number(e.target.value) })}
              className="w-72 accent-sky-600"
            />
            <span className="font-mono text-sm">{inputs.demandPct}% of summed substation peaks</span>
            <ConfidenceBadge level="estimated" />
          </div>
          {scenario && <p className="pl-[7.75rem] text-xs text-slate-500">{scenario.note}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-28 text-sm text-slate-500">Method</span>
            <Seg
              value={inputs.method}
              options={[
                { v: "ac", label: "AC (Newton-Raphson)" },
                { v: "dc", label: "DC (fast, lossless)" },
              ]}
              onChange={(v) => setInputs({ method: v })}
            />
            <label className="ml-4 flex items-center gap-2 text-sm text-slate-500">
              Load power factor
              <input
                type="number"
                min={0.8}
                max={1}
                step={0.01}
                value={inputs.powerFactor}
                onChange={(e) => setInputs({ powerFactor: Number(e.target.value) })}
                className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-slate-900"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-500">
              Generator voltage (pu)
              <input
                type="number"
                min={0.95}
                max={1.08}
                step={0.01}
                value={inputs.genVoltage}
                onChange={(e) => setInputs({ genVoltage: Number(e.target.value) })}
                className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-slate-900"
              />
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-500" title="Tap changers and capacitor/reactor switching (AC only)">
              <input
                type="checkbox"
                checked={inputs.autoControl}
                onChange={(e) => setInputs({ autoControl: e.target.checked })}
                className="accent-sky-600"
              />
              Automatic voltage control
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-28 text-sm text-slate-500">Outages</span>
            {inputs.outages.length + inputs.plantOutages.length === 0 ? (
              <span className="text-sm text-slate-500">
                None. Untick a line below, use the inspector, or open a breaker on a single-line diagram.
              </span>
            ) : (
              <>
                {inputs.outages.map((id) => (
                  <button
                    key={id}
                    onClick={() => toggleOutage(id)}
                    className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs hover:bg-slate-200"
                    title="Restore"
                  >
                    {nameOf(id)} ×
                  </button>
                ))}
                {inputs.plantOutages.map((id) => (
                  <button
                    key={id}
                    onClick={() => togglePlant(id)}
                    className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs hover:bg-slate-200"
                    title="Return plant to service"
                  >
                    {nameOf(id)} (plant) ×
                  </button>
                ))}
                <Button variant="ghost" onClick={clearOutages}>
                  <RotateCcw className="size-3.5" /> Restore all
                </Button>
              </>
            )}
          </div>
        </section>

        {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Solver error: {error}</p>}

        {result && t && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Load served" value={`${fmt(t.loadMw)} MW`} sub={`${fmt(result.inputs.demandPct)}% demand`} />
              <Stat label="Generation" value={`${fmt(t.genMw)} MW`} sub={`of ${fmt(t.capacityMw)} MW modelled`} />
              <Stat
                label="Losses"
                value={`${fmt(t.lossesMw)} MW`}
                sub={result.methodUsed === "dc" ? "DC is lossless" : `${fmt((t.lossesMw / Math.max(1, t.genMw)) * 100, 1)}% of generation`}
              />
              <Stat
                label="Highest loading"
                value={result.maxLoading ? `${fmt(result.maxLoading.pct)}%` : "—"}
                sub={result.maxLoading ? nameOf(result.maxLoading.id) : undefined}
                tone={result.maxLoading && result.maxLoading.pct > 100 ? "bad" : result.maxLoading && result.maxLoading.pct > 80 ? "warn" : "good"}
              />
              <Stat
                label="Overloaded lines"
                value={result.overloaded}
                tone={result.overloaded ? "bad" : "good"}
                sub={`above 100% of rating · ${result.overloadedTransformers} transformer${result.overloadedTransformers === 1 ? "" : "s"}`}
              />
              <Stat
                label="Voltage range"
                value={result.minVoltage && result.maxVoltage ? `${fmt(result.minVoltage.vm, 2)}–${fmt(result.maxVoltage.vm, 2)}` : "—"}
                sub={result.minVoltage ? `lowest at ${nameOf(result.minVoltage.id)}${result.minVoltage.kv ? ` ${result.minVoltage.kv} kV` : ""}` : "pu"}
                tone={result.minVoltage && (result.minVoltage.vm < 0.9 || (result.maxVoltage?.vm ?? 1) > 1.1) ? "warn" : "good"}
              />
              <Stat label="Unserved load" value={`${fmt(t.unservedMw)} MW`} tone={t.unservedMw > 0.5 ? "bad" : "good"} sub="cut off by outages" />
              <Stat
                label="Solve"
                value={`${fmt(result.ms, 0)} ms`}
                sub={`${result.methodUsed.toUpperCase()} · ${result.iterations} it · ${result.islands} island${result.islands === 1 ? "" : "s"}`}
              />
            </section>

            {result.warnings.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm text-amber-900">
                {result.warnings.map((w) => (
                  <li key={w} className="flex gap-2">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {w}
                  </li>
                ))}
              </ul>
            )}
            {t.outsideModelMw > 0 && (
              <p className="text-xs text-slate-500">
                {fmt(t.outsideModelMw)} MW of load sits at substations that no listed line reaches (for example Mabuki, Same, Sumbawanga). They are
                fed by lines EWURA does not list, so they are left out of the flow rather than counted as unserved.
              </p>
            )}

            <section>
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <Seg
                  value={tab}
                  options={[
                    { v: "lines", label: "Lines" },
                    { v: "buses", label: "Substation voltages" },
                    { v: "transformers", label: "Transformers" },
                    { v: "shunts", label: "Compensation" },
                    { v: "plants", label: "Dispatch" },
                  ]}
                  onChange={setTab}
                />
                {tab === "lines" && (
                  <select
                    aria-label="Voltage"
                    value={kvFilter}
                    onChange={(e) => setKvFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  >
                    <option value="">All voltages</option>
                    {["400", "220", "132", "66"].map((k) => (
                      <option key={k} value={k}>
                        {k} kV
                      </option>
                    ))}
                  </select>
                )}
                <span className="ml-auto text-xs text-slate-500">Click a row to inspect it.</span>
              </div>

              <div className="overflow-auto rounded-lg border border-slate-200 bg-white">
                {tab === "lines" && (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">In service</th>
                        <th className="px-3 py-2">Line</th>
                        <th className="px-3 py-2">kV</th>
                        <th className="px-3 py-2 text-right">Flow MW</th>
                        <th className="px-3 py-2">Direction</th>
                        <th className="px-3 py-2 text-right">MVA</th>
                        <th className="px-3 py-2 text-right">Rating MW</th>
                        <th className="px-3 py-2">Loading</th>
                        <th className="px-3 py-2 text-right">Losses MW</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map(({ l, r }) => {
                        const fwd = (r?.pFromMw ?? 0) >= 0;
                        const pct = r?.loadingPct ?? null;
                        return (
                          <tr
                            key={l.id}
                            onClick={() => select(l.id, { focus: true })}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === l.id && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={`${l.name} in service`}
                                checked={!inputs.outages.includes(l.id)}
                                onChange={() => toggleOutage(l.id)}
                                className="accent-sky-600"
                              />
                            </td>
                            <td className="px-3 py-1.5">{l.name}</td>
                            <td className="whitespace-nowrap px-3 py-1.5">
                              <span className="inline-block size-2.5 rounded-full" style={{ background: KV_COLORS[l.kv] }} /> {l.kv}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{r?.energised ? fmt(Math.abs(r.pFromMw), 1) : "—"}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-500">
                              {!r?.inService ? (
                                <Badge variant="unknown">Out of service</Badge>
                              ) : !r.energised ? (
                                <Badge variant="unknown">De-energised</Badge>
                              ) : (
                                `→ ${nameOf(fwd ? l.to : l.from)}`
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{r?.energised ? fmt(r.sMva, 1) : "—"}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{fmt(l.capacityMw.value, 0)}</td>
                            <td className="px-3 py-1.5">
                              {pct === null || !r?.energised ? (
                                "—"
                              ) : (
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-20 overflow-hidden rounded bg-slate-100">
                                    <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, background: loadingColor(pct) }} />
                                  </div>
                                  <span className={cn("font-mono text-xs", pct > 100 && "font-semibold text-red-600")}>{fmt(pct)}%</span>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{r?.energised ? fmt(r.lossMw, 2) : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {tab === "buses" && assets && (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Substation</th>
                        <th className="px-3 py-2 text-right">Voltage pu</th>
                        <th className="px-3 py-2 text-right">Angle °</th>
                        <th className="px-3 py-2 text-right">Load MW</th>
                        <th className="px-3 py-2 text-right">Generation MW</th>
                        <th className="px-3 py-2">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...assets.substations, ...assets.nodes]
                        .flatMap((a) => {
                          const b = result.buses[a.id];
                          return (b?.levels ?? []).map((lv, k) => ({ a, b, lv, k }));
                        })
                        .sort((x, y) => (x.lv.vm ?? 9) - (y.lv.vm ?? 9))
                        .map(({ a, b, lv, k }) => (
                          <tr
                            key={lv.key}
                            onClick={() => select(a.id, { focus: true })}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === a.id && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5">
                              {a.name}
                              {lv.kv && <span className="ml-1.5 text-xs text-slate-500">{lv.kv} kV</span>}
                            </td>
                            <td
                              className={cn(
                                "px-3 py-1.5 text-right font-mono",
                                lv.vm !== null && (lv.vm < 0.9 || lv.vm > 1.1) && "font-semibold text-amber-600",
                              )}
                            >
                              {lv.vm != null ? fmt(lv.vm, 3) : "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{lv.vaDeg != null ? fmt(lv.vaDeg, 1) : "—"}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{k === (b?.levels.length ?? 1) - 1 ? fmt(b?.loadMw, 1) : ""}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{k === 0 && b?.genMw ? fmt(b.genMw, 1) : ""}</td>
                            <td className="px-3 py-1.5 text-xs">
                              {lv.energised ? "Energised" : b?.inModel ? <Badge variant="unknown">De-energised</Badge> : <span className="text-slate-400">No listed line</span>}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                {tab === "transformers" && (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">In service</th>
                        <th className="px-3 py-2">Transformer</th>
                        <th className="px-3 py-2 text-right">Rating MVA</th>
                        <th className="px-3 py-2 text-right">Flow MW</th>
                        <th className="px-3 py-2 text-right">MVA</th>
                        <th className="px-3 py-2">Loading</th>
                        <th className="px-3 py-2 text-right">Tap</th>
                        <th className="px-3 py-2 text-right">Losses MW</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(result.transformers)
                        .sort((a, b) => (b.loadingPct ?? -1) - (a.loadingPct ?? -1))
                        .map((t) => (
                          <tr
                            key={t.id}
                            onClick={() => select(t.sub, { focus: true })}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === t.sub && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={`${t.name} in service`}
                                checked={t.inService}
                                onChange={() => toggleOutage(t.id)}
                                className="accent-sky-600"
                              />
                            </td>
                            <td className="px-3 py-1.5">{t.name}</td>
                            <td className="px-3 py-1.5 text-right font-mono">
                              {fmt(t.ratingMva, 0)} <Badge variant="estimated">Est.</Badge>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{t.energised ? `${t.pHvMw >= 0 ? "▼" : "▲"} ${fmt(Math.abs(t.pHvMw), 1)}` : "—"}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{t.energised ? fmt(t.sMva, 1) : "—"}</td>
                            <td className="px-3 py-1.5">
                              {t.loadingPct === null ? (
                                <Badge variant="unknown">{t.inService ? "De-energised" : "Out of service"}</Badge>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-20 overflow-hidden rounded bg-slate-100">
                                    <div className="h-full" style={{ width: `${Math.min(100, t.loadingPct)}%`, background: loadingColor(t.loadingPct) }} />
                                  </div>
                                  <span className={cn("font-mono text-xs", t.loadingPct > 100 && "font-semibold text-red-600")}>{fmt(t.loadingPct)}%</span>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono text-xs">{fmt(t.tap, 4)}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{t.energised ? fmt(t.lossMw, 2) : "—"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                {tab === "shunts" && (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">In service</th>
                        <th className="px-3 py-2">Element</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2 text-right">Rated MVAr</th>
                        <th className="px-3 py-2 text-right">Steps on</th>
                        <th className="px-3 py-2 text-right">MVAr now</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(result.shunts)
                        .sort((a, b) => Math.abs(b.mvar) - Math.abs(a.mvar))
                        .map((sh) => (
                          <tr
                            key={sh.id}
                            onClick={() => select(sh.sub, { focus: true })}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === sh.sub && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                              <input type="checkbox" aria-label={`${sh.name} in service`} checked={sh.inService} onChange={() => toggleOutage(sh.id)} className="accent-sky-600" />
                            </td>
                            <td className="px-3 py-1.5">{sh.name}</td>
                            <td className="px-3 py-1.5 text-xs">
                              {sh.kind === "capacitor" ? "Capacitor bank" : "Line reactors"} <Badge variant="estimated">Est.</Badge>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{fmt(sh.ratedMvar, 1)}</td>
                            <td className="px-3 py-1.5 text-right font-mono">
                              {sh.stepsOn}/{sh.steps}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{sh.energised ? fmt(sh.mvar, 1) : "—"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                {tab === "plants" && assets && (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Plant</th>
                        <th className="px-3 py-2">Fuel</th>
                        <th className="px-3 py-2 text-right">Capacity MW</th>
                        <th className="px-3 py-2 text-right">Dispatch MW</th>
                        <th className="px-3 py-2">Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets.plants.map((p) => {
                        const r = result.plants[p.id];
                        return (
                          <tr
                            key={p.id}
                            onClick={() => select(p.id, { focus: true })}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === p.id && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5">{p.name}</td>
                            <td className="px-3 py-1.5">{p.fuel}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{fmt(p.capacityMw.value, 1)}</td>
                            <td className="px-3 py-1.5 text-right font-mono">{fmt(r?.dispatchMw, 1)}</td>
                            <td className="px-3 py-1.5 text-xs">{r?.isSlack ? <Badge variant="simulated">Slack (balances losses)</Badge> : "Proportional share"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </>
        )}

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            Modelling assumptions <ConfidenceBadge level="estimated" />
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            {ASSUMPTIONS.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            The solver is checked against the IEEE 14-bus test case (voltages within 0.0015 pu and angles within 0.02° of the published MATPOWER
            solution). See <code>tests/powerflow.test.ts</code>.
          </p>
        </section>
      </div>
      <Inspector />
    </div>
  );
}
