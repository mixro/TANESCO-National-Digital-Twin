import { useQuery } from "@tanstack/react-query";
import type { StyleSpecification } from "maplibre-gl";
import { BASEMAP_STYLE } from "@/lib/grid";

/** Plain background used when the public basemap cannot be reached, so the grid still draws. */
const FALLBACK: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f5" } }],
};

/**
 * OpenFreeMap has no SLA. Probe the style once; if it fails, fall back to a
 * blank background (labels are hidden then because there are no glyphs).
 */
export function useBasemap() {
  const q = useQuery({
    queryKey: ["basemap", BASEMAP_STYLE],
    queryFn: async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(BASEMAP_STYLE, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        return true;
      } finally {
        clearTimeout(t);
      }
    },
    retry: false,
    staleTime: Infinity,
  });
  if (q.isPending) return { ready: false as const };
  return q.isSuccess
    ? { ready: true as const, style: BASEMAP_STYLE as string | StyleSpecification, online: true }
    : { ready: true as const, style: FALLBACK as string | StyleSpecification, online: false };
}
