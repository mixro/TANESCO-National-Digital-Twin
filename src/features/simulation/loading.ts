/** Shared colour scale for line loading (map, tables, inspector). */
export const LOADING_STOPS: [number, string][] = [
  [0, "#22c55e"],
  [50, "#84cc16"],
  [80, "#eab308"],
  [100, "#f97316"],
  [120, "#dc2626"],
];

export function loadingColor(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return "#94a3b8";
  let c = LOADING_STOPS[0]?.[1] as string;
  for (const [v, col] of LOADING_STOPS) if (pct >= v) c = col;
  return c;
}

export const OUT_OF_SERVICE_COLOR = "#6b7280";
