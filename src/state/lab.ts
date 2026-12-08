import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useAssets, type AssetBundle } from "@/data/api";
import { useNameOf, usePositions } from "@/data";
import { useProtection } from "@/state/protection";
import { useSim } from "@/state/sim";
import { clearFrequencyTransient, frequencyEvent, logEvent, setTripListener, useTelemetry } from "@/state/telemetry";
import type { SimInputs } from "@/sim/network";
import { buildScNetwork } from "@/sim/shortcircuit";
import { clearFault } from "@/sim/protection";
import type { Topology } from "@/sim/topology";
import type { ProtectionScheme } from "@/sim/protection";
import { OVERLOAD_TRIP_PCT, OVERLOAD_TRIP_S, TRANSFORMER_TRIP_PCT, type LabAction, type LabScenario } from "@/sim/lab";

type LabState = {
  /** Inputs from before the first lab event; null = the twin is in its normal state. */
  snapshot: SimInputs | null;
  sessionStart: number | null;
  scenario: LabScenario | null;
  status: "idle" | "running" | "finished" | "stopped";
  startedAt: number | null;
  stepsDone: number;
  overloadProtection: boolean;
  injected: number;
};

export const useLab = create<LabState>(() => ({
  snapshot: null,
  sessionStart: null,
  scenario: null,
  status: "idle",
  startedAt: null,
  stepsDone: 0,
  overloadProtection: false,
  injected: 0,
}));

// ------------------------------------------------------------------ context set by the runner

let ctx: {
  assets: AssetBundle;
  nameOf: (id: string) => string;
  prot: { topo: Topology; scheme: ProtectionScheme } | null;
  positions: Record<string, [number, number]>;
} | null = null;
let timers: ReturnType<typeof setTimeout>[] = [];

const name = (id: string) => ctx?.nameOf(id) ?? id;
const lab = (text: string, severity: "info" | "warning" | "critical" = "info", element: string | null = null) =>
  logEvent({ at: Date.now(), severity, kind: "info", text: `Lab: ${text}`, element });

function beginSession() {
  const s = useLab.getState();
  if (!s.snapshot) useLab.setState({ snapshot: useSim.getState().inputs, sessionStart: Date.now() });
}

const inputs = () => useSim.getState().inputs;
const setInputs = (p: Partial<SimInputs>) => useSim.getState().setInputs(p);

function addOutages(ids: string[]) {
  const cur = inputs();
  const lines = ids.filter((id) => !id.startsWith("PP-"));
  const plants = ids.filter((id) => id.startsWith("PP-"));
  setInputs({ outages: [...new Set([...cur.outages, ...lines])], plantOutages: [...new Set([...cur.plantOutages, ...plants])] });
}

function runFault(action: Extract<LabAction, { kind: "busFault" | "lineFault" }>) {
  if (!ctx?.prot) return lab("protection model not ready; fault skipped", "warning");
  const net = buildScNetwork(ctx.assets, inputs(), ctx.positions, ctx.prot.topo);
  const assetOf = (i: number) => net.assetOf?.[i] ?? net.busIds[i];
  let res;
  let where: string;
  if (action.kind === "busFault") {
    const i = net.busIds.findIndex((_, k) => assetOf(k) === action.asset && (action.kv === undefined || net.busKv[k]?.[0] === action.kv));
    if (i < 0) return lab(`${name(action.asset)} ${action.kv ?? ""} kV bus is not energised; fault skipped`, "warning");
    where = `${name(action.asset)}${action.kv ? ` ${action.kv} kV` : ""} busbar`;
    res = clearFault(ctx.prot.scheme, net, { kind: "bus", bus: i }, { busbarProtection: action.busbarProtection ?? true, teleprotection: true });
  } else {
    const br = net.branches.find((b) => b.id === action.line);
    const line = ctx.assets.lines.find((l) => l.id === action.line);
    if (!br || !line) return lab(`${name(action.line)} is out of service; fault skipped`, "warning");
    const x = assetOf(br.a) === line.from ? action.at : 1 - action.at;
    where = `${name(action.line)} at ${Math.round(action.at * 100)}% from ${name(line.from)}`;
    res = clearFault(ctx.prot.scheme, net, { kind: "line", branch: action.line, x }, { busbarProtection: true, teleprotection: action.teleprotection ?? true });
  }
  const ik = res.initialIkKa !== null ? `, initial fault current ${res.initialIkKa.toFixed(1)} kA` : "";
  lab(`three-phase fault on ${where}${ik}`, "critical", action.kind === "busFault" ? action.asset : action.line);
  if (res.clearedMs === null) lab(`fault not cleared by the Estimated protection`, "critical");
  else
    lab(
      `fault cleared in ${Math.round(res.clearedMs)} ms; ${res.opened.length} breakers opened, out of service: ${res.elementsOut.map(name).join(", ") || "nothing"}`,
      res.clearedMs > 150 ? "warning" : "info",
    );
  if (res.elementsOut.length) addOutages(res.elementsOut);
}

