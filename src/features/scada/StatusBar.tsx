import { useEffect, useMemo, useState } from "react";
import { Bell, Menu, Pause, Play, ScrollText } from "lucide-react";
import { Logo } from "@/components/Logo";
import { toggleMenu, useMenu } from "@/state/menu";
import { useAssets } from "@/data/api";
import { useTelemetry, useTrend } from "@/state/telemetry";
import { LIMITS } from "@/sim/telemetry";
import { Sparkline } from "@/components/scada/Sparkline";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { dateFmt, timeFmt } from "@/components/scada/severity";
import { cn, fmt } from "@/lib/utils";
import { loadingColor } from "@/features/simulation/loading";

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="text-right leading-tight" aria-label="Time in Tanzania (EAT)">
      <p className="font-mono text-base font-semibold tabular text-slate-900">{timeFmt.format(now)}</p>
      <p className="text-[10px] text-slate-500">
        {dateFmt.format(now)} · EAT
      </p>
    </div>
  );
}

export function freqState(f: number): "normal" | "warning" | "critical" {
  if (f < LIMITS.fAlarm[0] || f > LIMITS.fAlarm[1]) return "critical";
  if (f < LIMITS.fWarn[0] || f > LIMITS.fWarn[1]) return "warning";
  return "normal";
}

export const FREQ_TEXT = { normal: "text-emerald-600 dark:text-emerald-400", warning: "text-amber-600 dark:text-amber-400", critical: "text-red-600 dark:text-red-400" };

function Kpi({ label, value, unit, trend, color, sub, wide }: { label: string; value: string; unit: string; trend?: number[]; color?: string; sub?: string; wide?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2 border-l border-slate-200 px-3", wide && "min-w-40")}>
      <div className="leading-tight">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p className={cn("font-mono text-[15px] font-semibold tabular", color ?? "text-slate-900")}>
          {value}
          <span className="ml-1 text-[11px] font-normal text-slate-500">{unit}</span>
        </p>
        {sub && <p className="text-[10px] text-slate-500">{sub}</p>}
      </div>
      {trend && <Sparkline values={trend.slice(-90)} width={54} height={22} className="hidden text-sky-600 2xl:block" />}
    </div>
  );
}

