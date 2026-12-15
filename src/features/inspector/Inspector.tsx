import type { ReactNode } from "react";
import { X, ExternalLink, CircuitBoard } from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAssets, useSources } from "@/data/api";
import { useAssetIndex } from "@/data";
import { useUi } from "@/state/ui";
import { KIND_LABEL, KV_COLORS } from "@/lib/grid";
import { fmt } from "@/lib/utils";
import type { Asset, GridNode, Line, Plant, Provenance, SourceRef, Substation, Value } from "@/schemas/assets";
import { ConfidenceBadge, LocationBadge } from "./ConfidenceBadge";
import { useSim } from "@/state/sim";
import { useLive, useTrend } from "@/state/telemetry";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { Sparkline } from "@/components/scada/Sparkline";
import { loadingColor } from "@/features/simulation/loading";
import { useStudies } from "@/state/studies";
import { OUTCOME_COLOR, OUTCOME_LABEL } from "@/features/studies/outcomes";
import { useDistribution, useDistScenario } from "@/state/distribution";
import { feederFault, CONDUCTORS } from "@/sim/distribution";
import { regionByCode } from "@/sim/distributionStats";
import { useProtection } from "@/state/protection";
import { RELAY_LABEL, feederRelaySettings, type Relay } from "@/sim/protection";

export function Inspector() {
  const selectedId = useUi((s) => s.selectedId);
  const select = useUi((s) => s.select);
  const index = useAssetIndex();
  const asset = selectedId ? index.get(selectedId) : undefined;
  const isFeeder = !!selectedId?.startsWith("FD-");

  if (!selectedId) return null;

  return (
    <aside
      aria-label="Asset inspector"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-slate-200 bg-white max-md:absolute max-md:inset-0 max-md:z-30 max-md:w-full max-md:border-l-0"
    >
      <header className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {asset ? KIND_LABEL[asset.kind] : isFeeder ? "Distribution feeder (synthetic)" : "Asset"}
          </p>
          <h2 className="truncate text-lg font-semibold leading-tight">{asset ? asset.name : isFeeder ? <FeederName id={selectedId} /> : selectedId}</h2>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">{selectedId}</p>
        </div>
        <Button variant="ghost" aria-label="Close inspector" onClick={() => select(null)}>
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-sm">
        {!asset && isFeeder && <FeederBody id={selectedId} />}
        {!asset && !isFeeder && <p className="text-slate-500">This asset is not in the dataset.</p>}
        {asset && asset.kind !== "line" && <OpenSld id={asset.id} />}
        {asset && asset.kind !== "line" && asset.kind !== "plant" && <BusSim id={asset.id} kv={asset.kind === "substation" ? asset.voltagesKv[0] : undefined} />}
        {asset?.kind === "line" && <LineSim l={asset} />}
        {asset?.kind === "plant" && <PlantSim p={asset} />}
        {asset && <StudiesSection id={asset.id} kind={asset.kind} />}
        {asset && <ProtectionSection id={asset.id} />}
        {asset?.kind === "substation" && <SubstationFeeders s={asset} />}
        {asset?.kind === "substation" && <SubstationBody s={asset} />}
        {asset?.kind === "line" && <LineBody l={asset} />}
        {asset?.kind === "plant" && <PlantBody p={asset} />}
        {asset?.kind === "node" && <NodeBody n={asset} />}
        {asset && <ProvenanceBlock p={asset.provenance} extra={"location" in asset ? asset.location.sources : []} />}
      </div>
    </aside>
  );
}

// ---------- building blocks ----------

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children, badge }: { label: string; children: ReactNode; badge?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="flex items-center gap-2 text-right font-medium">
        {children}
        {badge}
      </span>
    </div>
  );
}

function ValueRow({ label, v, digits = 1 }: { label: string; v: Value; digits?: number }) {
  return (
    <Row label={label} badge={<ConfidenceBadge level={v.confidence} />}>
      <span title={v.note}>
        {fmt(v.value, digits)} {v.value !== null && <span className="font-normal text-slate-500">{v.unit}</span>}
      </span>
    </Row>
  );
}

