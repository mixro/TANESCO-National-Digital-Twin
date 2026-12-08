import { useQuery } from "@tanstack/react-query";
import type { StyleSpecification } from "maplibre-gl";
import { BASEMAP_STYLE, MAP_THEME } from "@/lib/grid";
import type { Theme } from "@/state/theme";

/** Plain background used when the public basemap cannot be reached, so the grid still draws. */
const fallback = (theme: Theme): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": MAP_THEME[theme].fallbackBg } }],
});

/**
 * OpenFreeMap has no SLA. Probe the style once; if it fails, fall back to a
 * blank background (labels are hidden then because there are no glyphs).
 */
export function useBasemap(theme: Theme) {
  const url = BASEMAP_STYLE[theme];
  const q = useQuery({
    queryKey: ["basemap", url],
    queryFn: async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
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
    ? { ready: true as const, style: url as string | StyleSpecification, online: true }
    : { ready: true as const, style: fallback(theme) as string | StyleSpecification, online: false };
}
