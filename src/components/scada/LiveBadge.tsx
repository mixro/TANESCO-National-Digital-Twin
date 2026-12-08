import { cn } from "@/lib/utils";

/** Pulsing dot + "Simulated live" label: every real-time number in the app is simulated. */
export function LiveBadge({ paused = false, className, label = "Simulated live" }: { paused?: boolean; className?: string; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
        paused ? "border-slate-300 text-slate-500" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        className,
      )}
      title="No real SCADA feed: values are the load flow result with simulated fluctuations, updated every second."
    >
      <span className="relative inline-flex size-2">
        {!paused && <span className="scada-ping absolute inset-0 rounded-full bg-emerald-500" />}
        <span className={cn("relative inline-flex size-2 rounded-full", paused ? "bg-slate-400" : "bg-emerald-500")} />
      </span>
      {paused ? "Paused" : label}
    </span>
  );
}
