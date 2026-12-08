import { useEffect } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { MapView } from "@/features/map/MapView";
import { LayerPanel } from "@/features/map/LayerPanel";
import { AssetSearch } from "@/features/search/AssetSearch";
import { Inspector } from "@/features/inspector/Inspector";
import { useUi } from "@/state/ui";

export function MapPage() {
  const search = useSearch({ from: "/map" });
  const navigate = useNavigate({ from: "/map" });
  const selectedId = useUi((s) => s.selectedId);
  const select = useUi((s) => s.select);

  // URL -> state once on entry, so shared links open the same asset.
  useEffect(() => {
    if (search.asset && search.asset !== useUi.getState().selectedId) select(search.asset, { focus: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // state -> URL
  useEffect(() => {
    if ((search.asset ?? null) !== selectedId) {
      void navigate({ search: { asset: selectedId ?? undefined }, replace: true });
    }
  }, [selectedId, search.asset, navigate]);

  return (
    <div className="flex min-w-0 flex-1">
      <div className="relative min-w-0 flex-1">
        <MapView />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 pl-14">
          <div className="pointer-events-auto">
            <AssetSearch />
          </div>
          <div className="pointer-events-auto">
            <LayerPanel />
          </div>
        </div>
      </div>
      <Inspector />
    </div>
  );
}
