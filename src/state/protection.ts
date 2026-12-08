import { useMemo } from "react";
import { useAssets } from "@/data/api";
import { usePositions } from "@/data/index";
import { buildTopology, type Topology } from "@/sim/topology";
import { buildProtection, type ProtectionScheme } from "@/sim/protection";

let cache: { key: unknown; pos: number; topo: Topology; scheme: ProtectionScheme } | null = null;

/** The Estimated protection scheme for the whole network, shared by every view. */
export function useProtection(): { topo: Topology; scheme: ProtectionScheme } | null {
  const { data } = useAssets();
  const positions = usePositions();
  const nPos = Object.keys(positions).length;
  return useMemo(() => {
    if (!data || nPos === 0) return null;
    if (cache && cache.key === data && cache.pos === nPos) return cache;
    const topo = buildTopology(data, positions);
    cache = { key: data, pos: nPos, topo, scheme: buildProtection(topo, data.plants) };
    return cache;
  }, [data, positions, nPos]);
}