/** Apply one lab event to the shared simulation. */
export function executeAction(action: LabAction) {
  beginSession();
  const cur = inputs();
  const base = useSim.getState().result;
  switch (action.kind) {
    case "tripLine":
    case "tripTransformer":
      if (!cur.outages.includes(action.id)) {
        lab(`${action.kind === "tripLine" ? "line" : "transformer"} trips: ${name(action.id)}`, "warning", action.id);
        addOutages([action.id]);
      }
      break;
    case "restoreLine":
      setInputs({ outages: cur.outages.filter((x) => x !== action.id) });
      lab(`restored ${name(action.id)}`, "info", action.id);
      break;
    case "tripPlant":
      if (!cur.plantOutages.includes(action.id)) {
        lab(`generator trips: ${name(action.id)}`, "warning", action.id);
        addOutages([action.id]);
      }
      break;
    case "restorePlant":
      setInputs({ plantOutages: cur.plantOutages.filter((x) => x !== action.id) });
      lab(`generator back in service: ${name(action.id)}`, "info", action.id);
      break;
    case "busFault":
    case "lineFault":
      runFault(action);
      break;
    case "demand": {
      const step = base && action.pct > cur.demandPct ? base.totals.loadMw * (action.pct / cur.demandPct - 1) : 0;
      lab(`demand set to ${action.pct}% of published peaks (was ${cur.demandPct}%)`, "info");
      if (base && ctx && step > 20) frequencyEvent(base, ctx.assets.plants, { extraMw: step, label: "a demand step" });
      setInputs({ demandPct: action.pct });
      break;
    }
    case "derate":
      lab(`${action.fuel.toLowerCase()} availability set to ${Math.round(action.available * 100)}% of installed capacity`, action.available < 0.7 ? "warning" : "info");
      setInputs({ fuelDerate: { ...(cur.fuelDerate ?? {}), [action.fuel]: action.available } });
      break;
    case "exchange":
      lab(`exchange at ${name(action.point)}: ${action.mw < 0 ? `import ${-action.mw}` : `export ${action.mw}`} MW`, "info", action.point);
      setInputs({ interchange: { ...(cur.interchange ?? {}), [action.point]: action.mw } });
      break;
    case "interconnectorTrip": {
      const mw = cur.interchange?.[action.point] ?? 0;
      lab(`interconnector trips: ${name(action.line)}${mw ? ` (${mw < 0 ? `${-mw} MW import` : `${mw} MW export`} lost)` : ""}`, "critical", action.line);
      if (base && ctx && mw < 0) frequencyEvent(base, ctx.assets.plants, { extraMw: -mw, label: `the import over ${name(action.line)}` });
      setInputs({ outages: [...new Set([...cur.outages, action.line])], interchange: { ...(cur.interchange ?? {}), [action.point]: 0 } });
      break;
    }
    case "overloadProtection":
      useLab.setState({ overloadProtection: action.on });
      lab(`overload protection ${action.on ? "in service" : "out of service"} (trip above ${OVERLOAD_TRIP_PCT}% for ${OVERLOAD_TRIP_S} s)`);
      break;
    case "note":
      lab(action.text);
      break;
  }
}

function clearTimers() {
  for (const t of timers) clearTimeout(t);
  timers = [];
}

export function runScenario(sc: LabScenario) {
  clearTimers();
  beginSession();
  useLab.setState({ scenario: sc, status: "running", startedAt: Date.now(), stepsDone: 0 });
  lab(`scenario started: ${sc.name}`, "info");
  sc.steps.forEach((step, k) => {
    timers.push(
      setTimeout(() => {
        executeAction(step.action);
        useLab.setState({ stepsDone: k + 1 });
        if (k === sc.steps.length - 1) {
          useLab.setState({ status: "finished" });
          lab(`all scripted events of "${sc.name}" applied; the system keeps responding`);
        }
      }, step.atS * 1000),
    );
  });
}

