import { useNavigate } from "@tanstack/react-router";
import { CheckCheck, X } from "lucide-react";
import { useTelemetry, type ActiveAlarm, type EventEntry } from "@/state/telemetry";
import { useUi } from "@/state/ui";
import { SEVERITY, timeFmt } from "@/components/scada/severity";
import { cn } from "@/lib/utils";

function useOpenElement() {
  const select = useUi((s) => s.select);
  const navigate = useNavigate();
  return (id: string | null) => {
    if (!id) return;
    select(id, { focus: true });
    void navigate({ to: "/map", search: { asset: id } });
  };
}

function AlarmRow({ a }: { a: ActiveAlarm }) {
  const sev = SEVERITY[a.severity];
  const ack = useTelemetry((s) => s.ack);
  const open = useOpenElement();
  return (
    <li className={cn("flex items-start gap-2 border-l-4 px-3 py-2", a.severity === "critical" ? "border-l-red-500" : "border-l-amber-500", !a.acked && "bg-slate-100/60")}>
      <sev.Icon className={cn("mt-0.5 size-4 shrink-0", sev.text, !a.acked && "scada-blink")} aria-hidden />
      <div className="min-w-0 flex-1">
        <button className="text-left text-[13px] font-medium text-slate-900 hover:underline disabled:no-underline" disabled={!a.element} onClick={() => open(a.element)}>
          {a.text}
        </button>
        <p className="text-[11px] text-slate-500">
          <span className={cn("font-semibold", sev.text)}>{sev.label}</span> · raised {timeFmt.format(a.raisedAt)} · {a.acked ? "acknowledged" : "not acknowledged"}
        </p>
      </div>
      {!a.acked && (
        <button onClick={() => ack(a.key)} className="shrink-0 rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100">
          Ack
        </button>
      )}
    </li>
  );
}

function EventRow({ e }: { e: EventEntry }) {
  const sev = SEVERITY[e.severity];
  const open = useOpenElement();
  return (
    <li className="flex items-start gap-2 px-3 py-1.5">
      <span className="w-16 shrink-0 font-mono text-[11px] tabular text-slate-500">{timeFmt.format(e.at)}</span>
      <sev.Icon className={cn("mt-0.5 size-3.5 shrink-0", sev.text)} aria-label={sev.label} />
      <button className="min-w-0 flex-1 text-left text-[12px] text-slate-800 hover:underline disabled:no-underline" disabled={!e.element} onClick={() => open(e.element)}>
        {e.text}
      </button>
    </li>
  );
}

export function AlarmPanel() {
  const panel = useTelemetry((s) => s.panel);
  const setPanel = useTelemetry((s) => s.setPanel);
  const alarms = useTelemetry((s) => s.alarms);
  const events = useTelemetry((s) => s.events);
  const ackAll = useTelemetry((s) => s.ackAll);
  if (!panel) return null;
  const unacked = alarms.filter((a) => !a.acked).length;
  return (
    <aside
      aria-label={panel === "alarms" ? "Active alarms" : "Event log"}
      className="absolute inset-y-0 right-0 z-30 flex w-[420px] max-w-full flex-col border-l border-slate-200 bg-white shadow-2xl"
    >
      <div className="flex items-center gap-1 border-b border-slate-200 px-2 py-2">
        {(["alarms", "events"] as const).map((p) => (
          <button
            key={p}
            onClick={() => setPanel(p)}
            className={cn("rounded-md px-3 py-1 text-sm", panel === p ? "bg-sky-50 font-semibold text-sky-800" : "text-slate-600 hover:bg-slate-100")}
          >
            {p === "alarms" ? `Active alarms (${alarms.length})` : "Event log"}
          </button>
        ))}
        <div className="flex-1" />
        {panel === "alarms" && unacked > 0 && (
          <button onClick={ackAll} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100">
            <CheckCheck className="size-3.5" /> Acknowledge all
          </button>
        )}
        <button onClick={() => setPanel(null)} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100">
          <X className="size-4" />
        </button>
      </div>
      <p className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
        Simulated: alarms are raised from the load flow plus simulated fluctuations, not from real SCADA. Click an item to show it on the map.
      </p>
      <ul className="flex-1 divide-y divide-slate-200 overflow-y-auto">
        {panel === "alarms" ? (
          alarms.length ? (
            alarms.map((a) => <AlarmRow key={a.key} a={a} />)
          ) : (
            <li className="p-6 text-center text-sm text-slate-500">No active alarms.</li>
          )
        ) : events.length ? (
          events.map((e) => <EventRow key={e.id} e={e} />)
        ) : (
          <li className="p-6 text-center text-sm text-slate-500">No events yet.</li>
        )}
      </ul>
    </aside>
  );
}

/** One-line footer: newest unacknowledged alarm (or last event) and the disclaimer. */
export function AlarmTicker() {
  const alarms = useTelemetry((s) => s.alarms);
  const events = useTelemetry((s) => s.events);
  const setPanel = useTelemetry((s) => s.setPanel);
  const top = alarms.find((a) => !a.acked) ?? null;
  const last = events[0];
  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 overflow-hidden border-t border-slate-200 bg-white px-3 text-[11px] dark:bg-(--surface-sidebar)">
      {top ? (
        <button onClick={() => setPanel("alarms")} className="flex min-w-0 items-center gap-1.5">
          {(() => {
            const sev = SEVERITY[top.severity];
            return (
              <>
                <sev.Icon className={cn("size-3.5 shrink-0 scada-blink", sev.text)} aria-hidden />
                <span className={cn("font-semibold", sev.text)}>{sev.label}</span>
                <span className="font-mono tabular text-slate-500">{timeFmt.format(top.raisedAt)}</span>
                <span className="truncate text-slate-800">{top.text}</span>
              </>
            );
          })()}
        </button>
      ) : last ? (
        <button onClick={() => setPanel("events")} className="flex min-w-0 items-center gap-1.5 text-slate-600">
          <span className="font-mono tabular text-slate-500">{timeFmt.format(last.at)}</span>
          <span className="truncate">{last.text}</span>
        </button>
      ) : (
        <span className="text-slate-500">No alarms.</span>
      )}
      <span className="ml-auto shrink-0 text-amber-800">
        <span className="md:hidden" title="Independent research and simulation platform. Not an official TANESCO or EWURA system. All live readings are simulated.">
          Simulated. <strong>Not official.</strong>
        </span>
        <span className="hidden md:inline">
          Independent research and simulation platform. <strong>Not an official TANESCO or EWURA system.</strong> All live readings are simulated.
        </span>
      </span>
    </footer>
  );
}
