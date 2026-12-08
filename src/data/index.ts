import { useMemo } from "react";
import type { Asset } from "@/schemas/assets";
import { useAssets, useGeo } from "./api";
import { buildTopology } from "@/sim/topology";

/** id -> asset lookup across every asset type. */
export function useAssetIndex() {
  const { data } = useAssets();
  return useMemo(() => {
    const m = new Map<string, Asset>();
    if (!data) return m;
    for (const a of [...data.substations, ...data.nodes, ...data.lines, ...data.plants]) m.set(a.id, a);
    return m;
  }, [data]);
}

/** Display name for any id: assets, plus model elements (transformers, shunts) from the topology. */
export function useNameOf() {
  const index = useAssetIndex();
  const { data } = useAssets();
  const extra = useMemo(() => {
    const m = new Map<string, string>();
    if (!data) return m;
    const t = buildTopology(data);
    for (const x of t.transformers) m.set(x.id, x.name);
    for (const x of t.shunts) m.set(x.id, x.name);
    return m;
  }, [data]);
  return (id: string) => index.get(id)?.name ?? extra.get(id) ?? id;
}

/** id -> [lon, lat] for substations and nodes (town-level positions). */
export function usePositions() {
  const ss = useGeo("substations").data;
  const nodes = useGeo("nodes").data;
  return useMemo(() => {
    const p: Record<string, [number, number]> = {};
    for (const fc of [ss, nodes])
      for (const f of fc?.features ?? []) if (f.geometry.type === "Point") p[String(f.properties.id)] = f.geometry.coordinates as [number, number];
    return p;
  }, [ss, nodes]);
}
