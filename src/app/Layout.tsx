import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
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
  Menu,
  X,
  ShieldAlert,
  TriangleAlert,
  Waypoints,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";
import { useMenu } from "@/state/menu";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useApplyTheme } from "@/state/theme";
import { useSimulationRunner } from "@/state/sim";
import { useStudiesRunner } from "@/state/studies";
import { useTelemetry, useTelemetryRunner } from "@/state/telemetry";
import { StatusBar } from "@/features/scada/StatusBar";
import { LabBanner } from "@/features/lab/LabPage";
import { useLab, useLabRunner } from "@/state/lab";
import { AlarmPanel, AlarmTicker } from "@/features/scada/AlarmPanel";

/** `short` is the label under the icon in the mobile bottom bar. */
type NavItem = { to: string; label: string; short: string; icon: LucideIcon };

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Monitoring",
    items: [
      { to: "/overview", label: "System overview", short: "Overview", icon: LayoutDashboard },
      { to: "/map", label: "National map", short: "Map", icon: MapIcon },
      { to: "/single-line", label: "Single-line diagrams", short: "SLD", icon: CircuitBoard },
      { to: "/interconnections", label: "Interconnections", short: "Links", icon: Globe },
    ],
  },
  {
    title: "Simulation",
    items: [{ to: "/lab", label: "Simulation lab", short: "Lab", icon: FlaskConical }],
  },
  {
    title: "Network assets",
    items: [
      { to: "/substations", label: "Substations", short: "Subs", icon: Zap },
      { to: "/lines", label: "Transmission lines", short: "Lines", icon: Cable },
      { to: "/plants", label: "Power plants", short: "Plants", icon: Factory },
    ],
  },
  {
    title: "Studies",
    items: [
      { to: "/load-flow", label: "Load flow", short: "Load flow", icon: Activity },
      { to: "/contingency", label: "N-1 contingency", short: "N-1", icon: ShieldAlert },
      { to: "/short-circuit", label: "Faults and protection", short: "Faults", icon: TriangleAlert },
      { to: "/frequency", label: "Frequency response", short: "Freq", icon: AudioWaveform },
      { to: "/distribution", label: "Distribution", short: "Distrib.", icon: Waypoints },
    ],
  },
  {
    title: "Help",
    items: [{ to: "/docs", label: "Documentation", short: "Docs", icon: BookOpen }],
  },
];

export function Layout() {
  useApplyTheme();
  useSimulationRunner();
  useStudiesRunner();
  useTelemetryRunner();
  useLabRunner();
  // Below md the side menu is an off-canvas drawer opened from the bottom bar's More button.
  const menuOpen = useMenu((s) => s.mobileOpen);
  const setMenuOpen = useMenu((s) => s.setMobileOpen);
  const collapsed = useMenu((s) => s.collapsed);
  const toggleMobile = useMenu((s) => s.toggleMobile);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => setMenuOpen(false), [pathname, setMenuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, setMenuOpen]);
  return (
    <div className="flex h-full flex-col">
      {/* Installed iOS app: the status bar is translucent, so this strip (zero height in a browser) sits behind it. */}
      <div className="h-[env(safe-area-inset-top)] shrink-0 bg-[#1746c9] dark:bg-(--surface-sidebar)" aria-hidden />
      <StatusBar />
      <LabBanner />
      <div className="relative flex min-h-0 flex-1">
        {menuOpen && <div className="fixed inset-0 z-40 bg-slate-950/40 md:hidden dark:bg-black/60" onClick={() => setMenuOpen(false)} aria-hidden />}
        <nav
          id="side-menu"
          aria-label="Main"
          className={cn(
            "flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:bg-(--surface-sidebar)",
            // Mobile: fixed drawer above the bottom bar; desktop: static column as before.
            "max-md:fixed max-md:top-[env(safe-area-inset-top)] max-md:bottom-0 max-md:left-0 max-md:z-50 max-md:w-72 max-md:max-w-[85vw] max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:shadow-2xl max-md:transition-transform max-md:duration-200",
            menuOpen ? "max-md:translate-x-0" : "max-md:-translate-x-full max-md:invisible",
            collapsed && "md:hidden",
          )}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 md:hidden">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Logo className="size-6" /> Tanzania Grid Twin
            </span>
            <button onClick={() => setMenuOpen(false)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close menu">
              <X className="size-4" />
            </button>
          </div>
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
                        <item.icon className="size-4" />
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
        <main className="flex min-w-0 flex-1 max-md:overflow-x-clip">
          <Outlet />
        </main>
        <AlarmPanel />
      </div>
      <AlarmTicker />
      <BottomNav menuOpen={menuOpen} onToggleMenu={toggleMobile} />
    </div>
  );
}

const BOTTOM_ITEMS = NAV.flatMap((g) => g.items);

/** Mobile-only bottom bar: page icons scroll sideways (scrollbar hidden); More stays pinned right. */
function BottomNav({ menuOpen, onToggleMenu }: { menuOpen: boolean; onToggleMenu: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    // Keep the current page's icon in view after navigating.
    document.querySelector<HTMLElement>('[data-bottom-nav] [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  return (
    <nav
      aria-label="Pages"
      data-bottom-nav
      className="relative z-50 flex h-[calc(3.5rem+env(safe-area-inset-bottom))] shrink-0 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:bg-(--surface-sidebar)"
    >
      <ul className="no-scrollbar flex min-w-0 flex-1 snap-x overflow-x-auto overscroll-x-contain">
        {BOTTOM_ITEMS.map((item) => (
          <li key={item.to} className="snap-start">
            <Link
              to={item.to}
              className="relative flex h-14 w-16 flex-col items-center justify-center gap-0.5 text-slate-500"
              activeProps={{ className: "text-sky-700 font-semibold before:absolute before:inset-x-3 before:top-0 before:h-0.5 before:rounded before:bg-sky-600" }}
              aria-label={item.label}
            >
              <span className="relative">
                <item.icon className="size-5" />
                {item.to === "/overview" && <NavAlarmDot />}
              </span>
              <span className="max-w-full truncate px-0.5 text-[10px] leading-tight">{item.short}</span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        onClick={onToggleMenu}
        aria-controls="side-menu"
        aria-expanded={menuOpen}
        className={cn(
          "flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-0.5 border-l border-slate-200 text-slate-500 shadow-[-6px_0_8px_-6px_rgb(0_0_0/0.15)]",
          menuOpen && "text-sky-700 font-semibold",
        )}
      >
        {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        <span className="text-[10px] leading-tight">More</span>
      </button>
    </nav>
  );
}

function NavAlarmDot() {
  const n = useTelemetry((s) => s.alarms.filter((a) => a.severity === "critical").length);
  if (!n) return null;
  return <span className="absolute -right-2 -top-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[9px] font-semibold leading-4 tabular text-[#fff] dark:bg-red-500">{n}</span>;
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
