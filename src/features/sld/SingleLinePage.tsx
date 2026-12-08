import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/data/api";
import { useAssetIndex } from "@/data";
import { Inspector } from "@/features/inspector/Inspector";
import { ConfidenceBadge } from "@/features/inspector/ConfidenceBadge";
import { useSim } from "@/state/sim";
import { useLive, useTrend } from "@/state/telemetry";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { Sparkline } from "@/components/scada/Sparkline";
import { useUi } from "@/state/ui";
import { KV_COLORS } from "@/lib/grid";
import { fmt } from "@/lib/utils";
import { LOADING_STOPS } from "@/features/simulation/loading";
import { buildPlantSld, buildSld } from "./layout";
import { buildTopology } from "@/sim/topology";
import { SldDiagram } from "./SldDiagram";

function Fact({ label, children, trend }: { label: string; children: ReactNode; trend?: string }) {
  const values = useTrend(trend ?? null);
  return (
    <div className="flex items-end justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="mt-0.5 font-mono text-sm font-semibold tabular">{children}</p>
      </div>
      {trend && <Sparkline values={values.slice(-120)} width={64} height={24} className="text-sky-600" label={`${label}, last 2 minutes`} />}
    </div>
  );
}

export function SingleLinePage() {
  const search = useSearch({ from: "/single-line" });
  const navigate = useNavigate({ from: "/single-line" });
  const { data: assets } = useAssets();
  const index = useAssetIndex();
  const { inputs, status, toggleOutage, togglePlant, clearOutages } = useSim();
  const result = useLive();
  const selectedId = useUi((s) => s.selectedId);
  const select = useUi((s) => s.select);
  const nameOf = (id: string) => index.get(id)?.name ?? id;

  const fallback = useMemo(() => {
    if (!assets) return undefined;
    // the busiest substation (most connected lines) makes a useful first view
    const degree = (id: string) => assets.lines.filter((l) => l.from === id || l.to === id).length;
    return [...assets.substations].sort((a, b) => degree(b.id) - degree(a.id))[0]?.id;
  }, [assets]);
  const assetId = search.asset && index.has(search.asset) ? search.asset : fallback;
  const asset = assetId ? index.get(assetId) : undefined;

  // Opening a diagram also shows that asset in the inspector.
  useEffect(() => {
    if (assetId && useUi.getState().selectedId !== assetId) select(assetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  const topo = useMemo(() => (assets ? buildTopology(assets) : null), [assets]);
  const model = useMemo(() => {
    if (!assets || !asset || !topo) return null;
    if (asset.kind === "plant")
      return buildPlantSld({ plant: asset, lines: assets.lines, result, plantOutages: inputs.plantOutages, nameOf });
    if (asset.kind === "substation" || asset.kind === "node")
      return buildSld({
        bus: asset,
        lines: assets.lines,
        plants: assets.plants,
        topo,
        result,
        outages: inputs.outages,
        plantOutages: inputs.plantOutages,
        nameOf,
      });
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, asset, topo, result, inputs.outages, inputs.plantOutages, index]);

  const onBreaker = ({ switchId, kind }: { switchId: string | null; kind: string }) => {
    if (!switchId) return;
    if (kind === "gen") togglePlant(switchId);
    else toggleOutage(switchId); // lines, transformers, shunts
  };

  const options = useMemo(() => {
    if (!assets) return null;
    const byName = <T extends { name: string }>(a: T[]) => [...a].sort((x, y) => x.name.localeCompare(y.name));
    return {
      substations: byName(assets.substations),
      plants: byName(assets.plants.filter((p) => p.connectsTo)),
      nodes: byName(assets.nodes.filter((n) => assets.lines.some((l) => l.from === n.id || l.to === n.id))),
    };
  }, [assets]);

  const busId = asset?.kind === "plant" ? asset.connectsTo : asset?.id;
  const br = busId ? result?.buses[busId] : undefined;
  const pr = asset?.kind === "plant" ? result?.plants[asset.id] : undefined;
  const outCount = inputs.outages.length + inputs.plantOutages.length;

  return (
    <div className="flex min-w-0 flex-1">
      <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold">Single-line diagram</h1>
              <ConfidenceBadge level="estimated" />
              <LiveBadge />
              {status === "running" && <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Running" />}
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              Generated from the model, with the current <Link to="/load-flow" className="text-sky-700 hover:underline">load flow</Link> drawn on
              top. Click a breaker to switch that line, transformer, shunt or generator out of service; the load flow reruns at once and every page updates.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Asset</span>
            <select
              value={assetId ?? ""}
              onChange={(e) => void navigate({ search: { asset: e.target.value } })}
              className="max-w-72 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
            >
              {options && (
                <>
                  <optgroup label="Grid substations">
                    {options.substations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.voltagesKv.join("/")} kV)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Power plants">
                    {options.plants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other line ends">
                    {options.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </optgroup>
                </>
              )}
            </select>
          </label>
        </header>

        <div role="note" className="rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm text-amber-950">
          <strong>Estimated arrangement.</strong> TANESCO does not publish busbar layouts, so every diagram uses a typical single busbar per
          voltage level with one bay per line from EWURA's Annex 21. Transformer count, ratings and impedances are not published: two units
          with typical impedance are assumed between adjacent levels, sized from the published installed MVA or a typical rating. Capacitor
          banks and line reactors are Estimated too.
          {asset?.kind === "plant" && " The plant is drawn as one equivalent unit; terminal voltage and step-up transformer are not published."}
        </div>

        {asset && (
          <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Fact label="Status">
              {br?.energised ? <span className="text-emerald-600">Energised</span> : <span className="text-red-600">De-energised</span>}
            </Fact>
            <Fact label="Voltage" trend={busId ? `v:${busId}` : undefined}>
              {br?.vm != null ? `${fmt(br.vm, 3)} pu` : "—"}
            </Fact>
            {asset.kind === "plant" ? (
              <>
                <Fact label="Dispatch" trend={`p:${asset.id}`}>{pr && !inputs.plantOutages.includes(asset.id) ? `${fmt(pr.dispatchMw, 1)} MW` : "0 MW"}</Fact>
                <Fact label="Capacity">{asset.capacityMw.value != null ? `${fmt(asset.capacityMw.value, 1)} MW` : "—"}</Fact>
              </>
            ) : (
              <>
                <Fact label="Load served" trend={busId ? `load:${busId}` : undefined}>{br ? `${fmt(br.energised ? br.loadMw : 0, 1)} MW` : "—"}</Fact>
                <Fact label="Generation here">{br ? `${fmt(br.genMw + 0, 1)} MW` : "—"}</Fact>
              </>
            )}
            <Fact label="Outages (whole grid)">
              {outCount}
              {outCount > 0 && (
                <Button variant="ghost" className="ml-1 px-1 py-0 text-xs font-normal" onClick={clearOutages}>
                  <RotateCcw className="size-3" /> restore all
                </Button>
              )}
            </Fact>
          </section>
        )}

        {model ? (
          <SldDiagram model={model} selectedId={selectedId} onBreaker={onBreaker} onSelect={(id) => select(id)} />
        ) : (
          <p className="text-sm text-slate-500">{assets ? "No diagram for this asset." : "Loading…"}</p>
        )}

        <section className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">Protection (Estimated)</p>
            <p className="max-w-64">
              <span className="font-mono text-violet-800">21</span> distance, <span className="font-mono text-violet-800">51</span> overcurrent,{" "}
              <span className="font-mono text-violet-800">87T</span> transformer and <span className="font-mono text-violet-800">87B</span> busbar
              differential, <span className="font-mono text-violet-800">81</span> frequency. Settings are in the inspector; the{" "}
              <Link to="/short-circuit" className="text-sky-700 hover:underline">
                fault page
              </Link>{" "}
              simulates how they clear a fault.
            </p>
          </div>
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">Breakers</p>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <svg width="16" height="16" aria-hidden>
                  <rect x="2" y="2" width="12" height="12" rx="2" fill="#dc2626" stroke="#dc2626" strokeWidth="2" />
                </svg>
                Closed
              </span>
              <span className="flex items-center gap-1.5">
                <svg width="16" height="16" aria-hidden>
                  <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="#16a34a" strokeWidth="2" />
                  <line x1="4" y1="12" x2="12" y2="4" stroke="#16a34a" strokeWidth="2" />
                </svg>
                Open
              </span>
              <span className="flex items-center gap-1.5">
                <svg width="26" height="8" aria-hidden>
                  <line x1="0" y1="4" x2="26" y2="4" stroke="#8a94a3" strokeWidth="2" strokeDasharray="5 4" />
                </svg>
                De-energised
              </span>
            </div>
          </div>
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">Voltage</p>
            <div className="flex items-center gap-3">
              {([400, 220, 132, 66] as const).map((kv) => (
                <span key={kv} className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-5 rounded" style={{ background: KV_COLORS[kv] }} />
                  {kv} kV
                </span>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">Line loading</p>
            <div className="flex items-center gap-3">
              {LOADING_STOPS.map(([v, color]) => (
                <span key={v} className="flex items-center gap-1.5">
                  <span className="inline-block size-2.5 rounded-full" style={{ background: color }} />
                  {v}%+
                </span>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">Flow</p>
            <p>▲ MW leaving the busbar · ▼ MW into the busbar</p>
            <p className="mt-1">Moving dashes show the direction of flow; faster means more heavily loaded. Values are simulated live.</p>
          </div>
        </section>
      </div>
      <Inspector />
    </div>
  );
}
