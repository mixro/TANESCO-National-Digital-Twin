import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FlaskConical, Play, RotateCcw, Square, Zap } from "lucide-react";
import type { EChartsCoreOption } from "echarts/core";
import { Button } from "@/components/ui/button";
import { EChart, useChartColors } from "@/components/EChart";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { SEVERITY, timeFmt } from "@/components/scada/severity";
import { useAssets } from "@/data/api";
import { useNameOf } from "@/data";
import { useProtection } from "@/state/protection";
import { useSim } from "@/state/sim";
import { trendWithTime, useTelemetry } from "@/state/telemetry";
import { injectNow, resetToNormal, runScenario, stopScenario, useLab } from "@/state/lab";
import { ACTION_LABEL, LAB_ASSUMPTIONS, SCENARIOS, type LabAction, type LabScenario, type ScenarioSeverity } from "@/sim/lab";
import { INTERCONNECTIONS } from "@/sim/interconnections";
import { LIMITS } from "@/sim/telemetry";
import { cn, fmt } from "@/lib/utils";
import { FREQ_TEXT, freqState } from "@/features/scada/StatusBar";

const SEV_CLASS: Record<ScenarioSeverity, string> = {
  Minor: "border-slate-300 text-slate-600",
  Major: "border-amber-500/60 text-amber-700 dark:text-amber-400",
  Severe: "border-red-500/60 text-red-600 dark:text-red-400",
};

