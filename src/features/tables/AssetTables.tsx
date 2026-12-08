import { useMemo, useState, type ReactNode } from "react";
import { useAssets } from "@/data/api";
import { useAssetIndex } from "@/data";
import { KV_COLORS } from "@/lib/grid";
import { cn, fmt } from "@/lib/utils";
import { useLive } from "@/state/telemetry";
import { loadingColor } from "@/features/simulation/loading";
import { Badge } from "@/components/ui/badge";
import type { Line, Plant, Substation, Value } from "@/schemas/assets";
import { ConfidenceBadge, LocationBadge } from "@/features/inspector/ConfidenceBadge";
import { DataTable, columnHelper } from "./DataTable";

function Num({ v, digits = 0 }: { v: Value; digits?: number }) {
  return (
    <span className={v.confidence === "estimated" ? "text-amber-800" : v.value === null ? "text-slate-400" : ""} title={v.note}>
      {fmt(v.value, digits)}
    </span>
  );
}

function KvDot({ kv }: { kv: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block size-2.5 rounded-full" style={{ background: KV_COLORS[kv as 400] ?? KV_COLORS[0] }} />
      {kv}
    </span>
  );
}

function Filters({ children }: { children: ReactNode }) {
  return <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">{children}</div>;
}

function TextFilter({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-64 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
    />
  );
}