export function injectNow(action: LabAction) {
  executeAction(action);
  useLab.setState((s) => ({ injected: s.injected + 1 }));
}

export function stopScenario() {
  if (!timers.length && useLab.getState().status !== "running") return;
  clearTimers();
  useLab.setState({ status: "stopped" });
  lab("scenario stopped; its effects stay until you reset");
}

export function resetToNormal() {
  clearTimers();
  const snap = useLab.getState().snapshot;
  useLab.setState({ snapshot: null, sessionStart: null, scenario: null, status: "idle", startedAt: null, stepsDone: 0, overloadProtection: false, injected: 0 });
  if (snap) useSim.setState({ inputs: snap });
  clearFrequencyTransient();
  overSince.clear();
  lab("reset to normal: inputs restored to their state before the lab session");
}

// ------------------------------------------------------------------ automatic responses

const overSince = new Map<string, number>();

/** Mount once (in the layout): keeps the lab context current and runs overload protection and load shedding. */
export function useLabRunner() {
  const { data: assets } = useAssets();
  const nameOf = useNameOf();
  const prot = useProtection();
  const positions = usePositions();
  const nameRef = useRef(nameOf);
  nameRef.current = nameOf;
  useEffect(() => {
    if (!assets) return;
    ctx = { assets, nameOf: (id) => nameRef.current(id), prot, positions };
  }, [assets, prot, positions]);

  // Under-frequency load shedding and collapse feed back into the load flow while a lab session is active.
  useEffect(() => {
    setTripListener((fr, label) => {
      if (!useLab.getState().snapshot) return;
      if (fr.collapse) {
        timers.push(
          setTimeout(() => {
            lab(`under-frequency collapse after loss of ${label}: every generator trips (simulated blackout)`, "critical");
            setInputs({ plantOutages: (ctx?.assets.plants ?? []).map((p) => p.id) });
          }, (fr.collapseS ?? 1) * 1000),
        );
        return;
      }
      const shed = fr.stages.reduce((a, s) => a + s.mw, 0);
      if (shed < 1 || fr.loadMw <= 0) return;
      const last = Math.max(...fr.stages.map((s) => s.tS));
      timers.push(
        setTimeout(() => {
          const cur = inputs().demandPct;
          const pct = Math.round(cur * (1 - shed / fr.loadMw) * 10) / 10;
          lab(`load shedding applied to the load flow: ${Math.round(shed)} MW off, demand ${cur}% → ${pct}%`, "critical");
          setInputs({ demandPct: pct });
        }, last * 1000 + 300),
      );
    });
    return () => setTripListener(null);
  }, []);

  // Thermal overload protection (Estimated): trips one element per tick so flows can redistribute.
  useEffect(
    () =>
      useTelemetry.subscribe((st, prev) => {
        if (st.live === prev.live) return;
        const l = useLab.getState();
        if (!l.snapshot || !l.overloadProtection || !st.live) {
          overSince.clear();
          return;
        }
        const now = Date.now();
        const r = st.live.result;
        const over = new Set<string>();
        for (const [id, x] of Object.entries(r.lines)) if (x.energised && (x.loadingPct ?? 0) > OVERLOAD_TRIP_PCT) over.add(id);
        for (const [id, x] of Object.entries(r.transformers)) if (x.energised && (x.loadingPct ?? 0) > TRANSFORMER_TRIP_PCT) over.add(id);
        for (const id of [...overSince.keys()]) if (!over.has(id)) overSince.delete(id);
        let worst: { id: string; pct: number } | null = null;
        for (const id of over) {
          const since = overSince.get(id) ?? now;
          overSince.set(id, since);
          if (now - since < OVERLOAD_TRIP_S * 1000) continue;
          const pct = r.lines[id]?.loadingPct ?? r.transformers[id]?.loadingPct ?? 0;
          if (!worst || pct > worst.pct) worst = { id, pct };
        }
        if (worst) {
          overSince.delete(worst.id);
          lab(`overload protection tripped ${nameRef.current(worst.id)} at ${Math.round(worst.pct)}%`, "critical", worst.id);
          addOutages([worst.id]);
        }
      }),
    [],
  );
}
