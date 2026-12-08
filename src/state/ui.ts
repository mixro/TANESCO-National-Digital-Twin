import { create } from "zustand";

export type LayerKey = "kv400" | "kv220" | "kv132" | "kv66" | "plants" | "regions" | "labels" | "feeders";

type UiState = {
  selectedId: string | null;
  /** Bumped when the map should fly to the selection (search, table, links). */
  focusTick: number;
  layers: Record<LayerKey, boolean>;
  select: (id: string | null, opts?: { focus?: boolean }) => void;
  toggleLayer: (key: LayerKey) => void;
};

export const useUi = create<UiState>((set) => ({
  selectedId: null,
  focusTick: 0,
  layers: { kv400: true, kv220: true, kv132: true, kv66: false, plants: true, regions: true, labels: true, feeders: true },
  select: (id, opts) => set((s) => ({ selectedId: id, focusTick: opts?.focus ? s.focusTick + 1 : s.focusTick })),
  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),
}));
