import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import type { DistNetwork, DistResult } from "@/sim/distribution";

type Props = Record<string, unknown>;

/** One line feature per feeder section, coloured by loading on the map. All geometry is synthetic. */
export function feederSectionsGeo(net: DistNetwork, res: DistResult | null): FeatureCollection<LineString, Props> {
  const features: Feature<LineString, Props>[] = [];
  for (const f of net.feeders) {
    const r = res?.feeders.get(f.id);
    for (const s of f.sections) {
      const sr = r?.sections[s.idx];
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: s.coords },
        properties: {
          id: f.id,
          section: s.id,
          kv: f.kv,
          trunk: s.trunk,
          state: !r || sr?.energised ? "on" : "off",
          loading: sr && sr.energised ? Math.round(sr.loadingPct * 10) / 10 : -1,
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** One point per load point: a cluster of distribution transformers. */
export function transformerPointsGeo(net: DistNetwork, res: DistResult | null): FeatureCollection<Point, Props> {
  const features: Feature<Point, Props>[] = [];
  for (const f of net.feeders) {
    const r = res?.feeders.get(f.id);
    for (const n of f.nodes) {
      if (n.idx === 0) continue;
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: n.coord },
        properties: {
          id: f.id,
          node: n.id,
          kv: f.kv,
          count: n.transformers,
          label: `${n.transformers}×${n.dtKva}`,
          state: !r || r.nodeOn[n.idx] ? "on" : "off",
          vm: r?.nodeV[n.idx] ?? null,
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** Every coordinate of a feeder, for fitting the map to it. */
export function feederCoords(net: DistNetwork, id: string): [number, number][] {
  const f = net.byId.get(id);
  return f ? f.sections.flatMap((s) => s.coords) : [];
}
