import { useMemo } from "react";
import { create } from "zustand";
import { useAssets } from "@/data/api";
import { usePositions } from "@/data/index";
import { useSim } from "./sim";
import { useStudies } from "./studies";
import {
  generateDistribution,
  solveDistribution,
  suppliesFrom,
  syntheticReliability,
  type DistNetwork,
  type DistScenario,
} from "@/sim/distribution";

type DistState = DistScenario & {
  toggleTrip: (feederId: string) => void;
  setFault: (sectionId: string | null) => void;
  clear: () => void;
};

export const useDistScenario = create<DistState>((set) => ({
  tripped: [],
  fault: null,
  toggleTrip: (id) =>
    set((s) => ({ tripped: s.tripped.includes(id) ? s.tripped.filter((x) => x !== id) : [...s.tripped, id] })),
  setFault: (fault) => set({ fault }),
  clear: () => set({ tripped: [], fault: null }),
}));

/** The generated network. Deterministic, so one copy per asset bundle is shared by the map, page and inspector. */
let cache: { key: unknown; pos: number; net: DistNetwork } | null = null;

export function useDistNetwork(): DistNetwork | null {
  const { data } = useAssets();
  const positions = usePositions();
  const nPos = Object.keys(positions).length;
  return useMemo(() => {
    if (!data || nPos === 0) return null;
    if (cache && cache.key === data && cache.pos === nPos) return cache.net;
    const net = generateDistribution(data, positions);
    cache = { key: data, pos: nPos, net };
    return net;
  }, [data, positions, nPos]);
}

/** Feeder results from the current transmission load flow, fault levels and the distribution scenario. */
export function useDistribution() {
  const net = useDistNetwork();
  const { data } = useAssets();
  const sim = useSim((s) => s.result);
  const sc = useStudies((s) => s.sc);
  const tripped = useDistScenario((s) => s.tripped);
  const fault = useDistScenario((s) => s.fault);
  const supplies = useMemo(() => (data ? suppliesFrom(data.substations, sim, sc) : null), [data, sim, sc]);
  const result = useMemo(
    () => (net && supplies ? solveDistribution(net, supplies, { tripped, fault }) : null),
    [net, supplies, tripped, fault],
  );
  const reliability = useMemo(() => (net ? syntheticReliability(net) : null), [net]);
  return { net, supplies, result, reliability, sim };
}
