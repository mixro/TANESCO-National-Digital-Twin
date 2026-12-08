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
          mwLabel: r?.energised && Math.abs(r.pFromMw) >= 0.5 ? `${Math.abs(r.pFromMw).toFixed(0)} MW` : "",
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

/**
 * Energised lines drawn in the direction of active power flow, for the moving-dash animation: dashes travel from
 * the first coordinate to the last. `speed` is 0 (light), 1 (medium) or 2 (heavy loading).
 */
export function flowPaths(lines: GeoFC, result: SimResult | null): GeoFC {
  const features: GeoFC["features"] = [];
  if (!result) return { type: "FeatureCollection", features };
  for (const f of lines.features) {
    if (f.geometry.type !== "LineString") continue;
    const r = result.lines[String(f.properties.id)];
    if (!r?.energised || Math.abs(r.pFromMw) < 1) continue;
    const coords = f.geometry.coordinates as [number, number][];
    const pct = r.loadingPct ?? 0;
    features.push({
      type: "Feature",
      properties: { id: f.properties.id, kv: f.properties.kv, speed: pct >= 70 ? 2 : pct >= 30 ? 1 : 0, loading: r.loadingPct ?? -1, state: "on" },
      geometry: { type: "LineString", coordinates: r.pFromMw >= 0 ? coords : [...coords].reverse() },
    });
  }
  return { type: "FeatureCollection", features };
}

export interface PreparedPath {
  coords: [number, number][];
  /** Cumulative length in km at each vertex. */
  cum: number[];
  km: number;
  speedKmS: number;
  props: Record<string, unknown>;
}

const DOT_SPACING_KM = 28;
const SPEED_KM_S = [18, 32, 55];

function km(a: [number, number], b: [number, number]): number {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * k, b[1] - a[1]) * 111.32;
}

export function preparePaths(paths: GeoFC | undefined): PreparedPath[] {
  const out: PreparedPath[] = [];
  for (const f of paths?.features ?? []) {
    if (f.geometry.type !== "LineString") continue;
    const coords = f.geometry.coordinates as [number, number][];
    const cum = [0];
    for (let i = 1; i < coords.length; i++) cum.push((cum[i - 1] as number) + km(coords[i - 1]!, coords[i]!));
    const total = cum.at(-1) ?? 0;
    if (total < 1) continue;
    out.push({ coords, cum, km: total, speedKmS: SPEED_KM_S[Number(f.properties.speed) || 0] as number, props: f.properties });
  }
  return out;
}

/** Points spaced along each path, shifted by time so they travel in the direction of flow. */
export function flowDots(paths: PreparedPath[], tS: number): GeoFC {
  const features: GeoFC["features"] = [];
  for (const p of paths) {
    const n = Math.max(1, Math.round(p.km / DOT_SPACING_KM));
    const spacing = p.km / n;
    const offset = (tS * p.speedKmS) % spacing;
    let seg = 0;
    for (let k = 0; k < n; k++) {
      const d = offset + k * spacing;
      while (seg < p.cum.length - 2 && (p.cum[seg + 1] as number) < d) seg++;
      const a = p.coords[seg]!;
      const b = p.coords[seg + 1]!;
      const s0 = p.cum[seg] as number;
      const len = (p.cum[seg + 1] as number) - s0 || 1;
      const u = Math.min(1, Math.max(0, (d - s0) / len));
      features.push({ type: "Feature", properties: p.props, geometry: { type: "Point", coordinates: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] } });
    }
  }
  return { type: "FeatureCollection", features };
}
