import type { GeoFC } from "@/data/api";
import type { SimResult } from "@/sim/network";
import type { ContingencyResult } from "@/sim/contingency";

/** Lines enriched with simulated loading, for map styling. */
export function flowLines(lines: GeoFC, result: SimResult | null, n1: ContingencyResult | null = null): GeoFC {
  const outcome = new Map(n1?.cases.map((c) => [c.id, c.outcome]) ?? []);
  return {
    type: "FeatureCollection",
    features: lines.features.map((f) => {
      const r = result?.lines[String(f.properties.id)];
      return {
        ...f,
        properties: {
          ...f.properties,
          loading: r?.energised && r.loadingPct !== null ? r.loadingPct : -1,
          n1: outcome.get(String(f.properties.id)) ?? "none",
          state: !r ? "none" : !r.inService ? "out" : !r.energised ? "dead" : "on",
        },
      };
    }),
  };
}

/** One chevron per energised line at its midpoint, pointing in the direction of active power flow. */
export function flowArrows(lines: GeoFC, result: SimResult | null): GeoFC {
  const features: GeoFC["features"] = [];
  if (!result) return { type: "FeatureCollection", features };
  for (const f of lines.features) {
    if (f.geometry.type !== "LineString") continue;
    const r = result.lines[String(f.properties.id)];
    if (!r?.energised || Math.abs(r.pFromMw) < 1) continue;
    let [a, b] = f.geometry.coordinates as [number, number][];
    if (!a || !b) continue;
    if (r.pFromMw < 0) [a, b] = [b, a];
    const lat0 = ((a[1] + b[1]) / 2) * (Math.PI / 180);
    const k = Math.cos(lat0);
    // work in a locally equal-area frame
    const ax = a[0] * k;
    const bx = b[0] * k;
    const dx = bx - ax;
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const ux = dx / len;
    const uy = dy / len;
    const s = Math.min(0.09, len * 0.3);
    const mx = (ax + bx) / 2;
    const my = (a[1] + b[1]) / 2;
    const tip = [mx + (ux * s) / 2, my + (uy * s) / 2];
    const back = [mx - (ux * s) / 2, my - (uy * s) / 2];
    const w1 = [(back[0] as number) - uy * s * 0.55, (back[1] as number) + ux * s * 0.55];
    const w2 = [(back[0] as number) + uy * s * 0.55, (back[1] as number) - ux * s * 0.55];
    features.push({
      type: "Feature",
      properties: { id: f.properties.id, kv: f.properties.kv, loading: r.loadingPct ?? -1 },
      geometry: {
        type: "LineString",
        coordinates: [w1, tip, w2].map((p) => [(p[0] as number) / k, p[1] as number]),
      },
    });
  }
  return { type: "FeatureCollection", features };
}