function Panel({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-slate-200 bg-white", className)}>
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-wider text-slate-600">{title}</h2>
        <div className="ml-auto text-[11px] text-slate-500">{right}</div>
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

function describe(a: LabAction, nameOf: (id: string) => string): string {
  switch (a.kind) {
    case "tripLine":
    case "restoreLine":
    case "tripTransformer":
    case "tripPlant":
    case "restorePlant":
      return `${ACTION_LABEL[a.kind]}: ${nameOf(a.id)}`;
    case "busFault":
      return `Busbar fault: ${nameOf(a.asset)}${a.kv ? ` ${a.kv} kV` : ""}${a.busbarProtection === false ? " (87B out)" : ""}`;
    case "lineFault":
      return `Line fault: ${nameOf(a.line)} at ${Math.round(a.at * 100)}%`;
    case "demand":
      return `Demand to ${a.pct}%`;
    case "derate":
      return `${a.fuel} available ${Math.round(a.available * 100)}%`;
    case "exchange":
      return `Exchange ${nameOf(a.point)}: ${a.mw < 0 ? `import ${-a.mw}` : `export ${a.mw}`} MW`;
    case "interconnectorTrip":
      return `Interconnector trips: ${nameOf(a.line)}`;
    case "overloadProtection":
      return `Overload protection ${a.on ? "on" : "off"}`;
    case "note":
      return a.text;
  }
}

function ScenarioCard({ sc }: { sc: LabScenario }) {
  const nameOf = useNameOf();
  const active = useLab((s) => s.scenario?.id === sc.id);
  const status = useLab((s) => s.status);
  const stepsDone = useLab((s) => s.stepsDone);
  const startedAt = useLab((s) => s.startedAt);
  const at = useTelemetry((s) => s.at);
  const elapsed = active && startedAt ? Math.max(0, (Math.max(at, Date.now()) - startedAt) / 1000) : 0;
  const last = sc.steps.at(-1)?.atS ?? 0;
  return (
    <li className={cn("rounded-lg border bg-white p-3", active ? "border-violet-500/70 ring-1 ring-violet-500/40" : "border-slate-200")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
            {sc.name}
            <span className={cn("rounded-full border px-1.5 text-[10px] font-medium", SEV_CLASS[sc.severity])}>{sc.severity}</span>
            <span className="text-[10px] font-normal uppercase tracking-wider text-slate-400">{sc.category}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">{sc.description}</p>
        </div>
        <Button variant={active && status === "running" ? "outline" : "default"} className="shrink-0 px-2.5 py-1 text-xs" onClick={() => runScenario(sc)}>
          <Play className="size-3.5" /> {active ? "Run again" : "Run"}
        </Button>
      </div>
      {active && (
        <div className="mt-2">
          <div className="relative h-1.5 rounded bg-slate-100">
            <div className="h-full rounded bg-violet-500 transition-[width] duration-700" style={{ width: `${last ? Math.min(100, (elapsed / last) * 100) : 100}%` }} />
            {sc.steps.map((s, k) => (
              <span
                key={k}
                className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white", k < stepsDone ? "bg-violet-600" : "bg-slate-300")}
                style={{ left: `${last ? (s.atS / last) * 100 : 100}%` }}
                title={`t+${s.atS}s ${describe(s.action, nameOf)}`}
              />
            ))}
          </div>
          <ol className="mt-2 space-y-0.5 text-[11px]">
            {sc.steps.map((s, k) => (
              <li key={k} className={cn("flex gap-2", k < stepsDone ? "text-slate-900" : "text-slate-400")}>
                <span className="w-10 shrink-0 font-mono tabular">t+{s.atS}s</span>
                <span>{describe(s.action, nameOf)}</span>
              </li>
            ))}
          </ol>
          <p className="mt-1.5 text-[11px] text-violet-800">Watch: {sc.watch}</p>
        </div>
      )}
    </li>
  );
}

type Kind = LabAction["kind"];
const KINDS: Kind[] = ["tripLine", "tripTransformer", "tripPlant", "busFault", "lineFault", "demand", "derate", "exchange", "interconnectorTrip", "overloadProtection", "restoreLine", "restorePlant"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs">
      <span className="mb-0.5 block text-slate-500">{label}</span>
      {children}
    </label>
  );
}
const inputCls = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900";

function Injector() {
  const { data: assets } = useAssets();
  const prot = useProtection();
  const inputs = useSim((s) => s.inputs);
  const nameOf = useNameOf();
  const [kind, setKind] = useState<Kind>("tripLine");
  const [target, setTarget] = useState("");
  const [kv, setKv] = useState<string>("");
  const [num, setNum] = useState<number>(50);
  const [flag, setFlag] = useState(true);

  const byName = <T extends { name: string }>(a: T[]) => [...a].sort((x, y) => x.name.localeCompare(y.name));
  const options = useMemo(() => {
    if (!assets) return [];
    switch (kind) {
      case "tripLine":
      case "lineFault":
        return byName(assets.lines.filter((l) => !inputs.outages.includes(l.id))).map((l) => ({ id: l.id, label: `${l.name} (${l.kv} kV)` }));
      case "restoreLine":
        return inputs.outages.map((id) => ({ id, label: nameOf(id) }));
      case "tripTransformer":
        return (prot?.topo.transformers ?? []).filter((t) => !inputs.outages.includes(t.id)).map((t) => ({ id: t.id, label: t.name }));
      case "tripPlant":
        return byName(assets.plants.filter((p) => p.connectsTo && !inputs.plantOutages.includes(p.id))).map((p) => ({ id: p.id, label: `${p.name} (${fmt(p.capacityMw.value)} MW)` }));
      case "restorePlant":
        return inputs.plantOutages.map((id) => ({ id, label: nameOf(id) }));
      case "busFault":
        return byName(assets.substations.filter((s) => s.voltagesKv.length)).map((s) => ({ id: s.id, label: `${s.name} (${s.voltagesKv.join("/")} kV)` }));
      case "derate":
        return ["Hydro", "Gas", "Diesel"].map((f) => ({ id: f, label: f }));
      case "exchange":
      case "interconnectorTrip":
        return INTERCONNECTIONS.filter((ic) => ic.model).map((ic) => ({ id: ic.id, label: ic.name }));
      default:
        return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, assets, prot, inputs.outages, inputs.plantOutages]);
  const tgt = options.some((o) => o.id === target) ? target : (options[0]?.id ?? "");
  const kvs = kind === "busFault" ? (assets?.substations.find((s) => s.id === tgt)?.voltagesKv ?? []) : [];

  const build = (): LabAction | null => {
    const ic = INTERCONNECTIONS.find((x) => x.id === tgt);
    switch (kind) {
      case "tripLine":
      case "restoreLine":
      case "tripTransformer":
      case "tripPlant":
      case "restorePlant":
        return tgt ? { kind, id: tgt } : null;
      case "busFault":
        return tgt ? { kind, asset: tgt, kv: kv ? Number(kv) : kvs[0], busbarProtection: flag } : null;
      case "lineFault":
        return tgt ? { kind, line: tgt, at: num / 100, teleprotection: flag } : null;
      case "demand":
        return { kind, pct: num };
      case "derate":
        return { kind, fuel: tgt as "Hydro", available: num / 100 };
      case "exchange":
        return ic?.model ? { kind, point: ic.model.point, mw: num } : null;
      case "interconnectorTrip":
        return ic?.model?.line ? { kind, point: ic.model.point, line: ic.model.line } : null;
      case "overloadProtection":
        return { kind, on: flag };
      default:
        return null;
    }
  };
  const action = build();

  const pickKind = (k: Kind) => {
    setKind(k);
    setTarget("");
    setKv("");
    setFlag(true);
    setNum(k === "demand" ? Math.min(100, inputs.demandPct + 10) : k === "derate" ? 60 : k === "exchange" ? -150 : 50);
  };

  return (
    <div className="space-y-2">
      <Field label="Event">
        <select className={inputCls} value={kind} onChange={(e) => pickKind(e.target.value as Kind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {ACTION_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      {options.length > 0 && (
        <Field label={kind === "derate" ? "Fuel" : kind === "exchange" || kind === "interconnectorTrip" ? "Interconnector" : "Target"}>
          <select className={inputCls} value={tgt} onChange={(e) => setTarget(e.target.value)}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {(kind === "restoreLine" || kind === "restorePlant") && options.length === 0 && <p className="text-xs text-slate-500">Nothing is out of service.</p>}
      {kind === "busFault" && kvs.length > 1 && (
        <Field label="Busbar">
          <select className={inputCls} value={kv || String(kvs[0])} onChange={(e) => setKv(e.target.value)}>
            {kvs.map((v) => (
              <option key={v} value={v}>
                {v} kV
              </option>
            ))}
          </select>
        </Field>
      )}
      {(kind === "lineFault" || kind === "demand" || kind === "derate" || kind === "exchange") && (
        <Field
          label={
            kind === "lineFault"
              ? `Fault position: ${num}% from the "from" end`
              : kind === "demand"
                ? `Demand: ${num}% of published peaks (now ${inputs.demandPct}%)`
                : kind === "derate"
                  ? `Available: ${num}% of installed capacity`
                  : `Exchange: ${num < 0 ? `import ${-num}` : `export ${num}`} MW`
          }
        >
          <input
            type="range"
            className="w-full accent-violet-600"
            min={kind === "exchange" ? -500 : kind === "demand" ? 20 : kind === "derate" ? 0 : 1}
            max={kind === "exchange" ? 500 : kind === "demand" ? 110 : kind === "derate" ? 100 : 99}
            step={kind === "exchange" ? 10 : 1}
            value={num}
            onChange={(e) => setNum(Number(e.target.value))}
          />
        </Field>
      )}
      {(kind === "busFault" || kind === "lineFault" || kind === "overloadProtection") && (
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={flag} onChange={(e) => setFlag(e.target.checked)} />
          {kind === "busFault" ? "Busbar protection (87B) in service" : kind === "lineFault" ? "Teleprotection in service" : "Overload protection in service"}
        </label>
      )}
      <Button className="w-full bg-violet-700 text-[#fff] hover:bg-violet-800" disabled={!action} onClick={() => action && injectNow(action)}>
        <Zap className="size-4" /> Inject now
      </Button>
    </div>
  );
}

function MonitorChart() {
  const c = useChartColors();
  const at = useTelemetry((s) => s.at);
  const option = useMemo<EChartsCoreOption>(() => {
    const data = trendWithTime("sys:freq").slice(-150);
    const v = data.map((p) => p[1]).filter(Number.isFinite);
    const lo = Math.min(49.7, ...v);
    const hi = Math.max(50.3, ...v);
    return {
      animation: false,
      grid: { left: 46, right: 10, top: 12, bottom: 24 },
      tooltip: { trigger: "axis", backgroundColor: c.surface, borderColor: c.grid, textStyle: { color: c.text }, valueFormatter: (x: number) => `${x.toFixed(3)} Hz` },
      xAxis: { type: "time", axisLabel: { color: c.muted, formatter: (x: number) => timeFmt.format(x) }, axisLine: { lineStyle: { color: c.grid } }, splitLine: { show: false } },
      yAxis: {
        type: "value",
        min: Math.floor((lo - 0.05) * 10) / 10,
        max: Math.ceil((hi + 0.05) * 10) / 10,
        axisLabel: { color: c.muted, formatter: (x: number) => x.toFixed(1) },
        splitLine: { lineStyle: { color: c.grid } },
      },
      series: [
        {
          type: "line",
          name: "Frequency",
          data,
          showSymbol: false,
          lineStyle: { width: 2, color: c.series[0] },
          itemStyle: { color: c.series[0] },
          markArea: { silent: true, itemStyle: { color: c.grid, opacity: 0.5 }, data: [[{ yAxis: LIMITS.fWarn[0] }, { yAxis: LIMITS.fWarn[1] }]] },
          markLine: { silent: true, symbol: "none", label: { color: c.muted, formatter: "{b}" }, lineStyle: { color: c.critical, type: "dashed" }, data: [{ yAxis: 49, name: "UFLS 49.0" }] },
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, c]);
  return <EChart option={option} height={200} ariaLabel="System frequency, last 2.5 minutes" />;
}

function Monitor() {
  const live = useTelemetry((s) => s.live);
  const alarms = useTelemetry((s) => s.alarms);
  const r = live?.result;
  const fs = live ? freqState(live.frequencyHz) : "normal";
  const inputs = useSim((s) => s.inputs);
  const kpis: { label: string; value: string; cls?: string }[] = [
    { label: "Frequency", value: live ? `${live.frequencyHz.toFixed(3)} Hz` : "—", cls: cn(FREQ_TEXT[fs], fs === "critical" && "scada-blink") },
    { label: "Demand", value: `${fmt(r?.totals.loadMw)} MW` },
    { label: "Generation", value: `${fmt(r?.totals.genMw)} MW` },
    { label: "Unserved", value: `${fmt(r?.totals.unservedMw)} MW`, cls: (r?.totals.unservedMw ?? 0) > 1 ? "text-red-600 dark:text-red-400" : undefined },
    { label: "Overloaded", value: `${(r?.overloaded ?? 0) + (r?.overloadedTransformers ?? 0)}`, cls: (r?.overloaded ?? 0) > 0 ? "text-red-600 dark:text-red-400" : undefined },
    { label: "Alarms", value: `${alarms.filter((a) => a.severity === "critical").length} / ${alarms.length}` },
    { label: "Islands", value: `${r?.islands ?? "—"}` },
    { label: "Out of service", value: `${inputs.outages.length + inputs.plantOutages.length}` },
  ];
  return (
    <>
      <div className="grid grid-cols-4 gap-2">
        {kpis.map((k) => (
          <div key={k.label} className="rounded border border-slate-200 px-2 py-1.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">{k.label}</p>
            <p className={cn("font-mono text-sm font-semibold tabular text-slate-900", k.cls)}>{k.value}</p>
          </div>
        ))}
      </div>
      <MonitorChart />
      <p className="flex flex-wrap gap-3 text-xs">
        Watch it on:
        <Link to="/map" className="text-sky-700 hover:underline">
          National map
        </Link>
        <Link to="/overview" className="text-sky-700 hover:underline">
          System overview
        </Link>
        <Link to="/single-line" className="text-sky-700 hover:underline">
          Single-line diagrams
        </Link>
        <Link to="/load-flow" className="text-sky-700 hover:underline">
          Load flow
        </Link>
      </p>
    </>
  );
}

function SessionLog() {
  const events = useTelemetry((s) => s.events);
  const start = useLab((s) => s.sessionStart);
  const shown = events.filter((e) => !start || e.at >= start - 1000).slice(0, 60);
  return shown.length ? (
    <ul className="max-h-80 space-y-0.5 overflow-y-auto text-[12px]">
      {shown.map((e) => {
        const sev = SEVERITY[e.severity];
        return (
          <li key={e.id} className="flex items-start gap-2">
            <span className="w-16 shrink-0 font-mono text-[11px] tabular text-slate-500">{timeFmt.format(e.at)}</span>
            <sev.Icon className={cn("mt-0.5 size-3.5 shrink-0", sev.text)} aria-label={sev.label} />
            <span className={cn("min-w-0 flex-1", e.text.startsWith("Lab:") ? "text-violet-800" : "text-slate-800")}>{e.text}</span>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="py-4 text-center text-sm text-slate-500">Run a scenario or inject an event to see the sequence here.</p>
  );
}

export function LabPage() {
  const status = useLab((s) => s.status);
  const scenario = useLab((s) => s.scenario);
  const snapshot = useLab((s) => s.snapshot);
  const overload = useLab((s) => s.overloadProtection);
  const [cat, setCat] = useState<string>("All");
  const cats = ["All", ...new Set(SCENARIOS.map((s) => s.category))];
  const list = SCENARIOS.filter((s) => cat === "All" || s.category === cat);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1500px] space-y-3 p-4">
        <header className="flex flex-wrap items-center gap-3">
          <FlaskConical className="size-6 text-violet-700 dark:text-violet-400" />
          <div>
            <h1 className="text-lg font-semibold">Simulation lab</h1>
            <p className="text-xs text-slate-500">
              Run a predefined scenario or inject your own events. They act on the shared twin, so the map, overview, status bar, diagrams and alarms all respond.
            </p>
          </div>
          <LiveBadge className="ml-2" label="Simulated" />
          <div className="ml-auto flex items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium",
                status === "running" ? "border-violet-500/60 bg-violet-500/10 text-violet-800" : snapshot ? "border-amber-500/60 text-amber-700 dark:text-amber-400" : "border-slate-300 text-slate-600",
              )}
            >
              {status === "running" ? `Running: ${scenario?.name}` : snapshot ? "System disturbed by the lab" : "Normal operation"}
              {overload && " · overload protection on"}
            </span>
            <Button variant="outline" onClick={stopScenario} disabled={status !== "running"}>
              <Square className="size-3.5" /> Stop
            </Button>
            <Button variant="outline" onClick={resetToNormal} disabled={!snapshot}>
              <RotateCcw className="size-3.5" /> Reset to normal
            </Button>
          </div>
        </header>

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_480px]">
          <div className="space-y-3">
            <Panel
              title="Scenario library"
              right={
                <span className="flex gap-1">
                  {cats.map((c) => (
                    <button key={c} onClick={() => setCat(c)} className={cn("rounded px-1.5 py-0.5", cat === c ? "bg-sky-50 font-semibold text-sky-800" : "hover:bg-slate-100")}>
                      {c}
                    </button>
                  ))}
                </span>
              }
            >
              <ul className="grid gap-2 lg:grid-cols-2">
                {list.map((sc) => (
                  <ScenarioCard key={sc.id} sc={sc} />
                ))}
              </ul>
            </Panel>
            <Panel title="Sequence of events" right="this lab session">
              <SessionLog />
            </Panel>
          </div>
          <div className="space-y-3">
            <Panel title="Live system response" right={<span>simulated</span>}>
              <Monitor />
            </Panel>
            <Panel title="Inject an event" right="applies at once">
              <Injector />
            </Panel>
            <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">How the lab works</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {LAB_ASSUMPTIONS.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shown under the status bar on every page while the lab has disturbed the system. */
export function LabBanner() {
  const snapshot = useLab((s) => s.snapshot);
  const status = useLab((s) => s.status);
  const scenario = useLab((s) => s.scenario);
  const startedAt = useLab((s) => s.startedAt);
  const overload = useLab((s) => s.overloadProtection);
  const at = useTelemetry((s) => s.at);
  if (!snapshot) return null;
  const t = startedAt ? Math.max(0, Math.round((Math.max(at, startedAt) - startedAt) / 1000)) : null;
  return (
    <div role="status" className="flex h-8 shrink-0 items-center gap-3 border-b border-violet-500/40 bg-violet-600 px-4 text-xs text-[#fff] dark:bg-violet-900/70">
      <FlaskConical className="size-4" />
      <span className="font-semibold uppercase tracking-wider">Simulation lab</span>
      <span className="truncate">
        {status === "running" ? `Running "${scenario?.name}"` : scenario ? `"${scenario.name}" ${status}` : "Custom events injected"}
        {t !== null && ` · t+${t}s`}
        {overload && " · overload protection on"}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <Link to="/lab" className="rounded px-2 py-0.5 hover:bg-white/15">
          Open lab
        </Link>
        {status === "running" && (
          <button onClick={stopScenario} className="rounded px-2 py-0.5 hover:bg-white/15">
            Stop
          </button>
        )}
        <button onClick={resetToNormal} className="rounded bg-white/15 px-2 py-0.5 font-semibold hover:bg-white/25">
          Reset to normal
        </button>
      </div>
    </div>
  );
}
