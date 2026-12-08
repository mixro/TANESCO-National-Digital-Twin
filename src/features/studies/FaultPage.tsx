import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Loader2, Zap } from "lucide-react";
import { useNameOf } from "@/data";
import { Inspector } from "@/features/inspector/Inspector";
import { ConfidenceBadge } from "@/features/inspector/ConfidenceBadge";
import { Stat } from "@/features/simulation/LoadFlowPage";
import { SC_ASSUMPTIONS, faultAt } from "@/sim/shortcircuit";
import { ClearingSection } from "./ClearingSection";
import { useStudies } from "@/state/studies";
import { useSim } from "@/state/sim";
import { useUi } from "@/state/ui";
import { KV_COLORS } from "@/lib/grid";
import { cn, fmt } from "@/lib/utils";

/** Retained voltage colour: red near zero, amber below 0.7 pu, green above. */
function vColor(vm: number) {
  return vm < 0.3 ? "#dc2626" : vm < 0.7 ? "#f59e0b" : vm < 0.9 ? "#eab308" : "#22c55e";
}

export function FaultPage() {
  const search = useSearch({ from: "/short-circuit" });
  const navigate = useNavigate({ from: "/short-circuit" });
  const { sc, scStatus, error } = useStudies();
  const outCount = useSim((s) => s.inputs.outages.length + s.inputs.plantOutages.length);
  const select = useUi((s) => s.select);
  const selectedId = useUi((s) => s.selectedId);
  const nameOf = useNameOf();
  const [kv, setKv] = useState("");

  const rows = useMemo(
    () =>
      Object.values(sc?.buses ?? {})
        .filter((b) => b.ikKa.length > 0 && (!kv || b.ikKa.some((k) => String(k.kv) === kv)))
        .sort((a, b) => b.skMva - a.skMva),
    [sc, kv],
  );
  const faultBus = search.bus && sc?.buses[search.bus] ? search.bus : sc?.maxSk?.id;
  const study = useMemo(() => (sc && faultBus ? faultAt(sc, faultBus) : null), [sc, faultBus]);
  const fb = faultBus ? sc?.buses[faultBus] : undefined;

  useEffect(() => {
    if (search.bus && useUi.getState().selectedId !== search.bus) select(search.bus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.bus]);

  const setFault = (id: string) => {
    void navigate({ search: { bus: id } });
    select(id);
  };

  const dipped = study ? [...study.voltages].sort((a, b) => a.vm - b.vm) : [];
  const below = (x: number) => dipped.filter((v) => v.vm < x).length;

  return (
    <div className="flex min-w-0 flex-1">
      <div className="min-w-0 flex-1 space-y-5 overflow-y-auto p-6">
        <header>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold">Fault simulation</h1>
            <ConfidenceBadge level="simulated" />
            {scStatus === "running" && <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Running" />}
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Three-phase short-circuit currents at every substation, IEC 60909 style, with maximum fault levels (c = 1.1). Machine data is not
            published, so generators use typical values and the results are indicative only. Pick a substation to see how a fault there pulls
            down voltages across the grid and which lines and plants feed it.
            {outCount > 0 && ` ${outCount} element${outCount === 1 ? " is" : "s are"} switched out in the current case and left out here too.`}
          </p>
        </header>

        {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Calculation error: {error}</p>}

        {sc && fb && study && faultBus && (
          <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Zap className="size-5 text-red-600" />
              <h2 className="text-base font-semibold">Fault at {nameOf(faultBus)}</h2>
              <select
                aria-label="Fault location"
                value={faultBus}
                onChange={(e) => setFault(e.target.value)}
                className="ml-auto max-w-72 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              >
                {[...rows]
                  .filter((r) => r.hasSource)
                  .sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id)))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {nameOf(r.id)}
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Fault level S″k" value={`${fmt(fb.skMva, 0)} MVA`} />
              <Stat label="I″k" value={fb.ikKa.map((k) => `${fmt(k.ka, 1)} kA`).join(" · ")} sub={fb.ikKa.map((k) => `${k.kv} kV`).join(" · ")} />
              <Stat label="Peak i_p" value={`${fmt(fb.ipKa, 1)} kA`} sub={`κ = ${fmt(fb.kappa, 2)}, R/X = ${fmt(fb.rx, 2)}`} />
              <Stat
                label="Buses below 0.7 pu"
                value={below(0.7)}
                sub={`${below(0.5)} below 0.5 pu during the fault`}
                tone={below(0.7) > 10 ? "bad" : below(0.7) > 3 ? "warn" : "good"}
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-1.5 text-sm font-semibold">Voltage during the fault</h3>
                <p className="mb-2 text-xs text-slate-500">Retained voltage with 1.0 pu before the fault. The 20 deepest dips are shown.</p>
                <ul className="space-y-1">
                  {dipped.slice(0, 20).map((v) => (
                    <li key={v.id} className="grid grid-cols-[10rem_1fr_3.5rem] items-center gap-2 text-xs">
                      <button className="truncate text-left hover:underline" onClick={() => select(v.id)} title={nameOf(v.id)}>
                        {nameOf(v.id)}
                      </button>
                      <div className="h-2 overflow-hidden rounded bg-slate-100">
                        <div className="h-full" style={{ width: `${Math.min(100, v.vm * 100)}%`, background: vColor(v.vm) }} />
                      </div>
                      <span className="text-right font-mono">{fmt(v.vm, 2)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-4">
                <div>
                  <h3 className="mb-1.5 text-sm font-semibold">Lines carrying the most fault current</h3>
                  <table className="w-full text-xs">
                    <tbody>
                      {study.branches.slice(0, 10).map((b) => (
                        <tr key={b.id} className="border-t border-slate-100">
                          <td className="py-1">
                            <button className="text-left hover:underline" onClick={() => select(b.kind === "transformer" ? b.from : b.id)}>
                              {b.kind === "transformer" ? `${nameOf(b.id)}` : `${nameOf(b.from)} → ${nameOf(b.to)}`}
                            </button>
                          </td>
                          <td className="py-1 text-slate-500">
                            {b.kind === "transformer" ? `${b.fromKv}→${b.toKv} kV` : b.kv ? `${b.kv} kV` : "tie"}
                          </td>
                          <td className="py-1 text-right font-mono">{fmt(b.ka, 2)} kA</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-semibold">Contribution from each plant</h3>
                  <table className="w-full text-xs">
                    <tbody>
                      {study.sources.slice(0, 10).map((s) => (
                        <tr key={s.id} className="border-t border-slate-100">
                          <td className="py-1">
                            <button className="text-left hover:underline" onClick={() => select(s.id)}>
                              {nameOf(s.id)}
                            </button>
                          </td>
                          <td className="py-1 text-right font-mono">{fmt(s.mva, 0)} MVA</td>
                          <td className="py-1 text-right font-mono text-slate-500">{s.ka > 0 ? `${fmt(s.ka, 2)} kA` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        )}

        {sc && faultBus && <ClearingSection key={faultBus} sc={sc} asset={faultBus} />}

        {sc && (
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold">Fault levels at every substation</h2>
              <select aria-label="Voltage" value={kv} onChange={(e) => setKv(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">All voltages</option>
                {["400", "220", "132", "66"].map((k) => (
                  <option key={k} value={k}>
                    {k} kV
                  </option>
                ))}
              </select>
              <span className="ml-auto text-xs text-slate-500">
                Click a row to put the fault there. {fmt(sc.ms, 0)} ms in the browser.
              </span>
            </div>
            <div className="overflow-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Substation</th>
                    <th className="px-3 py-2 text-right">S″k MVA</th>
                    <th className="px-3 py-2">I″k by voltage level</th>
                    <th className="px-3 py-2 text-right">i_p kA</th>
                    <th className="px-3 py-2 text-right">R/X</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => b.hasSource && setFault(b.id)}
                      className={cn(
                        "border-t border-slate-100",
                        b.hasSource ? "cursor-pointer hover:bg-sky-50/60" : "text-slate-400",
                        faultBus === b.id && "bg-red-50",
                        selectedId === b.id && faultBus !== b.id && "bg-sky-50",
                      )}
                    >
                      <td className="px-3 py-1.5">{nameOf(b.id)}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{b.hasSource ? fmt(b.skMva, 0) : "no source"}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex flex-wrap gap-x-3">
                          {b.ikKa.map((k) => (
                            <span key={k.kv} className="whitespace-nowrap font-mono text-xs">
                              <span className="mr-1 inline-block size-2 rounded-full" style={{ background: KV_COLORS[k.kv as 400] ?? KV_COLORS[0] }} />
                              {k.kv} kV: {b.hasSource ? `${fmt(k.ka, 1)} kA` : "—"}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">{b.hasSource ? fmt(b.ipKa, 1) : "—"}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-xs">{b.hasSource ? fmt(b.rx, 2) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {!sc && !error && <p className="text-sm text-slate-500">Calculating…</p>}

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            Modelling assumptions <ConfidenceBadge level="estimated" />
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            {SC_ASSUMPTIONS.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            The calculation matches pandapower 3.5.6 (IEC 60909, method B) to within 0.001 kA on a meshed six-bus test network. See{" "}
            <code>tests/shortcircuit.test.ts</code> and <code>scripts/validation/sc_pandapower.py</code>.
          </p>
        </section>
      </div>
      <Inspector />
    </div>
  );
}
