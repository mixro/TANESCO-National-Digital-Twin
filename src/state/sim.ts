import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { useAssets, useGeo } from "@/data/api";
import { DEFAULT_INPUTS, type SimInputs, type SimResult } from "@/sim/network";
import type { SimRequest, SimResponse } from "@/sim/worker";

type SimState = {
  inputs: SimInputs;
  result: SimResult | null;
  status: "idle" | "running" | "error";
  error: string | null;
  colourByLoading: boolean;
  setInputs: (p: Partial<SimInputs>) => void;
  toggleOutage: (lineId: string) => void;
  togglePlant: (plantId: string) => void;
  clearOutages: () => void;
  setColourByLoading: (on: boolean) => void;
};

export const useSim = create<SimState>((set) => ({
  inputs: DEFAULT_INPUTS,
  result: null,
  status: "idle",
  error: null,
  colourByLoading: true,
  setInputs: (p) => set((s) => ({ inputs: { ...s.inputs, ...p } })),
  toggleOutage: (id) =>
    set((s) => {
      const o = new Set(s.inputs.outages);
      if (o.has(id)) o.delete(id);
      else o.add(id);
      return { inputs: { ...s.inputs, outages: [...o] } };
    }),
  togglePlant: (id) =>
    set((s) => {
      const o = new Set(s.inputs.plantOutages);
      if (o.has(id)) o.delete(id);
      else o.add(id);
      return { inputs: { ...s.inputs, plantOutages: [...o] } };
    }),
  clearOutages: () => set((s) => ({ inputs: { ...s.inputs, outages: [], plantOutages: [] } })),
  setColourByLoading: (on) => set({ colourByLoading: on }),
}));

/** Mount once. Reruns the load flow in a Web Worker whenever the inputs change; the latest request wins. */
export function useSimulationRunner() {
  const { data: assets } = useAssets();
  const ss = useGeo("substations").data;
  const nodes = useGeo("nodes").data;
  const inputs = useSim((s) => s.inputs);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  const positions = useMemo(() => {
    const p: Record<string, [number, number]> = {};
    for (const fc of [ss, nodes])
      for (const f of fc?.features ?? []) if (f.geometry.type === "Point") p[String(f.properties.id)] = f.geometry.coordinates as [number, number];
    return p;
  }, [ss, nodes]);

  useEffect(() => {
    const w = new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<SimResponse>) => {
      if (e.data.id !== seq.current) return; // stale
      if (e.data.result) useSim.setState({ result: e.data.result, status: "idle", error: null });
      else useSim.setState({ status: "error", error: e.data.error ?? "Unknown error" });
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  useEffect(() => {
    if (!assets || !ss || !worker.current) return;
    const id = ++seq.current;
    useSim.setState({ status: "running" });
    worker.current.postMessage({ id, assets, inputs, positions } satisfies SimRequest);
  }, [assets, ss, inputs, positions]);
}
