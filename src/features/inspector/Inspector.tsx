import type { ReactNode } from "react";
import { X, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAssets, useSources } from "@/data/api";
import { useAssetIndex } from "@/data";
import { useUi } from "@/state/ui";
import { KIND_LABEL, KV_COLORS } from "@/lib/grid";
import { fmt } from "@/lib/utils";
import type { Asset, GridNode, Line, Plant, Provenance, SourceRef, Substation, Value } from "@/schemas/assets";
import { ConfidenceBadge, LocationBadge } from "./ConfidenceBadge";

export function Inspector() {
  const selectedId = useUi((s) => s.selectedId);
  const select = useUi((s) => s.select);
  const index = useAssetIndex();
  const asset = selectedId ? index.get(selectedId) : undefined;

  if (!selectedId) return null;

  return (
    <aside
      aria-label="Asset inspector"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-slate-200 bg-white"
    >
      <header className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {asset ? KIND_LABEL[asset.kind] : "Asset"}
          </p>
          <h2 className="truncate text-lg font-semibold leading-tight">{asset ? asset.name : selectedId}</h2>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">{selectedId}</p>
        </div>
        <Button variant="ghost" aria-label="Close inspector" onClick={() => select(null)}>
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-sm">
        {!asset && <p className="text-slate-500">This asset is not in the dataset.</p>}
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

export type { Asset };