function Select({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: string[]; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
    >
      <option value="">{label}: all</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

// ---------------- live (simulated) cells ----------------
function LiveHead({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1" title="Simulated live reading">
      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
      {children}
    </span>
  );
}

function LiveLineMw({ id }: { id: string }) {
  const r = useLive()?.lines[id];
  if (!r) return <span className="text-slate-400">—</span>;
  if (!r.energised) return <span className="text-slate-400">{r.inService ? "dead" : "open"}</span>;
  return <span className="font-mono tabular">{fmt(Math.abs(r.pFromMw), 1)}</span>;
}

function LiveLineLoading({ id }: { id: string }) {
  const r = useLive()?.lines[id];
  if (!r?.energised || r.loadingPct === null) return <span className="text-slate-400">—</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-mono tabular", r.loadingPct > 100 && "scada-blink font-semibold")}>
      <span className="inline-block size-2 rounded-full" style={{ background: loadingColor(r.loadingPct) }} aria-hidden />
      {fmt(r.loadingPct)}
    </span>
  );
}

function LiveBusV({ id }: { id: string }) {
  const b = useLive()?.buses[id];
  if (!b?.inModel) return <span className="text-slate-400">—</span>;
  if (!b.energised || b.vm === null) return <span className="font-semibold text-red-600 dark:text-red-400">dead</span>;
  const bad = b.vm < 0.95 || b.vm > 1.05;
  return <span className={cn("font-mono tabular", bad && "text-amber-600 dark:text-amber-400")}>{b.vm.toFixed(3)}</span>;
}

function LiveBusLoad({ id }: { id: string }) {
  const b = useLive()?.buses[id];
  if (!b?.inModel || !b.energised) return <span className="text-slate-400">—</span>;
  return <span className="font-mono tabular">{fmt(b.loadMw, 1)}</span>;
}

function LivePlantMw({ id }: { id: string }) {
  const p = useLive()?.plants[id];
  if (!p) return <span className="text-slate-400">—</span>;
  if (!p.inService) return <span className="text-slate-400">off</span>;
  return <span className="font-mono tabular">{fmt(p.dispatchMw, 1)}</span>;
}

// ---------------- substations ----------------
const ss = columnHelper<Substation>();
const substationColumns = [
  ss.accessor("name", { header: "Substation" }),
  ss.accessor("id", { header: "ID", cell: (c) => <span className="font-mono text-xs text-slate-500">{c.getValue()}</span> }),
  ss.accessor("regionAsPublished", { header: "Region (EWURA)" }),
  ss.accessor((r) => r.voltagesKv[0] ?? 0, {
    id: "maxKv",
    header: "Highest kV",
    cell: (c) => (c.getValue() ? <KvDot kv={c.getValue()} /> : <span className="text-slate-400">—</span>),
  }),
  ss.accessor((r) => r.installedMva.value ?? -1, { id: "installed", header: "Installed MVA", cell: (c) => <Num v={c.row.original.installedMva} /> }),
  ss.accessor((r) => r.peakLoadMva.value ?? -1, { id: "peak", header: "Peak MVA", cell: (c) => <Num v={c.row.original.peakLoadMva} digits={1} /> }),
  ss.accessor((r) => r.loadingPct.value ?? -1, {
    id: "loading",
    header: "Loading %",
    cell: (c) => {
      const v = c.row.original.loadingPct.value;
      return <span className={v !== null && v > 90 ? "font-semibold text-red-600" : ""}>{fmt(v, 1)}</span>;
    },
  }),
  ss.accessor("id", { id: "liveV", header: () => <LiveHead>V pu</LiveHead>, enableSorting: false, cell: (c) => <LiveBusV id={c.getValue()} /> }),
  ss.accessor("id", { id: "liveLoad", header: () => <LiveHead>Load MW</LiveHead>, enableSorting: false, cell: (c) => <LiveBusLoad id={c.getValue()} /> }),
  ss.accessor((r) => (r.n1Secure ? 1 : 0), { id: "n1", header: "N-1", cell: (c) => (c.getValue() ? "Yes" : "—") }),
  ss.accessor((r) => r.location.precision, { id: "loc", header: "Location", cell: (c) => <LocationBadge precision={c.row.original.location.precision} /> }),
];

export function SubstationsTable() {
  const { data, isLoading } = useAssets();
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("");
  const rows = useMemo(
    () =>
      (data?.substations ?? []).filter(
        (s) =>
          (!region || s.regionAsPublished === region) &&
          (!q || `${s.name} ${s.id} ${s.nameAsPublished}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [data, q, region],
  );
  const regions = useMemo(() => [...new Set((data?.substations ?? []).map((s) => s.regionAsPublished))].sort(), [data]);
  if (isLoading) return <p className="text-slate-500">Loading…</p>;
  const total = rows.reduce((a, s) => a + (s.installedMva.value ?? 0), 0);
  return (
    <>
      <Filters>
        <TextFilter value={q} onChange={setQ} placeholder="Filter by name or ID" />
        <Select value={region} onChange={setRegion} options={regions} label="Region" />
        <span className="ml-auto text-slate-500">
          {rows.length} substations · {fmt(total)} MVA installed · values <ConfidenceBadge level="published" /> from EWURA Annex 22
        </span>
      </Filters>
      <DataTable data={rows} columns={substationColumns} />
    </>
  );
}

// ---------------- lines ----------------
const ln = columnHelper<Line>();
function EndpointName({ id }: { id: string }) {
  const index = useAssetIndex();
  return <>{index.get(id)?.name ?? id}</>;
}
const lineColumns = [
  ln.accessor("nameAsPublished", { header: "Line (as published)" }),
  ln.accessor("kv", { header: "kV", cell: (c) => <KvDot kv={c.getValue()} /> }),
  ln.accessor("from", { header: "From", cell: (c) => <EndpointName id={c.getValue()} /> }),
  ln.accessor("to", { header: "To", cell: (c) => <EndpointName id={c.getValue()} /> }),
  ln.accessor((r) => r.lengthKm.value ?? -1, { id: "length", header: "Length km", cell: (c) => <Num v={c.row.original.lengthKm} digits={2} /> }),
  ln.accessor((r) => r.capacityMw.value ?? -1, { id: "cap", header: "Capacity MW", cell: (c) => <Num v={c.row.original.capacityMw} digits={1} /> }),
  ln.accessor("id", { id: "liveMw", header: () => <LiveHead>Flow MW</LiveHead>, enableSorting: false, cell: (c) => <LiveLineMw id={c.getValue()} /> }),
  ln.accessor("id", { id: "liveLoading", header: () => <LiveHead>Loading %</LiveHead>, enableSorting: false, cell: (c) => <LiveLineLoading id={c.getValue()} /> }),
  ln.accessor((r) => r.outageCount.value ?? -1, { id: "outages", header: "Outages", cell: (c) => <Num v={c.row.original.outageCount} /> }),
  ln.accessor((r) => r.outageMinutes.value ?? -1, { id: "mins", header: "Outage min", cell: (c) => <Num v={c.row.original.outageMinutes} /> }),
  ln.accessor("geometry", {
    header: "On map",
    cell: (c) =>
      c.getValue() === "schematic" ? <Badge variant="approximate">Schematic</Badge> : <Badge variant="unknown">Not drawn</Badge>,
  }),
];

export function LinesTable() {
  const { data, isLoading } = useAssets();
  const [q, setQ] = useState("");
  const [kv, setKv] = useState("");
  const rows = useMemo(
    () =>
      (data?.lines ?? []).filter(
        (l) => (!kv || String(l.kv) === kv) && (!q || `${l.name} ${l.nameAsPublished} ${l.id}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [data, q, kv],
  );
  if (isLoading) return <p className="text-slate-500">Loading…</p>;
  const km = rows.reduce((a, l) => a + (l.lengthKm.value ?? 0), 0);
  return (
    <>
      <Filters>
        <TextFilter value={q} onChange={setQ} placeholder="Filter by name or ID" />
        <Select value={kv} onChange={setKv} options={["400", "220", "132", "66"]} label="Voltage" />
        <span className="ml-auto text-slate-500">
          {rows.length} lines · {fmt(km)} km route length · values <ConfidenceBadge level="published" /> from EWURA Annex 21
        </span>
      </Filters>
      <DataTable data={rows} columns={lineColumns} />
    </>
  );
}

// ---------------- plants ----------------
const pp = columnHelper<Plant>();
const plantColumns = [
  pp.accessor("name", { header: "Plant" }),
  pp.accessor("fuel", { header: "Fuel" }),
  pp.accessor((r) => r.capacityMw.value ?? -1, { id: "cap", header: "Capacity MW", cell: (c) => <Num v={c.row.original.capacityMw} digits={2} /> }),
  pp.accessor("id", { id: "liveMw", header: () => <LiveHead>Output MW</LiveHead>, enableSorting: false, cell: (c) => <LivePlantMw id={c.getValue()} /> }),
  pp.accessor("ownership", { header: "Ownership" }),
  pp.accessor("grid", { header: "Grid" }),
  pp.accessor("connectsTo", { header: "Connects to (assumed)", cell: (c) => (c.getValue() ? <EndpointName id={c.getValue() as string} /> : "—") }),
];

export function PlantsTable() {
  const { data, isLoading } = useAssets();
  if (isLoading) return <p className="text-slate-500">Loading…</p>;
  const rows = data?.plants ?? [];
  return (
    <>
      <Filters>
        <span className="text-slate-500">
          {rows.length} major plants ({fmt(rows.reduce((a, p) => a + (p.capacityMw.value ?? 0), 0), 0)} MW) from EWURA Annex 20. Smaller IPPs, own-use and
          off-grid plants are not imported yet.
        </span>
      </Filters>
      <DataTable data={rows} columns={plantColumns} />
    </>
  );
}
