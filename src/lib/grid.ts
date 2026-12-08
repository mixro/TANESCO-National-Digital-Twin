import type { Asset, Kv } from "@/schemas/assets";

export const KV_COLORS: Record<Kv | 0, string> = {
  400: "#c2185b",
  220: "#1e63d6",
  132: "#0f9d58",
  66: "#e08600",
  0: "#8a9099",
};

export const FUEL_COLORS: Record<string, string> = {
  Hydro: "#0284c7",
  Gas: "#f97316",
  Diesel: "#57534e",
  Solar: "#eab308",
  Wind: "#14b8a6",
  Biomass: "#65a30d",
  Coal: "#1f2937",
};

export const KIND_LABEL: Record<Asset["kind"], string> = {
  substation: "Grid substation",
  line: "Transmission line",
  plant: "Power plant",
  node: "Line endpoint",
};

/** Tanzania with a small margin. */
export const TZ_BOUNDS: [[number, number], [number, number]] = [
  [29.0, -12.0],
  [41.0, -0.8],
];

export const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
