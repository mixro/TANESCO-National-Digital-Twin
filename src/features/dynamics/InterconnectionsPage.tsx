import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, fmt } from "@/lib/utils";
import { useSim } from "@/state/sim";
import { useLive } from "@/state/telemetry";
import { Stat } from "@/features/simulation/LoadFlowPage";
import { loadingColor } from "@/features/simulation/loading";
import { INTERCONNECTIONS, type Interconnection, type InterconnectionStatus } from "@/sim/interconnections";

const STATUS_CLASS: Record<InterconnectionStatus, string> = {
  Operational: "border-emerald-500 text-emerald-600",
  "Under construction": "border-sky-500 text-sky-700",
  Planned: "border-violet-200 text-violet-800",
  Proposed: "border-slate-300 text-slate-600",
  "Not yet verified": "border-dashed border-amber-300 text-amber-800",
};

const LIMIT = 500;
const NONE: Record<string, number> = {};

export function InterconnectionsPage() {
  const result = useSim((s) => s.result);
  const status = useSim((s) => s.status);
  const raw = useSim((s) => s.inputs.interchange);
  const interchange = raw ?? NONE;
  const setInputs = useSim((s) => s.setInputs);
  const set = (point: string, mw: number) => setInputs({ interchange: { ...interchange, [point]: mw } });
  const anySet = Object.values(interchange).some((v) => v);
  const net = result?.totals.exchangeMw ?? 0;

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">International interconnections</h1>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        Cross-border links with their status as reported by the cited sources, and the date of that status. Where the twin has a connection
        point, you can set a <strong>simulated</strong> import or export and see it in the{" "}
        <Link to="/load-flow" className="text-sky-700 hover:underline">
          load flow
        </Link>
        . Exchanges are not real schedules.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Net simulated exchange" value={`${net > 0 ? "+" : ""}${fmt(net)} MW`} sub={net > 0 ? "Export" : net < 0 ? "Import" : "None set"} />
        <Stat label="Domestic load served" value={`${fmt(result?.totals.loadMw)} MW`} sub={status === "running" ? "Solving…" : (result?.methodUsed.toUpperCase() ?? "")} />
        <Stat label="Generation" value={`${fmt(result?.totals.genMw)} MW`} />
        <Stat label="Overloaded lines" value={result?.overloaded ?? "—"} tone={result?.overloaded ? "bad" : undefined} sub={result?.converged === false ? "AC did not converge" : undefined} />
      </div>
      {anySet && (
        <Button variant="outline" className="mt-3 h-7 px-2 text-xs" onClick={() => setInputs({ interchange: {} })}>
          Set every exchange to zero
        </Button>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {INTERCONNECTIONS.map((ic) => (
          <Card key={ic.id} ic={ic} mw={ic.model ? (interchange[ic.model.point] ?? 0) : 0} onSet={set} />
        ))}
      </div>
    </div>
  );
}

function Card({ ic, mw, onSet }: { ic: Interconnection; mw: number; onSet: (point: string, mw: number) => void }) {
  const result = useLive();
  const line = ic.model?.line ? result?.lines[ic.model.line] : undefined;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{ic.name}</h2>
        <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[ic.status])}>{ic.status}</span>
        <span className="text-xs text-slate-500">as of {ic.statusAsOf}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {ic.kv ? `${ic.kv} kV · ` : ""}
        {ic.route}
      </p>
      <p className="mt-2 text-sm text-slate-700">{ic.detail}</p>
      {ic.sources.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs">
          {ic.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                {s.publisher}: {s.title}
              </a>{" "}
              <span className="text-slate-500">({s.date})</span>
            </li>
          ))}
        </ul>
      )}
      {ic.model ? (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-sm">
            <Badge variant="simulated">Simulated exchange</Badge>
            <span className="ml-auto font-mono">{mw > 0 ? `Export ${fmt(mw)} MW` : mw < 0 ? `Import ${fmt(-mw)} MW` : "0 MW"}</span>
          </div>
          <input
            type="range"
            aria-label={`Simulated exchange on ${ic.name}, MW (negative = import)`}
            min={-LIMIT}
            max={LIMIT}
            step={10}
            value={mw}
            onChange={(e) => onSet(ic.model!.point, Number(e.target.value))}
            className="mt-2 w-full accent-slate-800"
          />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>Import {LIMIT} MW</span>
            <span>0</span>
            <span>Export {LIMIT} MW</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">{ic.model.note}</p>
          {line && ic.model.line && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
              <span className="inline-block size-2 rounded-full" style={{ background: loadingColor(line.loadingPct) }} />
              <Link to="/map" search={{ asset: ic.model.line }} className="text-sky-700 hover:underline">
                {ic.model.line}
              </Link>
              {line.inService ? ` · ${fmt(Math.abs(line.pFromMw))} MW · ${fmt(line.loadingPct)}% loaded` : " · out of service"}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-500">No connection point in the twin yet, so no exchange can be simulated.</p>
      )}
    </section>
  );
}
