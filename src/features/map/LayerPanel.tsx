import { useUi, type LayerKey } from "@/state/ui";
import { FUEL_COLORS, KV_COLORS } from "@/lib/grid";
import { Badge } from "@/components/ui/badge";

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
  return (
    <div className="w-60 rounded-lg border border-slate-200 bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Transmission lines</h3>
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