function AssetLink({ id }: { id: string }) {
  const index = useAssetIndex();
  const select = useUi((s) => s.select);
  const a = index.get(id);
  return (
    <button className="text-left text-sky-700 hover:underline" onClick={() => select(id, { focus: true })}>
      {a?.name ?? id}
    </button>
  );
}

function KvChip({ kv }: { kv: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#fff]"
      style={{ background: KV_COLORS[kv as keyof typeof KV_COLORS] ?? KV_COLORS[0] }}
    >
      {kv} kV
    </span>
  );
}

function LocationRow({ a }: { a: Substation | Plant | GridNode }) {
  return (
    <div className="rounded-md border border-orange-100 bg-orange-50/50 p-2.5">
      <div className="mb-1">
        <LocationBadge precision={a.location.precision} />
      </div>
      <p className="text-xs text-slate-600">{a.location.note}</p>
    </div>
  );
}

// ---------- per kind ----------

function SubstationBody({ s }: { s: Substation }) {
  const { data } = useAssets();
  const lines = data?.lines.filter((l) => l.from === s.id || l.to === s.id) ?? [];
  const plants = data?.plants.filter((p) => p.connectsTo === s.id) ?? [];
  const loading = s.loadingPct.value;
  return (
    <>
      <LocationRow a={s} />
      <Section title="Capacity and load">
        <Row label="Voltage levels">
          {s.voltagesKv.length ? s.voltagesKv.map((kv) => <KvChip key={kv} kv={kv} />) : <span className="text-slate-400">Not connected in data</span>}
        </Row>
        <ValueRow label="Installed capacity" v={s.installedMva} digits={0} />
        <ValueRow label="Peak load" v={s.peakLoadMva} />
        <ValueRow label="Loading" v={s.loadingPct} />
        {loading !== null && (
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-100" aria-hidden>
            <div
              className={loading > 90 ? "h-full bg-red-500" : loading > 70 ? "h-full bg-amber-500" : "h-full bg-emerald-500"}
              style={{ width: `${Math.min(100, loading)}%` }}
            />
          </div>
        )}
        <Row label="N-1 secure" badge={<ConfidenceBadge level={s.n1Secure === null ? "unknown" : "published"} />}>
          {s.n1Secure === true ? "Yes" : "Not stated"}
        </Row>
        <ValueRow label="Defective capacity" v={s.defectiveMva} digits={0} />
        <Row label="Region (EWURA)">{s.regionAsPublished}</Row>
      </Section>
      <Section title={`Connected lines (${lines.length})`}>
        {lines.length === 0 && <p className="text-slate-500">No line in Annex 21 ends here.</p>}
        <ul className="space-y-1">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <KvChip kv={l.kv} /> <AssetLink id={l.id} />
            </li>
          ))}
        </ul>
      </Section>
      {plants.length > 0 && (
        <Section title="Plants connected here (assumed)">
          <ul className="space-y-1">
            {plants.map((p) => (
              <li key={p.id}>
                <AssetLink id={p.id} /> <span className="text-slate-500">· {fmt(p.capacityMw.value, 1)} MW</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function LineBody({ l }: { l: Line }) {
  return (
    <>
      {l.geometry === "schematic" ? (
        <div className="rounded-md border border-orange-100 bg-orange-50/50 p-2.5 text-xs text-slate-600">
          <Badge variant="approximate">Schematic route</Badge>
          <p className="mt-1">Drawn as a straight link between the two endpoint markers. The real route is not mapped.</p>
        </div>
      ) : (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
          <Badge variant="unknown">Not drawn</Badge>
          <p className="mt-1">At least one endpoint has no known position, so this line is not on the map.</p>
        </div>
      )}
      <Section title="Published data">
        <Row label="Voltage">
          <KvChip kv={l.kv} />
        </Row>
        <Row label="From">
          <AssetLink id={l.from} />
        </Row>
        <Row label="To">
          <AssetLink id={l.to} />
        </Row>
        <ValueRow label="Route length" v={l.lengthKm} digits={2} />
        <ValueRow label="Capacity" v={l.capacityMw} digits={2} />
        <ValueRow label="Outages (Dec 2025 report)" v={l.outageCount} digits={0} />
        <ValueRow label="Outage duration" v={l.outageMinutes} digits={0} />
        <Row label="Name as published">
          <span className="font-normal">{l.nameAsPublished}</span>
        </Row>
      </Section>
      <Section title="Electrical parameters">
        <Row label="R" badge={<ConfidenceBadge level={l.params.confidence} />}>
          {l.params.rOhmPerKm} <span className="font-normal text-slate-500">Ω/km</span>
        </Row>
        <Row label="X" badge={<ConfidenceBadge level={l.params.confidence} />}>
          {l.params.xOhmPerKm} <span className="font-normal text-slate-500">Ω/km</span>
        </Row>
        <Row label="B" badge={<ConfidenceBadge level={l.params.confidence} />}>
          {l.params.bUsPerKm} <span className="font-normal text-slate-500">µS/km</span>
        </Row>
        <p className="mt-1 text-xs text-slate-500">{l.params.note}</p>
      </Section>
      {l.mappingNote && (
        <Section title="Endpoint mapping">
          <p className="text-xs text-slate-600">{l.mappingNote}</p>
        </Section>
      )}
    </>
  );
}

function PlantBody({ p }: { p: Plant }) {
  return (
    <>
      <LocationRow a={p} />
      <Section title="Published data">
        <Row label="Fuel">{p.fuel}</Row>
        <ValueRow label="Installed capacity" v={p.capacityMw} digits={2} />
        <Row label="Ownership">{p.ownership}</Row>
        <Row label="Licensee">{p.licensee}</Row>
        <Row label="Grid">{p.grid}</Row>
        <Row label="Connects to" badge={<ConfidenceBadge level="estimated" />}>
          {p.connectsTo ? <AssetLink id={p.connectsTo} /> : "—"}
        </Row>
      </Section>
    </>
  );
}

function NodeBody({ n }: { n: GridNode }) {
  const { data } = useAssets();
  const lines = data?.lines.filter((l) => l.from === n.id || l.to === n.id) ?? [];
  return (
    <>
      <LocationRow a={n} />
      <Section title="Lines ending here">
        <ul className="space-y-1">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <KvChip kv={l.kv} /> <AssetLink id={l.id} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function ProvenanceBlock({ p, extra }: { p: Provenance; extra: SourceRef[] }) {
  const { data: sources } = useSources();
  const refs = [...p.sources, ...extra];
  return (
    <Section title="Where this comes from">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-slate-500">Record confidence</span>
        <ConfidenceBadge level={p.confidence} />
      </div>
      {p.note && <p className="mb-2 text-xs text-slate-600">{p.note}</p>}
      <ul className="space-y-2">
        {refs.map((r, i) => {
          const s = sources?.find((x) => x.id === r.id);
          return (
            <li key={`${r.id}-${i}`} className="rounded border border-slate-200 p-2 text-xs">
              <p className="font-medium text-slate-800">{s?.title ?? r.id}</p>
              <p className="text-slate-500">
                {s?.publisher}
                {r.ref ? ` · ${r.ref}` : ""}
              </p>
              {s && (
                <a href={s.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-sky-700 hover:underline">
                  Open source <ExternalLink className="size-3" />
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function StudiesSection({ id, kind }: { id: string; kind: string }) {
  const c = useStudies((s) => s.n1?.cases.find((x) => x.id === id));
  const b = useStudies((s) => s.sc?.buses[id]);
  const index = useAssetIndex();
  const isBus = kind === "substation" || kind === "node";
  if (!c && !(isBus && b?.hasSource)) return null;
  return (
    <section className="rounded-md border border-violet-200 bg-violet-100/40 p-2.5">
      <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Studies <ConfidenceBadge level="simulated" />
      </h3>
      {c && (
        <>
          <Row label="If this trips">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-full" style={{ background: OUTCOME_COLOR[c.outcome] }} />
              {OUTCOME_LABEL[c.outcome]}
            </span>
          </Row>
          {c.lostLoadMw > 0.05 && <Row label="Load lost">{fmt(c.lostLoadMw, 1)} MW</Row>}
          {c.violations[0] && (
            <p className="text-xs text-slate-600">
              Worst: {index.get(c.violations[0].id)?.name ?? c.violations[0].id}{" "}
              {c.violations[0].kind === "overload" ? `${fmt(c.violations[0].value)}%` : `${fmt(c.violations[0].value, 3)} pu`}
              {c.violations.length > 1 && ` and ${c.violations.length - 1} more`}
            </p>
          )}
          <Link to="/contingency" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
            N-1 ranking →
          </Link>
        </>
      )}
      {isBus && b?.hasSource && (
        <>
          <Row label="Fault level">{fmt(b.skMva, 0)} MVA</Row>
          <Row label="I″k">{b.ikKa.map((k) => `${fmt(k.ka, 1)} kA @ ${k.kv}`).join(" · ")}</Row>
          <Link to="/short-circuit" search={{ bus: id }} className="mt-1 inline-block text-xs text-sky-700 hover:underline">
            Simulate a fault here →
          </Link>
        </>
      )}
    </section>
  );
}

function SimSection({ children, trend, trendLabel }: { children: ReactNode; trend?: string; trendLabel?: string }) {
  const status = useSim((s) => s.status);
  const result = useSim((s) => s.result);
  const values = useTrend(trend ?? null);
  if (!result) return null;
  return (
    <section className="rounded-md border border-violet-200 bg-violet-100/40 p-2.5">
      <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Live readings <LiveBadge className="normal-case" label="Simulated" />
        <span className="ml-auto font-normal normal-case text-slate-400">
          {status === "running" ? "solving…" : `${result.methodUsed.toUpperCase()}, ${result.inputs.demandPct}% demand`}
        </span>
      </h3>
      {trend && values.length > 1 && (
        <div className="mb-2 rounded border border-violet-200 bg-white px-2 py-1">
          <p className="text-[10px] text-slate-500">{trendLabel}, last 5 minutes</p>
          <Sparkline values={values} width={300} height={40} className="w-full text-sky-600" label={`${trendLabel}, last 5 minutes`} />
        </div>
      )}
      {children}
    </section>
  );
}

function LineSim({ l }: { l: Line }) {
  const r = useLive()?.lines[l.id];
  const out = useSim((s) => s.inputs.outages.includes(l.id));
  const toggle = useSim((s) => s.toggleOutage);
  const index = useAssetIndex();
  const fwd = (r?.pFromMw ?? 0) >= 0;
  return (
    <SimSection trend={r?.loadingPct != null ? `ld:${l.id}` : `p:${l.id}`} trendLabel={r?.loadingPct != null ? "Loading %" : "MW from end"}>
      {r?.energised ? (
        <>
          <Row label="Active power">
            {fmt(Math.abs(r.pFromMw), 1)} <span className="font-normal text-slate-500">MW</span>
          </Row>
          <Row label="Direction">
            <span className="font-normal">→ {index.get(fwd ? l.to : l.from)?.name}</span>
          </Row>
          <Row label="Reactive power (from end)">
            {fmt(r.qFromMvar, 1)} <span className="font-normal text-slate-500">MVAr</span>
          </Row>
          <Row label="Apparent power">
            {fmt(r.sMva, 1)} <span className="font-normal text-slate-500">MVA</span>
          </Row>
          <Row label="Loading">
            <span style={{ color: loadingColor(r.loadingPct) }}>{r.loadingPct === null ? "—" : `${fmt(r.loadingPct)}%`}</span>
          </Row>
          <Row label="Losses">
            {fmt(r.lossMw, 2)} <span className="font-normal text-slate-500">MW</span>
          </Row>
          {r.lengthEstimated && <p className="text-xs text-amber-800">Length not published; estimated from the endpoint positions.</p>}
        </>
      ) : (
        <p className="text-xs text-slate-600">{out ? "Switched out of service." : "Not energised in this case (no generation reaches it)."}</p>
      )}
      <Button variant="outline" className="mt-2 w-full" onClick={() => toggle(l.id)}>
        {out ? "Return to service and rerun" : "Take out of service and rerun"}
      </Button>
    </SimSection>
  );
}

function BusSim({ id }: { id: string; kv?: number }) {
  const live = useLive();
  const b = live?.buses[id];
  const transformers = live?.transformers;
  const toggle = useSim((s) => s.toggleOutage);
  if (!b) return null;
  const mine = Object.values(transformers ?? {}).filter((t) => t.sub === id);
  return (
    <SimSection trend={`v:${id}`} trendLabel="Voltage (pu)">
      {b.energised && b.vm !== null ? (
        <>
          {b.levels.map((lv) => (
            <Row key={lv.key} label={b.levels.length > 1 && lv.kv ? `Voltage ${lv.kv} kV` : "Voltage"}>
              {lv.vm !== null && lv.energised ? (
                <span className={lv.vm < 0.9 || lv.vm > 1.1 ? "text-amber-600" : ""}>
                  {fmt(lv.vm, 3)} <span className="font-normal text-slate-500">pu</span>
                  {lv.kv ? <span className="font-normal text-slate-500"> · {fmt(lv.vm * lv.kv, 1)} kV</span> : null}
                </span>
              ) : (
                <span className="font-normal text-slate-500">de-energised</span>
              )}
            </Row>
          ))}
          <Row label="Angle">{fmt(b.vaDeg, 2)}°</Row>
          <Row label="Load">
            {fmt(b.loadMw, 1)} <span className="font-normal text-slate-500">MW</span>
          </Row>
          {b.genMw > 0.05 && (
            <Row label="Generation">
              {fmt(b.genMw, 1)} <span className="font-normal text-slate-500">MW</span>
            </Row>
          )}
          {mine.length > 0 && (
            <div className="mt-2 border-t border-violet-200 pt-2">
              <p className="mb-1 text-xs font-medium text-slate-500">
                Transformers <ConfidenceBadge level="estimated" />
              </p>
              <ul className="space-y-1">
                {mine.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate" title={t.name}>
                      T{t.unit} {t.hvKv}/{t.lvKv} kV · {fmt(t.ratingMva, 0)} MVA
                    </span>
                    {t.loadingPct !== null ? (
                      <span className="font-mono" style={{ color: loadingColor(t.loadingPct) }}>
                        {fmt(t.loadingPct)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">{t.inService ? "dead" : "out"}</span>
                    )}
                    <button className="text-sky-700 hover:underline" onClick={() => toggle(t.id)}>
                      {t.inService ? "Trip" : "Restore"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-slate-600">
          {b.inModel ? "De-energised in this case: outages cut it off from all generation." : "No listed line reaches this substation, so it is not in the flow."}
        </p>
      )}
    </SimSection>
  );
}

function OpenSld({ id }: { id: string }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search as { asset?: string } });
  if (path === "/single-line" && search.asset === id) return null;
  return (
    <Link
      to="/single-line"
      search={{ asset: id }}
      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-slate-50"
    >
      <CircuitBoard className="size-4" /> Open single-line diagram
    </Link>
  );
}

function PlantSim({ p }: { p: Plant }) {
  const r = useLive()?.plants[p.id];
  const out = useSim((s) => s.inputs.plantOutages.includes(p.id));
  const toggle = useSim((s) => s.togglePlant);
  if (!r && !out) return null;
  if (out || !r)
    return (
      <SimSection>
        <p className="text-sm font-medium text-slate-700">Out of service (switched out by you).</p>
        <Button variant="outline" className="mt-2 w-full" onClick={() => toggle(p.id)}>
          Return to service
        </Button>
      </SimSection>
    );
  return (
    <SimSection trend={`p:${p.id}`} trendLabel="Output MW">
      <Row label="Dispatch">
        {fmt(r.dispatchMw, 1)} <span className="font-normal text-slate-500">MW</span>
      </Row>
      <Row label="Share of capacity">{p.capacityMw.value ? `${fmt((r.dispatchMw / p.capacityMw.value) * 100)}%` : "—"}</Row>
      {r.isSlack && <p className="text-xs text-slate-600">Slack plant: balances losses and any mismatch in its island.</p>}
      <Button variant="outline" className="mt-2 w-full" onClick={() => toggle(p.id)}>
        Take out of service
      </Button>
    </SimSection>
  );
}

export type { Asset };

// ---------- synthetic distribution feeders ----------

function FeederName({ id }: { id: string }) {
  const { net } = useDistribution();
  return <>{net?.byId.get(id)?.name ?? id}</>;
}

function FeederBody({ id }: { id: string }) {
  const { net, result, reliability, supplies } = useDistribution();
  const tripped = useDistScenario((s) => s.tripped.includes(id));
  const fault = useDistScenario((s) => s.fault);
  const toggleTrip = useDistScenario((s) => s.toggleTrip);
  const setFault = useDistScenario((s) => s.setFault);
  const select = useUi((s) => s.select);
  const f = net?.byId.get(id);
  if (!net) return <p className="text-slate-500">Generating the distribution network…</p>;
  if (!f) return <p className="text-slate-500">This feeder is not in the synthetic network.</p>;
  const r = result?.feeders.get(id);
  const rel = reliability?.feeder.get(id);
  const supply = supplies?.get(f.sub);
  const faultSec = fault ? f.sections.find((s) => s.id === fault) : undefined;
  const ff = faultSec ? feederFault(f, faultSec.id, supply) : null;
  return (
    <>
      <p className="rounded-md border border-dashed border-teal-300 bg-teal-50 px-3 py-2 text-xs text-teal-800">
        Generated from published totals and typical design values. Not a real route or a real asset.
      </p>
      <Section title="Feeder">
        <Row label="Grid substation">
          <button className="text-sky-700 hover:underline" onClick={() => select(f.sub, { focus: true })}>
            {f.subName}
          </button>
        </Row>
        <Row label="Region">
          <Link to="/distribution" search={{ region: f.region }} className="text-sky-700 hover:underline">
            {regionByCode.get(f.region)?.name ?? f.region}
          </Link>
        </Row>
        <Row label="Voltage">{f.kv} kV</Row>
        <Row label="Length">{fmt(f.lengthKm)} km in {f.sections.length} sections</Row>
        <Row label="Trunk conductor">{CONDUCTORS.trunk.name}</Row>
        <Row label="Rating">{fmt(f.ratingMva, 1)} MVA</Row>
        <Row label="Recloser">{f.recloserAt !== null ? `At the start of section ${f.recloserAt + 1}` : "None"}</Row>
        <Row label="Distribution transformers">{fmt(f.transformers)}</Row>
        <Row label="Customers">{fmt(f.customers)}</Row>
        <Row label="Peak load (published × share)">{fmt(f.peakMva, 1)} MVA</Row>
      </Section>
      <Section title="Load flow">
        {r ? (
          <>
            <Row label="State">{r.state === "on" ? "In service" : r.state === "tripped" ? "Tripped" : r.state === "faulted" ? "Faulted section isolated" : "No supply from grid"}</Row>
            <Row label="Load">{fmt(r.pMw, 2)} MW · {fmt(r.qMvar, 2)} MVAr</Row>
            <Row label="Highest section loading">
              <span className="inline-block size-2 rounded-full" style={{ background: loadingColor(r.maxLoadingPct) }} />
              {fmt(r.maxLoadingPct)}%
            </Row>
            <Row label="Busbar voltage">{r.vSend !== null ? `${fmt(r.vSend, 3)} pu` : "—"}</Row>
            <Row label="Lowest voltage">{r.minVm !== null ? `${fmt(r.minVm, 3)} pu` : "—"}</Row>
            <Row label="Losses">{fmt(r.lossesKw)} kW</Row>
            {r.customersOff > 0 && <Row label="Customers off">{fmt(r.customersOff)}</Row>}
          </>
        ) : (
          <p className="text-slate-500">Waiting for the load flow…</p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" className="h-7 px-2 text-xs" onClick={() => toggleTrip(id)}>
            {tripped ? "Restore feeder" : "Trip feeder"}
          </Button>
          <select
            aria-label="Fault on this feeder"
            className="h-7 rounded-md border border-slate-300 bg-white px-1 text-xs text-slate-700"
            value={faultSec?.id ?? ""}
            onChange={(e) => setFault(e.target.value || null)}
          >
            <option value="">{faultSec ? "Clear fault" : "Fault at…"}</option>
            {f.sections.map((s) => (
              <option key={s.id} value={s.id}>
                Section {s.idx + 1} · {s.trunk ? "trunk" : "spur"} · {fmt(s.lengthKm, 1)} km
              </option>
            ))}
          </select>
        </div>
        {ff && (
          <p className="mt-2 text-xs text-slate-600">
            Fault current {ff.ikKa !== null ? `${fmt(ff.ikKa, 2)} kA` : "unknown"}; the {ff.device === "recloser" ? "recloser" : "feeder breaker"} trips{" "}
            {fmt(ff.customersAtTrip)} customers, {fmt(ff.customersAfterSwitching)} stay off until repair.
          </p>
        )}
      </Section>
      <Section title="Protection (Estimated)">
        {feederRelaySettings(f.kv, f.ratingMva, f.recloserAt !== null).map((x) => (
          <Row key={x.label} label={x.label}>
            <span className="text-xs">{x.value}</span>
          </Row>
        ))}
      </Section>
      {rel && (
        <Section title="Reliability (placeholder)">
          <Row label="SAIFI" badge={<Badge variant="synthetic">Synthetic</Badge>}>{fmt(rel.saifi, 1)}</Row>
          <Row label="SAIDI">{fmt(rel.saidi)} min</Row>
        </Section>
      )}
    </>
  );
}

function SubstationFeeders({ s }: { s: Substation }) {
  const { net, result } = useDistribution();
  const fs = net?.bySub.get(s.id) ?? [];
  if (!fs.length) return null;
  const off = fs.filter((f) => (result?.feeders.get(f.id)?.state ?? "on") !== "on").length;
  return (
    <Section title="Distribution (synthetic)">
      <p className="text-slate-600">
        {fs.filter((f) => f.kv === 33).length} × 33 kV and {fs.filter((f) => f.kv === 11).length} × 11 kV feeders,{" "}
        {fmt(fs.reduce((a, f) => a + f.customers, 0))} customers{off ? `, ${off} out of service` : ""}.
      </p>
      <Link to="/distribution" search={{ region: s.region }} className="mt-1 inline-block text-xs text-sky-700 hover:underline">
        Open in the region explorer →
      </Link>
    </Section>
  );
}

// ---------- protection ----------

function ProtectionSection({ id }: { id: string }) {
  const prot = useProtection();
  if (!prot) return null;
  const { scheme, topo } = prot;
  let relays: Relay[] = scheme.byElement.get(id) ?? [];
  if (!relays.length) {
    // a substation: its busbars and the transformers it owns
    const trIds = new Set(topo.transformers.filter((t) => t.sub === id).map((t) => t.id));
    relays = (scheme.byAsset.get(id) ?? []).filter((r) => r.kind === "87B" || trIds.has(r.element));
  }
  if (!relays.length) return null;
  return (
    <Section title="Protection (Estimated)">
      <div className="space-y-1.5">
        {relays.map((r) => (
          <details key={r.id} className="rounded-md border border-slate-200 px-2 py-1">
            <summary className="cursor-pointer text-xs">
              <span className="mr-1.5 inline-block w-9 rounded bg-slate-100 text-center font-mono text-[10px]">{r.kind}</span>
              {r.name}
            </summary>
            <p className="mt-1 text-[11px] text-slate-500">{RELAY_LABEL[r.kind]}</p>
            {r.settings.map((x) => (
              <div key={x.label} className="flex justify-between gap-3 border-t border-slate-100 py-1 text-xs">
                <span className="text-slate-500">{x.label}</span>
                <span className="text-right">{x.value}</span>
              </div>
            ))}
          </details>
        ))}
      </div>
      <Link to="/short-circuit" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
        Simulate fault clearing →
      </Link>
    </Section>
  );
}
