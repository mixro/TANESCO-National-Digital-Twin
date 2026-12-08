import { useUi, type LayerKey } from "@/state/ui";
import { FUEL_COLORS, KV_COLORS } from "@/lib/grid";
import { Badge } from "@/components/ui/badge";
import { Link } from "@tanstack/react-router";
import { useSim } from "@/state/sim";
import { LOADING_STOPS } from "@/features/simulation/loading";
import { fmt } from "@/lib/utils";
import { useStudies } from "@/state/studies";
import { OUTCOMES, OUTCOME_COLOR, OUTCOME_SHORT } from "@/features/studies/outcomes";

const VOLTAGE: { key: LayerKey; kv: 400 | 220 | 132 | 66; label: string }[] = [
  { key: "kv400", kv: 400, label: "400 kV" },
  { key: "kv220", kv: 220, label: "220 kV" },
  { key: "kv132", kv: 132, label: "132 kV" },
  { key: "kv66", kv: 66, label: "66 kV (sub-transmission)" },
];

const OTHER: { key: LayerKey; label: string }[] = [
  { key: "plants", label: "Power plants" },
  { key: "regions", label: "Region boundaries" },
  { key: "labels", label: "Labels" },
];

export function LayerPanel() {
  const layers = useUi((s) => s.layers);
  const toggle = useUi((s) => s.toggleLayer);
  const { colourByLoading, setColourByLoading, result, inputs, clearOutages, status } = useSim();
  const { colourByN1, setColourByN1, n1, n1Status } = useStudies();
  return (
    <div className="max-h-[calc(100vh-7rem)] w-60 overflow-y-auto rounded-lg border border-slate-200 bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Load flow <Badge variant="simulated">Simulated</Badge>
      </h3>
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={colourByLoading} onChange={(e) => {
            setColourByLoading(e.target.checked);
            if (e.target.checked) setColourByN1(false);
          }} className="accent-slate-800" />
        Colour lines by loading
      </label>
      {colourByLoading && (
        <div className="mt-1.5">
          <div
            className="h-2 w-full rounded"
            style={{ background: `linear-gradient(to right, ${LOADING_STOPS.map(([v, c]) => `${c} ${(v / 120) * 100}%`).join(", ")})` }}
          />
          <div className="mt-0.5 flex justify-between text-[10px] text-slate-500">
            <span>0%</span>
            <span>50%</span>
            <span>80%</span>
            <span>100%</span>
            <span>120%+</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Chevrons show the direction of active power. Grey = out of service.</p>
        </div>
      )}
      {result && (
        <p className="mt-1.5 text-xs text-slate-600">
          {status === "running" ? "Solving…" : `${result.methodUsed.toUpperCase()} · ${fmt(result.totals.loadMw)} MW load · ${result.overloaded} overloaded`}
          {inputs.outages.length + inputs.plantOutages.length > 0 && (
            <>
              {" · "}
              {inputs.outages.length + inputs.plantOutages.length} out{" "}
              <button className="text-sky-700 hover:underline" onClick={clearOutages}>
                restore
              </button>
            </>
          )}
        </p>
      )}
      <Link to="/load-flow" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
        Scenarios and results →
      </Link>

      <h3 className="mb-2 mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        N-1 contingency <Badge variant="simulated">Simulated</Badge>
      </h3>
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={colourByN1} onChange={(e) => setColourByN1(e.target.checked)} className="accent-slate-800" />
        Colour lines by outage impact
      </label>
      {colourByN1 && (
        <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
          <p className="text-slate-500">What happens if this line trips:</p>
          {OUTCOMES.map((o) => (
            <p key={o} className="flex items-center gap-1.5">
              <span className="inline-block h-1 w-5 rounded" style={{ background: OUTCOME_COLOR[o] }} />
              {OUTCOME_SHORT[o]}
              {n1 && <span className="ml-auto font-mono text-slate-500">{n1.cases.filter((c) => c.kind === "line" && c.outcome === o).length}</span>}
            </p>
          ))}
          {n1Status === "running" && <p className="text-slate-500">Screening…</p>}
        </div>
      )}
      <Link to="/contingency" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
        Ranked contingency list →
      </Link>

      <h3 className="mb-2 mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Distribution <Badge variant="synthetic">Synthetic</Badge>
      </h3>
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={layers.feeders} onChange={() => toggle("feeders")} className="accent-slate-800" />
        33 kV and 11 kV feeders
      </label>
      <p className="mt-1 text-xs text-slate-500">
        Generated, <strong>not real routes</strong>. Feeders appear from zoom 8, transformer clusters from zoom 10, coloured by loading.
      </p>
      <Link to="/distribution" className="mt-1 inline-block text-xs text-sky-700 hover:underline">
        Region explorer →
      </Link>

      <h3 className="mb-2 mt-3 border-t border-slate-100 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Transmission lines</h3>
      <ul className="space-y-1">
        {VOLTAGE.map((v) => (
          <li key={v.key}>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={layers[v.key]} onChange={() => toggle(v.key)} className="accent-slate-800" />
              <span className="inline-block h-1 w-6 rounded" style={{ background: KV_COLORS[v.kv] }} />
              {v.label}
            </label>
          </li>
        ))}
      </ul>
      <h3 className="mb-2 mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Other layers</h3>
      <ul className="space-y-1">
        {OTHER.map((o) => (
          <li key={o.key}>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={layers[o.key]} onChange={() => toggle(o.key)} className="accent-slate-800" />
              {o.label}
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-600">
        <p className="mb-1 font-medium text-slate-500">Substations are coloured by highest connected voltage.</p>
        <div className="flex flex-wrap gap-x-2 gap-y-1">
          {Object.entries(FUEL_COLORS)
            .filter(([f]) => ["Hydro", "Gas", "Diesel"].includes(f))
            .map(([f, c]) => (
              <span key={f} className="inline-flex items-center gap-1">
                <span className="inline-block size-2.5 rounded-full border border-slate-700" style={{ background: c }} /> {f}
              </span>
            ))}
        </div>
        <p className="mt-2 flex items-center gap-1">
          <Badge variant="approximate">Approximate</Badge> All positions are town-level.
        </p>
        <p className="mt-1">Dashed lines are straight schematic links, not real routes.</p>
      </div>
    </div>
  );
}