export function StatusBar() {
  const live = useTelemetry((s) => s.live);
  const paused = useTelemetry((s) => s.paused);
  const setPaused = useTelemetry((s) => s.setPaused);
  const alarms = useTelemetry((s) => s.alarms);
  const panel = useTelemetry((s) => s.panel);
  const setPanel = useTelemetry((s) => s.setPanel);
  const { data: assets } = useAssets();
  const mobileOpen = useMenu((s) => s.mobileOpen);
  const collapsed = useMenu((s) => s.collapsed);
  const fTrend = useTrend("sys:freq");
  const lTrend = useTrend("sys:load");
  const gTrend = useTrend("sys:gen");

  const r = live?.result;
  const reserve = useMemo(() => {
    if (!r || !assets) return null;
    let cap = 0;
    for (const p of assets.plants) if (r.plants[p.id]?.inService) cap += p.capacityMw.value ?? 0;
    return cap - r.totals.genMw;
  }, [r, assets]);

  const crit = alarms.filter((a) => a.severity === "critical");
  const warn = alarms.filter((a) => a.severity === "warning");
  const unackedCrit = crit.some((a) => !a.acked);
  const unackedWarn = warn.some((a) => !a.acked);
  const f = live?.frequencyHz;
  const fs = f === undefined ? "normal" : freqState(f);

  return (
    <header className="flex h-14 shrink-0 items-center border-b border-slate-200 bg-white dark:bg-(--surface-sidebar)">
      <div className={cn("flex shrink-0 items-center gap-2 pl-1.5 pr-3 md:pl-2", !collapsed && "md:w-60")}>
        <button
          onClick={toggleMenu}
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Menu"
          title="Menu"
          aria-controls="side-menu"
          aria-expanded={mobileOpen || undefined}
        >
          <Menu className="size-5" />
        </button>
        <Logo className="size-7" />
        <div className="leading-tight">
          <p className="hidden text-sm font-semibold sm:block">Tanzania Grid Twin</p>
          <p className="hidden text-[10px] uppercase tracking-wider text-slate-500 sm:block">Control room view</p>
        </div>
      </div>
      <div className="no-scrollbar flex min-w-0 flex-1 items-center overflow-x-auto" aria-live="off">
        <div className={cn("flex items-center gap-2 border-l border-slate-200 px-3")} title="System frequency (simulated)">
          <div className="leading-tight">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Frequency</p>
            <p className={cn("font-mono text-lg font-bold tabular", FREQ_TEXT[fs], fs === "critical" && "scada-blink")}>
              {f === undefined ? "—" : f.toFixed(3)}
              <span className="ml-1 text-[11px] font-normal text-slate-500">Hz</span>
            </p>
          </div>
          <Sparkline values={fTrend.slice(-120)} width={64} height={26} band={[49.95, 50.05]} className={cn("hidden xl:block", FREQ_TEXT[fs])} label="Frequency, last 2 minutes" />
        </div>
        <Kpi label="Demand" value={fmt(r?.totals.loadMw)} unit="MW" trend={lTrend} />
        <Kpi label="Generation" value={fmt(r?.totals.genMw)} unit="MW" trend={gTrend} />
        <Kpi label="Losses" value={fmt(r?.totals.lossesMw, 1)} unit="MW" />
        <Kpi
          label="Net exchange"
          value={r ? fmt(Math.abs(r.totals.exchangeMw)) : "—"}
          unit={r && Math.abs(r.totals.exchangeMw) >= 0.5 ? (r.totals.exchangeMw > 0 ? "MW out" : "MW in") : "MW"}
        />
        <Kpi label="Reserve" value={fmt(reserve)} unit="MW" color={reserve !== null && reserve < 100 ? "text-amber-600 dark:text-amber-400" : undefined} />
        <Kpi
          label="Max line"
          value={r?.maxLoading ? fmt(r.maxLoading.pct) : "—"}
          unit="%"
        />
        {r?.maxLoading && <span className="-ml-2 mr-2 inline-block size-2 rounded-full" style={{ background: loadingColor(r.maxLoading.pct) }} aria-hidden />}
      </div>
      <div className="flex shrink-0 items-center gap-2 px-2 sm:gap-3 sm:px-3">
        <button
          onClick={() => setPanel(panel === "alarms" ? null : "alarms")}
          className={cn(
            "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-semibold",
            unackedCrit ? "border-red-500/60 bg-red-500/10" : "border-slate-200 hover:bg-slate-100",
          )}
          aria-label={`Alarms: ${crit.length} alarms, ${warn.length} warnings`}
          aria-expanded={panel === "alarms"}
        >
          <Bell className={cn("size-4", unackedCrit ? "scada-blink text-red-600 dark:text-red-400" : "text-slate-500")} />
          <span className={cn("rounded px-1.5 py-0.5 font-mono tabular text-[#fff]", crit.length ? "bg-red-600 dark:bg-red-500" : "bg-slate-400")}>{crit.length}</span>
          <span className={cn("rounded px-1.5 py-0.5 font-mono tabular", warn.length ? "bg-amber-500 text-amber-950 dark:text-[#1d1610]" : "bg-slate-200 text-slate-600", unackedWarn && !unackedCrit && "scada-blink")}>
            {warn.length}
          </span>
        </button>
        <button
          onClick={() => setPanel(panel === "events" ? null : "events")}
          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
          aria-label="Event log"
          title="Event log"
          aria-expanded={panel === "events"}
        >
          <ScrollText className="size-4" />
        </button>
        <div className="flex items-center gap-1">
          <span className="hidden sm:contents">
            <LiveBadge paused={paused} />
          </span>
          <button
            onClick={() => setPaused(!paused)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
            aria-label={paused ? "Resume simulated telemetry" : "Pause simulated telemetry"}
            title={paused ? "Resume" : "Pause"}
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </button>
        </div>
        <div className="hidden sm:block">
          <Clock />
        </div>
      </div>
    </header>
  );
}
