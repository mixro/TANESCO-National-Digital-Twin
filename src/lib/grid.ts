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

export const BASEMAP_STYLE = {
  light: "https://tiles.openfreemap.org/styles/positron",
  // OpenFreeMap's near-black style; closest to the app's #0b0f14 dark palette.
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

/** Overlay colours that must contrast with each basemap. */
export const MAP_THEME = {
  light: {
    fallbackBg: "#eef2f5",
    regionFill: "#0f172a",
    regionFillOpacity: 0.02,
    regionLine: "#64748b",
    regionLabel: "#94a3b8",
    halo: "#ffffff",
    label: "#1e293b",
    markerStroke: "#ffffff",
    ink: "#0f172a",
    nodeFill: "#ffffff",
    flowDash: "#ffffff",
  },
  dark: {
    fallbackBg: "#0b0f14",
    regionFill: "#7cc4ff",
    regionFillOpacity: 0.025,
    regionLine: "#3a4a5c",
    regionLabel: "#5d6b7a",
    halo: "#0b0f14",
    label: "#e6edf3",
    markerStroke: "#0b0f14",
    ink: "#e6edf3",
    nodeFill: "#121821",
    flowDash: "#e6edf3",
  },
} as const;
