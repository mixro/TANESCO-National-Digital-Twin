import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useAssets } from "@/data/api";
import { useNameOf } from "@/data";
import { useSim } from "@/state/sim";
import type { SimInputs, SimResult } from "@/sim/network";
import { DEFAULT_FREQ_OPTIONS, dispatchedPlants, simulateFrequency, type DispatchedPlant, type FrequencyResult } from "@/sim/frequency";
import type { Plant } from "@/schemas/assets";
import {
  History,
  HISTORY_LEN,
  TICK_MS,
  evaluateAlarms,
  initTelemetry,
  liveResult,
  startTransient,
  stepTelemetry,
  trendSample,
  type AlarmCondition,
  type LiveSnapshot,
  type Severity,
} from "@/sim/telemetry";

export interface ActiveAlarm extends AlarmCondition {
  raisedAt: number;
  acked: boolean;
}

export interface EventEntry {
  id: number;
  at: number;
  severity: Severity;
  kind: "raised" | "cleared" | "operation" | "trip" | "info";
  text: string;
  element: string | null;
}

const MAX_EVENTS = 300;

type TelemetryStore = {
  live: LiveSnapshot | null;
  /** Wall-clock ms of the latest sample. */
  at: number;
  paused: boolean;
  panel: null | "alarms" | "events";
  setPanel: (p: null | "alarms" | "events") => void;
  alarms: ActiveAlarm[];
  events: EventEntry[];
  setPaused: (p: boolean) => void;
  ack: (key: string) => void;
  ackAll: () => void;
};

export const useTelemetry = create<TelemetryStore>((set) => ({
  live: null,
  at: 0,
  paused: false,
  panel: null,
  setPanel: (panel) => set({ panel }),
  alarms: [],
  events: [],
  setPaused: (paused) => set({ paused }),
  ack: (key) => set((s) => ({ alarms: s.alarms.map((a) => (a.key === key ? { ...a, acked: true } : a)) })),
  ackAll: () => set((s) => ({ alarms: s.alarms.map((a) => (a.acked ? a : { ...a, acked: true })) })),
}));

/** Trend buffers (outside React state: they mutate in place every tick). */
export const history = new History(HISTORY_LEN);
const tstate = initTelemetry((Date.now() & 0xffff) + 1);
let eventSeq = 0;

function log(e: Omit<EventEntry, "id">) {
  const wait = e.at - Date.now();
  if (wait > 50) {
    setTimeout(() => log({ ...e, at: Date.now() }), wait);
    return;
  }
  useTelemetry.setState((s) => ({ events: [{ ...e, id: ++eventSeq }, ...s.events].slice(0, MAX_EVENTS) }));
}

/** Live result for components: the telemetry snapshot when running, else the plain load flow. */
export function useLive(): SimResult | null {
  const live = useTelemetry((s) => s.live?.result ?? null);
  const base = useSim((s) => s.result);
  return live ?? base;
}

/** Recent values of one trend series (oldest first). Re-reads on every tick. */
export function useTrend(key: string | null): number[] {
  useTelemetry((s) => s.at);
  if (!key) return [];
  return history.get(key).v;
}

export function trendWithTime(key: string): [number, number][] {
  const { t, v } = history.get(key);
  return t.map((x, i) => [x, v[i] as number]);
}

export type TripListener = (fr: FrequencyResult, label: string) => void;
let tripListener: TripListener | null = null;
/** The simulation lab listens for frequency events (to apply load shedding and collapse to the load flow). */
export function setTripListener(fn: TripListener | null) {
  tripListener = fn;
}

export { log as logEvent };

/** Stop any frequency transient and AGC recovery at once (reset to normal). */
export function clearFrequencyTransient() {
  tstate.transient = null;
  tstate.agcHz = 0;
}

/**
 * A sudden loss of generation (plants tripped, import lost or a demand step): runs the estimated
 * frequency-response model and replays its trace in the live frequency. Returns the result.
 */
export function frequencyEvent(base: SimResult, plants: Plant[], ev: { plants?: string[]; extraMw?: number; label: string }): FrequencyResult | null {
  const dp = dispatchedPlants(plants, base.plants);
  const ids = new Set(ev.plants ?? []);
  const lost = dp.filter((p) => ids.has(p.id) && p.dispatchMw > 0);
  const rest = dp.filter((p) => !ids.has(p.id));
  const extra = Math.max(0, ev.extraMw ?? 0);
  const mw = lost.reduce((a, p) => a + p.dispatchMw, 0) + extra;
  if (mw < 1) return null;
  const biggest = lost.reduce<DispatchedPlant | null>((a, p) => (!a || p.capacityMw > a.capacityMw ? p : a), null);
  const combined: DispatchedPlant = {
    id: "__event",
    name: ev.label,
    fuel: biggest?.fuel ?? "Solar", // an import or a load step carries no inertia
    capacityMw: lost.reduce((a, p) => a + p.capacityMw, 0) + extra,
    dispatchMw: mw,
  };
  const fr = simulateFrequency([...rest, combined], { plant: "__event", lostShare: 1 }, { ...DEFAULT_FREQ_OPTIONS, tEventS: 0, durationS: 40, dtS: 0.02 });
  const now = Date.now();
  startTransient(tstate, fr.t, fr.f);
  log({ at: now + fr.nadirS * 1000, severity: fr.nadirHz < 49.5 ? "critical" : "warning", kind: "info", text: `Frequency nadir ${fr.nadirHz.toFixed(2)} Hz after loss of ${ev.label} (${mw.toFixed(0)} MW)`, element: null });
  for (const s of fr.stages) log({ at: now + s.tS * 1000, severity: "critical", kind: "trip", text: `UFLS stage ${s.hz.toFixed(1)} Hz operated: ${s.mw.toFixed(0)} MW shed`, element: null });
  if (fr.collapse) log({ at: now + (fr.collapseS ?? 1) * 1000, severity: "critical", kind: "trip", text: "Generators tripped on under-frequency: system collapse", element: null });
  tripListener?.(fr, ev.label);
  return fr;
}

