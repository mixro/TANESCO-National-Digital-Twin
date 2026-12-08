import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection, Geometry } from "geojson";
import type { GridNode, Line, Plant, Source, Substation } from "@/schemas/assets";

/**
 * The ONLY place that knows where data comes from. V1 reads generated static
 * files from public/data; a later backend swaps these fetchers for API calls.
 */
const BASE = `${import.meta.env.BASE_URL}data/`;

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`Failed to load ${file}: ${res.status}`);
  return (await res.json()) as T;
}

export type AssetBundle = {
  substations: Substation[];
  nodes: GridNode[];
  lines: Line[];
  plants: Plant[];
};

export type GeoLayer = "substations" | "lines" | "plants" | "nodes" | "regions";
export type GeoFC = FeatureCollection<Geometry, Record<string, unknown>>;

export function useAssets() {
  return useQuery({
    queryKey: ["assets"],
    queryFn: () => getJson<AssetBundle>("assets.json"),
    staleTime: Infinity,
  });
}

export function useGeo(layer: GeoLayer) {
  return useQuery({
    queryKey: ["geo", layer],
    queryFn: () => getJson<GeoFC>(`${layer}.geojson`),
    staleTime: Infinity,
  });
}

export function useSources() {
  return useQuery({
    queryKey: ["sources"],
    queryFn: () => getJson<Source[]>("sources.json"),
    staleTime: Infinity,
  });
}
