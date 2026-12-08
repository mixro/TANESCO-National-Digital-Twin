import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, fmt } from "@/lib/utils";
import { useAssets, useSources } from "@/data/api";
import { useDistribution, useDistScenario } from "@/state/distribution";
import { useSim } from "@/state/sim";
import { Stat } from "@/features/simulation/LoadFlowPage";
import { loadingColor } from "@/features/simulation/loading";
import {
  DIST_ASSUMPTIONS,
  feederFault,
  REPAIR_MIN,
  SWITCHING_MIN,
  V_MIN,
  type Feeder,
  type FeederResult,
  type FeederState,
  type SubSupply,
} from "@/sim/distribution";
import { DIST_STATS, REGIONS, ZECO_NOTE, regionByCode, type PublishedStat } from "@/sim/distributionStats";
import type { Substation } from "@/schemas/assets";

const STATE_LABEL: Record<FeederState, string> = {
  on: "In service",
  tripped: "Tripped",
  faulted: "Faulted section isolated",
  "no-supply": "No supply from grid",
};

export function DistributionPage() {
  const search = useSearch({ from: "/distribution" });
  const navigate = useNavigate({ from: "/distribution" });
  const code = search.region ?? "DSM";
  const region = regionByCode.get(code) ?? REGIONS[1]!;
  const { data: assets } = useAssets();
  const { net, supplies, result, reliability } = useDistribution();
  const scenario = useDistScenario();
  const [showAssumptions, setShowAssumptions] = useState(false);

  const subs = useMemo(
    () =>
      (assets?.substations ?? [])
        .filter((s) => s.region === region.code)
        .sort((a, b) => (b.peakLoadMva.value ?? 0) - (a.peakLoadMva.value ?? 0)),
    [assets, region.code],
  );
  const feeders = net?.byRegion.get(region.code) ?? [];
  const totals = useMemo(() => {
    let mw = 0;
    let losses = 0;
    let off = 0;
    let overloaded = 0;
    let low = 0;
    for (const f of feeders) {
      const r = result?.feeders.get(f.id);
      if (!r) continue;
      mw += r.pMw;
      losses += r.lossesKw;
      off += r.customersOff;
      if (r.maxLoadingPct > 100) overloaded++;
      if (r.minVm !== null && r.minVm < V_MIN) low++;
    }
    return {
      mw,
      losses,
      off,
      overloaded,
      low,
      km: feeders.reduce((a, f) => a + f.lengthKm, 0),
      dts: feeders.reduce((a, f) => a + f.transformers, 0),
      customers: feeders.reduce((a, f) => a + f.customers, 0),
      n33: feeders.filter((f) => f.kv === 33).length,
      n11: feeders.filter((f) => f.kv === 11).length,
    };
  }, [feeders, result]);

  const faultFeeder = scenario.fault && net ? net.byId.get(net.sectionOwner.get(scenario.fault) ?? "") : undefined;
  const regionRel = reliability?.region.get(region.code);

  return (
    <div className="flex min-w-0 flex-1">
      <RegionList current={region.code} onPick={(c) => void navigate({ search: { region: c } })} />
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">{region.name}</h1>
          <Badge variant={region.utility === "ZECO" ? "outline" : "published"}>{region.utility}</Badge>
          {region.utility === "TANESCO" && <Badge variant="synthetic">Synthetic feeders</Badge>}
        </div>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Region explorer for the 33 kV and 11 kV networks below each grid substation. TANESCO does not publish feeder routes or
          registers, so the feeders, sections and distribution transformers here are <strong>generated</strong> from published
          totals and typical design values. They show scale and behaviour, <strong>not real routes or real assets</strong>.{" "}
          <button className="text-sky-700 hover:underline" onClick={() => setShowAssumptions((v) => !v)}>
            {showAssumptions ? "Hide assumptions" : "Assumptions"}
          </button>
        </p>
        {showAssumptions && (
          <ul className="mt-2 max-w-3xl list-disc space-y-1 rounded-lg border border-slate-200 bg-white p-3 pl-7 text-xs text-slate-600">
            {DIST_ASSUMPTIONS.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}

        {(scenario.tripped.length > 0 || scenario.fault) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-sm text-amber-950">
            Scenario: {scenario.tripped.length > 0 && `${scenario.tripped.length} feeder${scenario.tripped.length > 1 ? "s" : ""} tripped`}
            {scenario.tripped.length > 0 && scenario.fault && " · "}
            {scenario.fault && `fault on ${scenario.fault}`}
            <span className="font-mono">· {fmt(result?.customersOff ?? 0)} customers off nationally</span>
            <Button variant="outline" className="ml-auto h-7 px-2 text-xs" onClick={scenario.clear}>
              Restore all feeders
            </Button>
          </div>
        )}

        {region.utility === "ZECO" ? (
          <div className="mt-4 max-w-3xl rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p>{ZECO_NOTE}</p>
            <p className="mt-2">
              Bulk supply point in the twin:{" "}
              <Link to="/map" search={{ asset: "XN-ZNZ-ZANZIBAR" }} className="text-sky-700 hover:underline">
                Zanzibar (island node)
              </Link>
              , which the transmission load flow treats as zero load.
            </p>
          </div>
        ) : (
          <>
            {region.note && <p className="mt-3 max-w-3xl rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">{region.note}</p>}
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Stat label="Grid substations" value={subs.length} sub="EWURA Annex 22" />
              <Stat label="Feeders" value={feeders.length} sub={`${totals.n33} × 33 kV · ${totals.n11} × 11 kV`} />
              <Stat label="Feeder length" value={`${fmt(totals.km)} km`} sub="Synthetic" />
              <Stat label="Distribution transformers" value={fmt(totals.dts)} sub="Synthetic" />
              <Stat label="Customers" value={fmt(totals.customers)} sub="Shared out from the national total" />
              <Stat
                label="Feeder load"
                value={`${fmt(totals.mw)} MW`}
                sub={`${fmt(totals.losses / 1000, 1)} MW MV losses · ${totals.overloaded} overloaded · ${totals.low} low voltage`}
                tone={totals.overloaded ? "bad" : totals.low ? "warn" : undefined}
              />
            </div>
            <ReliabilityCard regionRel={regionRel} lambda={reliability?.faultRatePerKm} />
            {faultFeeder && scenario.fault && (
              <FaultCard feeder={faultFeeder} sectionId={scenario.fault} supply={supplies?.get(faultFeeder.sub)} onClear={() => scenario.setFault(null)} />
            )}
            <div className="mt-6 space-y-6">
              {subs.map((s) => (
                <SubstationBlock
                  key={s.id}
                  s={s}
                  feeders={net?.bySub.get(s.id) ?? []}
                  supply={supplies?.get(s.id)}
                  results={result?.feeders}
                  saifi={reliability?.feeder}
                />
              ))}
              {subs.length === 0 && <p className="text-sm text-slate-500">No grid substation is listed in this region.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RegionList({ current, onPick }: { current: string; onPick: (code: string) => void }) {
  const { net, reliability, result } = useDistribution();
  return (
    <nav aria-label="Regions" className="w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-2">
      <p className="flex px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        <span className="flex-1">Mainland (TANESCO)</span>
        <span className="font-normal normal-case" title="Synthetic feeders · placeholder SAIFI">
          feeders · SAIFI
        </span>
      </p>
      <RegionButtons list={REGIONS.filter((r) => r.utility === "TANESCO")} current={current} onPick={onPick} net={net} reliability={reliability} result={result} />
      <p className="mt-3 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Zanzibar (ZECO, separate)</p>
      <RegionButtons list={REGIONS.filter((r) => r.utility === "ZECO")} current={current} onPick={onPick} net={net} reliability={reliability} result={result} />
    </nav>
  );
}

function RegionButtons({
  list,
  current,
  onPick,
  net,
  reliability,
  result,
}: {
  list: typeof REGIONS;
  current: string;
  onPick: (c: string) => void;
} & Pick<ReturnType<typeof useDistribution>, "net" | "reliability" | "result">) {
  return (
    <ul className="space-y-0.5">
      {list.map((r) => {
        const fs = net?.byRegion.get(r.code) ?? [];
        const off = fs.some((f) => (result?.feeders.get(f.id)?.state ?? "on") !== "on");
        return (
          <li key={r.code}>
            <button
              onClick={() => onPick(r.code)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm text-slate-700 hover:bg-slate-100",
                current === r.code && "bg-sky-50 font-medium text-sky-800",
              )}
            >
              <span className="flex-1 truncate">{r.name}</span>
              {off && <span className="size-1.5 rounded-full bg-red-500" title="Feeders out of service" />}
              <span className="font-mono text-[11px] text-slate-400">{fs.length || (r.utility === "ZECO" ? "—" : "0")}</span>
              {reliability?.region.get(r.code) && (
                <span className="w-8 text-right font-mono text-[10px] text-slate-400">{fmt(reliability.region.get(r.code)!.saifi, 0)}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SourceLink({ stat }: { stat: PublishedStat }) {
  const { data: sources } = useSources();
  const src = sources?.find((s) => s.id === stat.source);
  return src ? (
    <a href={src.url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline" title={src.title}>
      {src.publisher.replace(/ \(.+\)$/, "").replace("Energy and Water Utilities Regulatory Authority", "EWURA")}
      {stat.period ? `, ${stat.period}` : ""}
    </a>
  ) : (
    <span>{stat.source}</span>
  );
}

function ReliabilityCard({ regionRel, lambda }: { regionRel?: { saifi: number; saidi: number; customers: number }; lambda?: number }) {
  const S = DIST_STATS;
  const row = (stat: PublishedStat, value: ReactNode) => (
    <tr className="border-b border-slate-100 last:border-0">
      <td className="py-1 text-slate-600">{stat.label}</td>
      <td className="py-1 text-right font-mono">{value}</td>
      <td className="py-1 pl-3 text-xs">
        <SourceLink stat={stat} />
      </td>
    </tr>
  );
  return (
    <div className="mt-4 grid gap-3 lg:grid-cols-2">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          Reliability, published <Badge variant="published">Published</Badge>
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          National figures only. EWURA shows regional SAIFI and SAIDI as charts, which are not transcribed yet.
        </p>
        <table className="mt-2 w-full text-sm">
          <tbody>
            {row(S.saifi, fmt(S.saifi.value))}
            {row(S.saidi, `${fmt(S.saidi.value)} min`)}
            {row(S.caidi, `${fmt(S.caidi.value, 1)} min`)}
            {row(S.saifiPrev, fmt(S.saifiPrev.value))}
            {row(S.saidiPrev, `${fmt(S.saidiPrev.value)} min`)}
            {row(S.saifiTarget, `< ${S.saifiTarget.value}`)}
            {row(S.saidiTarget, `< ${S.saidiTarget.value} min`)}
          </tbody>
        </table>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          Reliability, this region <Badge variant="synthetic">Placeholder</Badge>
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Estimated from the synthetic feeders: one fault rate per km for the whole country, set so the customer-weighted SAIFI equals the
          published national {S.saifi.value}. Regions differ only through feeder length and reclosers, so treat these as placeholders until
          regional data are transcribed.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Stat label="SAIFI" value={regionRel ? fmt(regionRel.saifi, 1) : "—"} sub="interruptions / customer / yr" tone={regionRel && regionRel.saifi > S.saifiTarget.value ? "warn" : undefined} />
          <Stat label="SAIDI" value={regionRel ? `${fmt(regionRel.saidi)}` : "—"} sub="minutes / customer / yr" tone={regionRel && regionRel.saidi > S.saidiTarget.value ? "warn" : undefined} />
          <Stat label="Fault rate" value={lambda ? fmt(lambda * 100, 0) : "—"} sub="faults / 100 km / yr (calibrated)" />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          The national figures include interruptions that start on the transmission grid, so this calibration overstates MV fault rates.
        </p>
      </div>
    </div>
  );
}

function FaultCard({ feeder, sectionId, supply, onClear }: { feeder: Feeder; sectionId: string; supply?: SubSupply; onClear: () => void }) {
  const f = feederFault(feeder, sectionId, supply);
  if (!f) return null;
  const sec = feeder.sections.find((s) => s.id === sectionId)!;
  return (
    <div className="mt-4 rounded-lg border border-red-300 bg-white p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">
          Fault on {feeder.name}, section {sec.idx + 1} ({sec.trunk ? "trunk" : "spur"}, {fmt(sec.lengthKm, 1)} km)
        </h2>
        <Badge variant="simulated">Simulated</Badge>
        <Button variant="outline" className="ml-auto h-7 px-2 text-xs" onClick={onClear}>
          Clear fault
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Fault current (3-phase)" value={f.ikKa !== null ? `${fmt(f.ikKa, 2)} kA` : "—"} sub={supply?.skMva ? `Grid fault level ${fmt(supply.skMva)} MVA` : "Grid fault level not available"} />
        <Stat label="Device that trips" value={f.device === "recloser" ? "Recloser" : "Feeder breaker"} />
        <Stat label="Off at the trip" value={fmt(f.customersAtTrip)} sub={`customers · ${fmt(f.mwAtTrip, 1)} MW`} tone="bad" />
        <Stat label={`Off after switching (${SWITCHING_MIN} min)`} value={fmt(f.customersAfterSwitching)} sub={`customers · ${fmt(f.mwAfterSwitching, 1)} MW until repair`} tone="warn" />
        <Stat label="Customer minutes lost" value={fmt(f.customerMinutes)} sub={`Repair assumed ${REPAIR_MIN} min`} />
      </div>
    </div>
  );
}

function SubstationBlock({
  s,
  feeders,
  supply,
  results,
  saifi,
}: {
  s: Substation;
  feeders: Feeder[];
  supply?: SubSupply;
  results?: Map<string, FeederResult>;
  saifi?: Map<string, { saifi: number; saidi: number }>;
}) {
  const { data: assets } = useAssets();
  const outages = useSim((x) => x.inputs.outages);
  const setInputs = useSim((x) => x.setInputs);
  const connected = (assets?.lines ?? []).filter((l) => l.from === s.id || l.to === s.id).map((l) => l.id);
  const isOut = connected.length > 0 && connected.every((id) => outages.includes(id));
  const toggleSub = () =>
    setInputs({ outages: isOut ? outages.filter((o) => !connected.includes(o)) : [...new Set([...outages, ...connected])] });
  const local = feeders.reduce((a, f) => a + f.subShare, 0);

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-2.5">
        <h2 className="font-semibold">{s.name}</h2>
        <span className="text-xs text-slate-500">
          {s.voltagesKv.length ? s.voltagesKv.join("/") + " kV" : "voltage not listed"} · peak {fmt(s.peakLoadMva.value)} MVA · installed{" "}
          {fmt(s.installedMva.value)} MVA
        </span>
        <SupplyChip supply={supply} />
        <span className="ml-auto flex items-center gap-2 text-xs">
          <Link to="/map" search={{ asset: s.id }} className="text-sky-700 hover:underline">
            Map
          </Link>
          <Link to="/single-line" search={{ asset: s.id }} className="text-sky-700 hover:underline">
            Single-line
          </Link>
          {connected.length > 0 && (
            <Button variant="outline" className="h-7 px-2 text-xs" onClick={toggleSub} title="Opens (or closes) every transmission line into this substation in the load flow">
              {isOut ? "Return substation" : "Take substation out"}
            </Button>
          )}
        </span>
      </header>
      {feeders.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500">
          No local feeders generated: {s.peakLoadMva.value ? "no map position." : "no published peak load (a generation or switching substation)."}
        </p>
      ) : (
        <>
          {local < 0.99 && (
            <p className="border-b border-slate-100 px-4 py-1.5 text-xs text-amber-800">
              The published peak looks like through-flow to other substations; {fmt(local * 100)}% of it ({fmt(local * (s.peakLoadMva.value ?? 0))} MVA) is put on
              local feeders.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-1.5 font-medium">Feeder</th>
                  <th className="px-2 py-1.5 font-medium">kV</th>
                  <th className="px-2 py-1.5 text-right font-medium">Length</th>
                  <th className="px-2 py-1.5 text-right font-medium">Customers</th>
                  <th className="px-2 py-1.5 text-right font-medium">Transformers</th>
                  <th className="px-2 py-1.5 text-right font-medium">Load</th>
                  <th className="px-2 py-1.5 text-right font-medium">Loading</th>
                  <th className="px-2 py-1.5 text-right font-medium">Lowest V</th>
                  <th className="px-2 py-1.5 text-right font-medium" title="Synthetic placeholder">SAIFI</th>
                  <th className="px-2 py-1.5 font-medium">State</th>
                  <th className="px-4 py-1.5 text-right font-medium">Scenario</th>
                </tr>
              </thead>
              <tbody>
                {feeders.map((f) => (
                  <FeederRow key={f.id} f={f} r={results?.get(f.id)} saifi={saifi?.get(f.id)?.saifi} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function SupplyChip({ supply }: { supply?: SubSupply }) {
  if (!supply) return null;
  if (!supply.energised) return <Badge variant="outline" className="border-red-300 text-red-600">No grid supply</Badge>;
  if (supply.outsideModel) return <Badge variant="unknown">Outside the transmission model · nominal voltage</Badge>;
  return (
    <Badge variant="simulated">
      {supply.vm !== null ? `${fmt(supply.vm, 3)} pu` : "—"} · {fmt(supply.loadMw)} MW
    </Badge>
  );
}

function FeederRow({ f, r, saifi }: { f: Feeder; r?: FeederResult; saifi?: number }) {
  const tripped = useDistScenario((s) => s.tripped.includes(f.id));
  const fault = useDistScenario((s) => s.fault);
  const toggleTrip = useDistScenario((s) => s.toggleTrip);
  const setFault = useDistScenario((s) => s.setFault);
  const faultHere = fault ? f.sections.find((s) => s.id === fault) : undefined;
  const state = r?.state ?? "on";
  return (
    <Fragment>
      <tr className={cn("border-b border-slate-100 last:border-0", state !== "on" && "bg-slate-50")}>
        <td className="px-4 py-1.5">
          <Link to="/map" search={{ asset: f.id }} className="font-mono text-xs text-sky-700 hover:underline">
            {f.id}
          </Link>
          {f.recloserAt !== null && <span className="ml-1.5 text-[10px] text-slate-400" title="Mid-line recloser">R</span>}
        </td>
        <td className="px-2 py-1.5">{f.kv}</td>
        <td className="px-2 py-1.5 text-right font-mono">{fmt(f.lengthKm)} km</td>
        <td className="px-2 py-1.5 text-right font-mono">{fmt(f.customers)}</td>
        <td className="px-2 py-1.5 text-right font-mono">{fmt(f.transformers)}</td>
        <td className="px-2 py-1.5 text-right font-mono">{r && state !== "no-supply" && state !== "tripped" ? `${fmt(r.pMw, 1)} MW` : "—"}</td>
        <td className="px-2 py-1.5 text-right font-mono">
          {r && r.vSend !== null && state !== "tripped" ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: loadingColor(r.maxLoadingPct) }} />
              {fmt(r.maxLoadingPct)}%
            </span>
          ) : (
            "—"
          )}
        </td>
        <td className={cn("px-2 py-1.5 text-right font-mono", r?.minVm != null && r.minVm < V_MIN && "text-red-600")}>{r?.minVm != null ? fmt(r.minVm, 3) : "—"}</td>
        <td className="px-2 py-1.5 text-right font-mono text-slate-500">{saifi !== undefined ? fmt(saifi, 0) : "—"}</td>
        <td className={cn("px-2 py-1.5 text-xs", state === "on" ? "text-slate-500" : "text-red-600")}>
          {STATE_LABEL[state]}
          {r && r.customersOff > 0 && state !== "on" && <span className="block text-slate-500">{fmt(r.customersOff)} off</span>}
        </td>
        <td className="whitespace-nowrap px-4 py-1.5 text-right">
          <Button variant="outline" className="h-7 px-2 text-xs" onClick={() => toggleTrip(f.id)}>
            {tripped ? "Restore" : "Trip"}
          </Button>{" "}
          <select
            aria-label={`Fault on ${f.id}`}
            className="h-7 rounded-md border border-slate-300 bg-white px-1 text-xs text-slate-700"
            value={faultHere?.id ?? ""}
            onChange={(e) => setFault(e.target.value || null)}
          >
            <option value="">{faultHere ? "Clear fault" : "Fault at…"}</option>
            {f.sections.map((s) => (
              <option key={s.id} value={s.id}>
                Section {s.idx + 1} · {s.trunk ? "trunk" : "spur"} · {fmt(s.lengthKm, 1)} km{s.behindRecloser ? " · beyond recloser" : ""}
              </option>
            ))}
          </select>
        </td>
      </tr>
    </Fragment>
  );
}
