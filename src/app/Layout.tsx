import { Link, Outlet } from "@tanstack/react-router";
import {
  Activity,
  AudioWaveform,
  Globe,
  Cable,
  CircuitBoard,
  Factory,
  Info,
  Map as MapIcon,
  Network,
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

type NavItem = { to: string; label: string; icon: ReactNode; soon?: string };

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Phase 1 · Geographic twin",
    items: [
      { to: "/map", label: "National map", icon: <MapIcon className="size-4" /> },
      { to: "/substations", label: "Substations", icon: <Zap className="size-4" /> },
      { to: "/lines", label: "Transmission lines", icon: <Cable className="size-4" /> },
      { to: "/plants", label: "Power plants", icon: <Factory className="size-4" /> },
    ],
  },
  {
    title: "Phase 2 · Simulation",
    items: [{ to: "/load-flow", label: "Load flow", icon: <Activity className="size-4" /> }],
  },
  {
    title: "Phase 3 · Substations",
    items: [{ to: "/single-line", label: "Single-line diagrams", icon: <CircuitBoard className="size-4" /> }],
  },
  {
    title: "Phase 4 · Power-system studies",
    items: [
      { to: "/contingency", label: "N-1 contingency", icon: <ShieldAlert className="size-4" /> },
      { to: "/short-circuit", label: "Faults and protection", icon: <TriangleAlert className="size-4" /> },
    ],
  },
  {
    title: "Phase 6 · Distribution",
    items: [{ to: "/distribution", label: "Region explorer", icon: <Waypoints className="size-4" /> }],
  },
  {
    title: "Phase 7 · Protection and dynamics",
    items: [
      { to: "/frequency", label: "Frequency response", icon: <AudioWaveform className="size-4" /> },
      { to: "/interconnections", label: "Interconnections", icon: <Globe className="size-4" /> },
    ],
  },
];

export function Layout() {
  useApplyTheme();
  useSimulationRunner();
  useStudiesRunner();
  return (
    <div className="flex h-full flex-col">
      <div role="note" className="bg-amber-100 px-4 py-1 text-center text-xs text-amber-950">
        Independent research and simulation platform. <strong>Not an official TANESCO or EWURA system.</strong> Positions are approximate and
        routes are schematic.
      </div>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:bg-(--surface-sidebar)">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Network className="size-6 text-sky-700 dark:text-[#22d3ee]" />
            <div>
              <p className="text-sm font-semibold leading-tight">Tanzania Grid Twin</p>
              <p className="text-[11px] text-slate-500">V1 · transmission and distribution</p>
            </div>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
            {NAV.map((group) => (
              <div key={group.title}>
                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{group.title}</p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                        activeProps={{ className: "bg-sky-50 text-sky-800 font-medium" }}
                      >
                        {item.icon}
                        <span className="flex-1">{item.label}</span>
                        {item.soon && <span className="text-[10px] text-slate-400">{item.soon}</span>}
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
      </div>
    </div>
  );
}