function diffList(a: string[], b: string[]) {
  const A = new Set(a);
  const B = new Set(b);
  return { added: b.filter((x) => !A.has(x)), removed: a.filter((x) => !B.has(x)) };
}

/** Mount once (in the layout). Advances simulated telemetry every second and keeps alarms and events. */
export function useTelemetryRunner() {
  const { data: assets } = useAssets();
  const nameOf = useNameOf();
  const nameRef = useRef(nameOf);
  nameRef.current = nameOf;
  const paused = useTelemetry((s) => s.paused);

  // Operator actions and generator trips go to the event log; a plant trip starts a frequency transient.
  useEffect(() => {
    let prev: SimInputs = useSim.getState().inputs;
    return useSim.subscribe((st) => {
      const cur = st.inputs;
      if (cur === prev) return;
      const now = Date.now();
      const name = (id: string) => nameRef.current(id);
      const lines = diffList(prev.outages, cur.outages);
      for (const id of lines.added) log({ at: now, severity: "info", kind: "operation", text: `Breaker opened: ${name(id)}`, element: id });
      for (const id of lines.removed) log({ at: now, severity: "info", kind: "operation", text: `Breaker closed: ${name(id)}`, element: id });
      const plants = diffList(prev.plantOutages, cur.plantOutages);
      const base = st.result;
      let lostMw = 0;
      for (const id of plants.added) {
        const mw = base?.plants[id]?.dispatchMw ?? 0;
        lostMw += mw;
        log({ at: now, severity: "warning", kind: "trip", text: `Generator breaker open: ${name(id)} (−${mw.toFixed(0)} MW)`, element: id });
      }
      if (base && assets && lostMw > 1)
        frequencyEvent(base, assets.plants, { plants: plants.added, label: plants.added.length === 1 ? name(plants.added[0]!) : `${plants.added.length} generators` });
      for (const id of plants.removed) log({ at: now, severity: "info", kind: "operation", text: `Generator synchronised: ${name(id)}`, element: id });
      if (cur.demandPct !== prev.demandPct) log({ at: now, severity: "info", kind: "info", text: `Demand scenario set to ${cur.demandPct}% of published peaks`, element: null });
      if (cur.interchange !== prev.interchange) {
        for (const [k, v] of Object.entries(cur.interchange ?? {}))
          if ((prev.interchange?.[k] ?? 0) !== v) log({ at: now, severity: "info", kind: "operation", text: `Interchange schedule ${name(k)}: ${v >= 0 ? "export" : "import"} ${Math.abs(v)} MW`, element: k });
      }
      prev = cur;
    });
  }, [assets]);

  useEffect(() => {
    if (paused) return;
    const tick = (backfill = false, at = Date.now()) => {
      const base = useSim.getState().result;
      stepTelemetry(tstate);
      if (!base) return;
      const live = liveResult(base, tstate);
      history.push(at, trendSample(live));
      if (backfill) return;
      const prev = useTelemetry.getState().alarms;
      const active = new Set(prev.map((a) => a.key));
      const conds = evaluateAlarms(live, (id) => nameRef.current(id), active);
      const byKey = new Map(prev.map((a) => [a.key, a]));
      const next: ActiveAlarm[] = [];
      for (const c of conds) {
        const old = byKey.get(c.key);
        if (old) next.push({ ...old, text: c.text, value: c.value });
        else {
          next.push({ ...c, raisedAt: at, acked: false });
          log({ at, severity: c.severity, kind: "raised", text: c.text, element: c.element });
        }
      }
      const still = new Set(conds.map((c) => c.key));
      for (const a of prev) if (!still.has(a.key)) log({ at, severity: "info", kind: "cleared", text: `Returned to normal: ${a.text.replace(/ [\d.]+( pu| Hz|%)$/, "")}`, element: a.element });
      next.sort((a, b) => (a.severity === b.severity ? b.raisedAt - a.raisedAt : a.severity === "critical" ? -1 : 1));
      useTelemetry.setState({ live, at, alarms: next });
    };
    // Fill the trends with the last few minutes so charts are not empty on first load.
    let filled = history.size > 0;
    const id = setInterval(() => {
      if (!filled && useSim.getState().result) {
        const now = Date.now();
        for (let k = Math.floor(HISTORY_LEN * 0.8); k > 0; k--) tick(true, now - k * TICK_MS);
        filled = true;
      }
      tick();
    }, TICK_MS);
    return () => clearInterval(id);
  }, [paused]);
}
