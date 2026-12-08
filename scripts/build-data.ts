/**
 * Builds the static data the app reads (public/data/*.json|geojson) from the
 * hand-transcribed CSVs in data/raw. Every record is validated with the shared
 * zod schemas; the build fails on a bad row or a dangling reference.
 *
 *   npm run data
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  GridNode,
  Line,
  Plant,
  Region,
  Source,
  Substation,
  type Kv,
  type Value,
} from "../src/schemas/assets.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = (f: string) => readFileSync(join(root, "data", "raw", f), "utf8");
const out = join(root, "public", "data");
mkdirSync(out, { recursive: true });

// ---------- tiny CSV reader (no quoted commas in our files) ----------
function csv(file: string): Record<string, string>[] {
  const lines = raw(file).trim().split(/\r?\n/);
  const header = (lines.shift() ?? "").split(",");
  return lines.map((l, i) => {
    const cells = l.split(",");
    if (cells.length !== header.length) {
      throw new Error(`${file}: row ${i + 2} has ${cells.length} cells, expected ${header.length}`);
    }
    return Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? "").trim()]));
  });
}
const num = (s: string | undefined): number | null => (s === undefined || s === "" ? null : Number(s));
const req = (r: Record<string, string>, k: string): string => {
  const v = r[k];
  if (v === undefined) throw new Error(`missing column ${k}`);
  return v;
};

// ---------- sources ----------
const sources = z.array(Source).parse(JSON.parse(readFileSync(join(root, "data", "sources.json"), "utf8")));
const sourceIds = new Set(sources.map((s) => s.id));
const src = (id: string, ref?: string) => {
  if (!sourceIds.has(id)) throw new Error(`unknown source ${id}`);
  return ref ? { id, ref } : { id };
};

const published = (value: number | null, unit: string, source: ReturnType<typeof src>, note?: string): Value => ({
  value,
  unit,
  confidence: value === null ? "unknown" : "published",
  source,
  ...(value === null ? { note: note ?? "Blank in the source table" } : note ? { note } : {}),
});

// ---------- substations ----------
const DISPLAY_NAMES: Record<string, string> = {
  "CHALINZE-400": "Chalinze 400/220 kV (new)",
  "CHALINZE-132": "Chalinze 132 kV (old)",
  "UBUNGO-220": "Ubungo 220 kV",
  "UBUNGO-132": "Ubungo 132 kV",
  "KINYEREZI-1": "Kinyerezi I",
  "KINYEREZI-2": "Kinyerezi II",
  MLANDIZI: "Mlandizi",
  "MPOMVU-GEITA": "Mpomvu (Geita)",
  "DEGE-KIGAMBONI": "Dege (Kigamboni)",
  NPF: "New Pangani Falls",
  NYM: "Nyumba ya Mungu",
  URAMBO: "Urambo (Uhuru)",
  KIA: "KIA",
  JNHPP: "JNHPP",
  NCC: "NCC (City Centre)",
};
const titleCase = (slug: string) =>
  slug
    .split("-")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");

const ssRows = csv("ewura-2025-12-annex22-substations.csv");
const ssLoc = new Map(csv("substation-locations.csv").map((r) => [req(r, "sn"), r]));

type Point = [number, number];
const coords = new Map<string, Point | null>(); // slug -> [lon, lat]
const slugToId = new Map<string, string>();

const substations: Substation[] = ssRows.map((r) => {
  const sn = req(r, "sn");
  const loc = ssLoc.get(sn);
  if (!loc) throw new Error(`no location row for substation ${sn}`);
  const slug = req(loc, "slug");
  const region = req(loc, "admin_region");
  const id = `SS-${region}-${slug}`;
  const lat = num(loc.lat);
  const lon = num(loc.lon);
  coords.set(slug, lat !== null && lon !== null ? [lon, lat] : null);
  slugToId.set(slug, id);
  const s = src("EWURA-2025-12-A22", `S/N ${sn}`);
  const installed = num(r.installed_mva);
  const peak = num(r.peak_load_mva);
  return {
    kind: "substation",
    id,
    name: DISPLAY_NAMES[slug] ?? titleCase(slug),
    nameAsPublished: req(r, "name"),
    region,
    regionAsPublished: req(r, "region_ewura"),
    voltagesKv: [],
    installedMva: published(installed, "MVA", s),
    peakLoadMva: published(peak, "MVA", s),
    loadingPct: {
      value: installed && peak !== null ? Math.round((peak / installed) * 1000) / 10 : null,
      unit: "%",
      confidence: installed && peak !== null ? "published" : "unknown",
      note: "Computed here as peak load ÷ installed capacity from the published values",
    },
    n1Secure: r.n1 === "1" ? true : null,
    defectiveMva: published(num(r.defective_mva) ?? 0, "MVA", s, undefined),
    location: {
      precision: lat !== null ? "locality" : "unknown",
      note: req(loc, "location_note"),
      sources: [src("TWIN-LOCALITY")],
    },
    provenance: {
      confidence: "published",
      sources: [s],
      note: "Name, region, capacity, peak load and N-1 flag as published by EWURA. Position is approximate.",
    },
  } satisfies Substation;
});

// ---------- other nodes (endpoints not in Annex 22) ----------
const nodes: GridNode[] = csv("other-nodes.csv").map((r) => {
  const slug = req(r, "slug");
  const region = req(r, "admin_region");
  const id = `XN-${region}-${slug}`;
  const lat = num(r.lat);
  const lon = num(r.lon);
  coords.set(slug, lat !== null && lon !== null ? [lon, lat] : null);
  slugToId.set(slug, id);
  return {
    kind: "node",
    id,
    name: req(r, "name"),
    nodeType: req(r, "kind"),
    region,
    location: {
      precision: lat !== null ? "locality" : "unknown",
      note: req(r, "location_note"),
      sources: [src("TWIN-LOCALITY")],
    },
    provenance: {
      confidence: "estimated",
      sources: [src("EWURA-2025-12-A21")],
      note: "Line endpoint named in Annex 21 but not listed as a grid substation in Annex 22.",
    },
  } satisfies GridNode;
});

// ---------- lines ----------
const TYPICAL: Record<Kv, { r: number; x: number; b: number }> = {
  400: { r: 0.03, x: 0.32, b: 3.6 },
  220: { r: 0.08, x: 0.41, b: 2.8 },
  132: { r: 0.16, x: 0.4, b: 2.85 },
  66: { r: 0.3, x: 0.4, b: 2.8 },
};
const ends = new Map(csv("line-endpoints.csv").map((r) => [req(r, "sn"), r]));
const nameOf = (slug: string) =>
  substations.find((s) => s.id === slugToId.get(slug))?.name ?? nodes.find((n) => n.id === slugToId.get(slug))?.name ?? slug;

const lines: Line[] = csv("ewura-2025-12-annex21-lines.csv").map((r) => {
  const sn = req(r, "sn");
  const e = ends.get(sn);
  if (!e) throw new Error(`no endpoint mapping for line ${sn}`);
  const kv = Number(req(r, "kv")) as Kv;
  const from = req(e, "from");
  const to = req(e, "to");
  for (const slug of [from, to]) if (!slugToId.has(slug)) throw new Error(`line ${sn}: unknown endpoint ${slug}`);
  const circuit = Number(req(e, "circuit"));
  const id = `LN-${kv}-${from}-${to}-${circuit}`;
  const a = coords.get(from);
  const b = coords.get(to);
  const s = src("EWURA-2025-12-A21", `S/N ${sn}`);
  const t = TYPICAL[kv];
  const mappingNote = req(e, "mapping_note");
  return {
    kind: "line",
    id,
    name: `${nameOf(from)} – ${nameOf(to)} ${kv} kV${circuit > 1 ? ` (${circuit})` : ""}`,
    nameAsPublished: req(r, "name"),
    kv,
    from: slugToId.get(from) as string,
    to: slugToId.get(to) as string,
    circuit,
    lengthKm: published(num(r.route_km), "km", s),
    capacityMw: published(num(r.capacity_mw), "MW", s, "Column headed “Capacity (MW)” in Annex 21"),
    outageCount: published(num(r.outage_frequency), "outages", s),
    outageMinutes: published(num(r.outage_duration_min), "min", s),
    params: {
      rOhmPerKm: t.r,
      xOhmPerKm: t.x,
      bUsPerKm: t.b,
      confidence: "estimated",
      note: `Typical ${kv} kV overhead-line values, not published for this line.`,
    },
    geometry: a && b ? "schematic" : "none",
    ...(mappingNote ? { mappingNote } : {}),
    provenance: {
      confidence: "published",
      sources: [s],
      note: "Voltage, length, capacity and outages as published. Route drawn as a straight schematic link.",
    },
  } satisfies Line;
});

// voltages per substation from connected lines
for (const ss of substations) {
  const kvs = new Set<Kv>();
  for (const l of lines) if (l.from === ss.id || l.to === ss.id) kvs.add(l.kv);
  ss.voltagesKv = [...kvs].sort((x, y) => y - x);
}

// ---------- plants ----------
const plants: Plant[] = csv("ewura-2025-12-annex20-plants-major.csv").map((r) => {
  const region = req(r, "admin_region");
  const s = src("EWURA-2025-12-A20", `No. ${req(r, "sn")}`);
  const conn = req(r, "connects_to");
  if (conn && !slugToId.has(conn)) throw new Error(`plant ${r.name}: unknown connection ${conn}`);
  return {
    kind: "plant",
    id: `PP-${region}-${req(r, "slug")}`,
    name: req(r, "name"),
    fuel: req(r, "fuel") as Plant["fuel"],
    ownership: req(r, "ownership"),
    licensee: req(r, "licensee"),
    region,
    grid: req(r, "grid") as Plant["grid"],
    capacityMw: published(num(r.capacity_mw), "MW", s),
    connectsTo: conn ? (slugToId.get(conn) as string) : null,
    location: { precision: "locality", note: req(r, "location_note"), sources: [src("TWIN-LOCALITY")] },
    provenance: {
      confidence: "published",
      sources: [s],
      note: "Capacity as published. Grid connection point is the project's assumption.",
    },
  } satisfies Plant;
});

// ---------- regions ----------
const adm1 = JSON.parse(raw("boundaries/geoBoundaries-TZA-ADM1_simplified.geojson")) as {
  features: { properties: { shapeName: string; shapeISO: string }; geometry: unknown }[];
};
const regionFeatures = adm1.features.map((f) => {
  const iso = f.properties.shapeISO; // TZ-01
  const props = Region.parse({
    kind: "region",
    id: `RG-${iso}`,
    name: f.properties.shapeName,
    iso,
    provenance: { confidence: "published", sources: [src("GEOBOUNDARIES-TZA-ADM1")] },
  });
  return { type: "Feature", id: props.id, properties: props, geometry: f.geometry };
});

// ---------- validate + integrity checks ----------
z.array(Substation).parse(substations);
z.array(GridNode).parse(nodes);
z.array(Line).parse(lines);
z.array(Plant).parse(plants);

const allIds = [...substations, ...nodes, ...lines, ...plants].map((a) => a.id);
const dupes = allIds.filter((id, i) => allIds.indexOf(id) !== i);
if (dupes.length) throw new Error(`duplicate ids: ${dupes.join(", ")}`);

// Tanzania + neighbours bounding box (Isinya is in Kenya)
for (const [slug, c] of coords) {
  if (c && (c[0] < 29 || c[0] > 41 || c[1] < -12 || c[1] > -0.9)) throw new Error(`${slug} outside the bounding box`);
}

// ---------- write ----------
// Map features carry only the flat fields MapLibre styles on; the inspector and
// tables read full records from assets.json by id.
const slugOf = (id: string) => id.split("-").slice(2).join("-");
const fc = (features: unknown[]) => ({ type: "FeatureCollection", features });
const point = (properties: Record<string, unknown>, c: Point) => ({
  type: "Feature",
  properties,
  geometry: { type: "Point", coordinates: c },
});
const write = (name: string, data: unknown) => writeFileSync(join(out, name), JSON.stringify(data));

write(
  "substations.geojson",
  fc(
    substations.flatMap((s) => {
      const c = coords.get(slugOf(s.id));
      return c
        ? [point({ id: s.id, kind: s.kind, name: s.name, maxKv: s.voltagesKv[0] ?? 0, installedMva: s.installedMva.value }, c)]
        : [];
    }),
  ),
);
write(
  "nodes.geojson",
  fc(
    nodes.flatMap((n) => {
      const c = coords.get(slugOf(n.id));
      return c ? [point({ id: n.id, kind: n.kind, name: n.name }, c)] : [];
    }),
  ),
);
const plantRows = new Map(csv("ewura-2025-12-annex20-plants-major.csv").map((r) => [`PP-${r.admin_region}-${r.slug}`, r]));
write(
  "plants.geojson",
  fc(
    plants.map((p) => {
      const row = plantRows.get(p.id);
      return point({ id: p.id, kind: p.kind, name: p.name, fuel: p.fuel, capacityMw: p.capacityMw.value }, [
        Number(row?.lon),
        Number(row?.lat),
      ]);
    }),
  ),
);
write(
  "lines.geojson",
  fc(
    lines
      .filter((l) => l.geometry === "schematic")
      .map((l) => ({
        type: "Feature",
        properties: { id: l.id, kind: l.kind, name: l.name, kv: l.kv },
        geometry: { type: "LineString", coordinates: [coords.get(slugOf(l.from)), coords.get(slugOf(l.to))] },
      })),
  ),
);
write("regions.geojson", fc(regionFeatures));
// Full records, including ones with no map position, for tables and the inspector.
write("assets.json", { substations, nodes, lines, plants });
write("sources.json", sources);

const unplaced = [...substations, ...nodes].filter((a) => a.location.precision === "unknown").map((a) => a.id);
console.log(
  `data: ${substations.length} substations, ${nodes.length} other nodes, ${lines.length} lines ` +
    `(${lines.filter((l) => l.geometry === "none").length} without geometry), ${plants.length} plants, ${regionFeatures.length} regions`,
);
if (unplaced.length) console.log(`data: no position for ${unplaced.join(", ")}`);
