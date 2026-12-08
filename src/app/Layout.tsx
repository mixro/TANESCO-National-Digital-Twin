import { Link, Outlet } from "@tanstack/react-router";
import {
  Activity,
  AudioWaveform,
  BookOpen,
  Globe,
  Cable,
  CircuitBoard,
  Factory,
  Info,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  ShieldAlert,
  TriangleAlert,
  Waypoints,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useApplyTheme } from "@/state/theme";
import { useSimulationRunner } from "@/state/sim";
import { useStudiesRunner } from "@/state/studies";
import { useTelemetry, useTelemetryRunner } from "@/state/telemetry";
import { StatusBar } from "@/features/scada/StatusBar";
import { LabBanner } from "@/features/lab/LabPage";
import { useLab, useLabRunner } from "@/state/lab";
import { AlarmPanel, AlarmTicker } from "@/features/scada/AlarmPanel";

type NavItem = { to: string; label: string; icon: ReactNode };

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Monitoring",
    items: [
      { to: "/overview", label: "System overview", icon: <LayoutDashboard className="size-4" /> },
      { to: "/map", label: "National map", icon: <MapIcon className="size-4" /> },
      { to: "/single-line", label: "Single-line diagrams", icon: <CircuitBoard className="size-4" /> },
      { to: "/interconnections", label: "Interconnections", icon: <Globe className="size-4" /> },
    ],
  },
  {
    title: "Simulation",
    items: [{ to: "/lab", label: "Simulation lab", icon: <FlaskConical className="size-4" /> }],
  },
  {
    title: "Network assets",
    items: [
      { to: "/substations", label: "Substations", icon: <Zap className="size-4" /> },
      { to: "/lines", label: "Transmission lines", icon: <Cable className="size-4" /> },
      { to: "/plants", label: "Power plants", icon: <Factory className="size-4" /> },
    ],
  },
  {
    title: "Studies",
    items: [
      { to: "/load-flow", label: "Load flow", icon: <Activity className="size-4" /> },
      { to: "/contingency", label: "N-1 contingency", icon: <ShieldAlert className="size-4" /> },
      { to: "/short-circuit", label: "Faults and protection", icon: <TriangleAlert className="size-4" /> },
      { to: "/frequency", label: "Frequency response", icon: <AudioWaveform className="size-4" /> },
      { to: "/distribution", label: "Distribution", icon: <Waypoints className="size-4" /> },
    ],
  },
  {
    title: "Help",
    items: [{ to: "/docs", label: "Documentation", icon: <BookOpen className="size-4" /> }],
  },
];

export function Layout() {
  useApplyTheme();
  useSimulationRunner();
  useStudiesRunner();
  useTelemetryRunner();
  useLabRunner();
  return (
    <div className="flex h-full flex-col">
      <StatusBar />
      <LabBanner />
      <div className="relative flex min-h-0 flex-1">
        <nav aria-label="Main" className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:bg-(--surface-sidebar)">
          <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
            {NAV.map((group) => (
              <div key={group.title}>
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{group.title}</p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="relative flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                        activeProps={{ className: "bg-sky-50 text-sky-800 font-medium before:absolute before:inset-y-1 before:-left-2 before:w-0.5 before:rounded before:bg-sky-600" }}
                      >
                        {item.icon}
                        <span className="flex-1">{item.label}</span>
                        {item.to === "/overview" && <NavAlarmCount />}
                        {item.to === "/lab" && <NavLabState />}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-slate-200 px-2 py-2">
            <ThemeToggle />
            <Link
              to="/about"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              activeProps={{ className: "bg-sky-50 text-sky-800 font-medium" }}
            >
              <Info className="size-4" /> About and data sources
            </Link>
          </div>
        </nav>
        <main className="flex min-w-0 flex-1">
          <Outlet />
        </main>
        <AlarmPanel />
      </div>
      <AlarmTicker />
    </div>
  );
}

function NavAlarmCount() {
  const n = useTelemetry((s) => s.alarms.filter((a) => a.severity === "critical").length);
  const unacked = useTelemetry((s) => s.alarms.some((a) => a.severity === "critical" && !a.acked));
  if (!n) return null;
  return <span className={`rounded bg-red-600 px-1.5 text-[10px] font-semibold tabular text-[#fff] dark:bg-red-500 ${unacked ? "scada-blink" : ""}`}>{n}</span>;
}

function NavLabState() {
  const on = useLab((s) => !!s.snapshot);
  const running = useLab((s) => s.status === "running");
  if (!on) return null;
  return <span className={`rounded bg-violet-600 px-1.5 text-[10px] font-semibold text-[#fff] ${running ? "scada-blink" : ""}`}>{running ? "RUN" : "ON"}</span>;
}
