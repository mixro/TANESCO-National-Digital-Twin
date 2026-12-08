import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { useAssets, useGeo } from "@/data/api";
import { useSim } from "./sim";
import type { ContingencyResult } from "@/sim/contingency";
import type { ScResult } from "@/sim/shortcircuit";
import type { StudiesRequest, StudiesResponse } from "@/sim/studiesWorker";

type StudiesState = {
  n1: ContingencyResult | null;
  sc: ScResult | null;
  n1Status: "idle" | "running" | "error";
  scStatus: "idle" | "running" | "error";
  error: string | null;
  /** Map colouring: lines by the impact of their own outage. */
  colourByN1: boolean;
  faultBus: string | null;
  setColourByN1: (on: boolean) => void;
  setFaultBus: (id: string | null) => void;
};

export const useStudies = create<StudiesState>((set) => ({
  n1: null,
  sc: null,
  n1Status: "idle",
  scStatus: "idle",
  error: null,
  colourByN1: false,
  faultBus: null,
  setColourByN1: (on) => {
    set({ colourByN1: on });
    if (on) useSim.getState().setColourByLoading(false);
  },
  setFaultBus: (id) => set({ faultBus: id }),
}));

/** Mount once. Reruns N-1 screening and fault levels in their own worker whenever the load flow inputs change. */
export function useStudiesRunner() {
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
    const w = new Worker(new URL("../sim/studiesWorker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<StudiesResponse>) => {
      if (e.data.id !== seq.current) return;
      if (e.data.sc) useStudies.setState({ sc: e.data.sc, scStatus: "idle" });
      if (e.data.n1) useStudies.setState({ n1: e.data.n1, n1Status: "idle", error: null });
      if (e.data.error) useStudies.setState({ n1Status: "error", scStatus: "error", error: e.data.error });
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  useEffect(() => {
    if (!assets || !ss || !worker.current) return;
    const id = ++seq.current;
    useStudies.setState({ n1Status: "running", scStatus: "running" });
    worker.current.postMessage({ id, assets, inputs, positions } satisfies StudiesRequest);
  }, [assets, ss, inputs, positions]);
}
