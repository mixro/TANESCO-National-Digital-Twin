import { useMemo } from "react";
import type { Asset } from "@/schemas/assets";
import { useAssets } from "./api";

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
