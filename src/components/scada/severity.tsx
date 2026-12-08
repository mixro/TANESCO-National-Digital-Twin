import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import type { Severity } from "@/sim/telemetry";

/** Status colours are reserved for alarm state and always come with an icon and a word. */
export const SEVERITY: Record<Severity, { label: string; text: string; bg: string; border: string; Icon: typeof Info }> = {
  critical: { label: "Alarm", text: "text-red-600 dark:text-red-400", bg: "bg-red-600 dark:bg-red-500", border: "border-red-500/50", Icon: AlertOctagon },
  warning: { label: "Warning", text: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500", border: "border-amber-500/50", Icon: AlertTriangle },
  info: { label: "Event", text: "text-sky-700", bg: "bg-sky-600", border: "border-sky-500/40", Icon: Info },
};

const TZ = "Africa/Dar_es_Salaam";
export const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
export const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });
