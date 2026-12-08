import { z } from "zod";

/**
 * Shared asset contract. Kept free of React so the data build script, the app
 * and (later) a Python backend via JSON Schema can all use the same rules.
 */

/** How much to trust a value. Shown as a badge next to every number. */
export const Confidence = z.enum(["verified", "published", "estimated", "simulated", "unknown"]);
export type Confidence = z.infer<typeof Confidence>;

/** How precise a map position is. Nothing in V1 is surveyed. */
export const LocationPrecision = z.enum(["surveyed", "locality", "unknown"]);
export type LocationPrecision = z.infer<typeof LocationPrecision>;

export const SourceRef = z.object({
  id: z.string(), // key into data/sources.json
  ref: z.string().optional(), // table row, page
});
export type SourceRef = z.infer<typeof SourceRef>;

export const Provenance = z.object({
  confidence: Confidence,
  sources: z.array(SourceRef).min(1),
  note: z.string().optional(),
});
export type Provenance = z.infer<typeof Provenance>;

export const Location = z.object({
  precision: LocationPrecision,
  note: z.string(),
  sources: z.array(SourceRef).min(1),
});
export type Location = z.infer<typeof Location>;

export const Kv = z.union([z.literal(400), z.literal(220), z.literal(132), z.literal(66)]);
export type Kv = z.infer<typeof Kv>;
export const KV_LEVELS = [400, 220, 132, 66] as const satisfies readonly Kv[];

/** Two- to four-letter admin region code used inside IDs, e.g. DSM, MOR. */
export const RegionCode = z.string().regex(/^[A-Z]{2,4}$/);

export const SubstationId = z.string().regex(/^SS-[A-Z]{2,4}-[A-Z0-9-]+$/);
export const NodeId = z.string().regex(/^XN-[A-Z]{2,4}-[A-Z0-9-]+$/);
export const PlantId = z.string().regex(/^PP-[A-Z]{2,4}-[A-Z0-9-]+$/);
export const LineId = z.string().regex(/^LN-(400|220|132|66)-[A-Z0-9-]+-[0-9]+$/);
export const RegionId = z.string().regex(/^RG-TZ-[0-9]{2}$/);

/** A published number together with its own provenance. */
export const Value = z.object({
  value: z.number().nullable(),
  unit: z.string(),
  confidence: Confidence,
  source: SourceRef.optional(),
  note: z.string().optional(),
});
export type Value = z.infer<typeof Value>;

export const Substation = z.object({
  kind: z.literal("substation"),
  id: SubstationId,
  name: z.string(),
  nameAsPublished: z.string(),
  region: RegionCode,
  regionAsPublished: z.string(),
  /** Derived from the lines that connect to it; empty when no listed line does. */
  voltagesKv: z.array(Kv),
  installedMva: Value,
  peakLoadMva: Value,
  loadingPct: Value,
  n1Secure: z.boolean().nullable(),
  defectiveMva: Value,
  location: Location,
  provenance: Provenance,
});
export type Substation = z.infer<typeof Substation>;

/** Line endpoints that are not in the EWURA substation annex (border points, Zanzibar, cable joints). */
export const GridNode = z.object({
  kind: z.literal("node"),
  id: NodeId,
  name: z.string(),
  nodeType: z.string(),
  region: RegionCode,
  location: Location,
  provenance: Provenance,
});
export type GridNode = z.infer<typeof GridNode>;

export const LineParams = z.object({
  rOhmPerKm: z.number(),
  xOhmPerKm: z.number(),
  bUsPerKm: z.number(),
  confidence: Confidence,
  note: z.string(),
});

export const Line = z.object({
  kind: z.literal("line"),
  id: LineId,
  name: z.string(),
  nameAsPublished: z.string(),
  kv: Kv,
  from: z.string(),
  to: z.string(),
  circuit: z.number().int().positive(),
  lengthKm: Value,
  capacityMw: Value,
  outageCount: Value,
  outageMinutes: Value,
  params: LineParams,
  /** "schematic" = straight link between endpoint markers, not the real route. */
  geometry: z.enum(["schematic", "none"]),
  mappingNote: z.string().optional(),
  provenance: Provenance,
});
export type Line = z.infer<typeof Line>;

export const Plant = z.object({
  kind: z.literal("plant"),
  id: PlantId,
  name: z.string(),
  fuel: z.enum(["Hydro", "Gas", "Diesel", "Solar", "Wind", "Biomass", "Coal"]),
  ownership: z.string(),
  licensee: z.string(),
  region: RegionCode,
  grid: z.enum(["Main-Grid", "Off-Grid"]),
  capacityMw: Value,
  connectsTo: z.string().nullable(),
  location: Location,
  provenance: Provenance,
});
export type Plant = z.infer<typeof Plant>;

export const Region = z.object({
  kind: z.literal("region"),
  id: RegionId,
  name: z.string(),
  iso: z.string(),
  provenance: Provenance,
});
export type Region = z.infer<typeof Region>;

export type Asset = Substation | GridNode | Line | Plant;

export const Source = z.object({
  id: z.string(),
  title: z.string(),
  publisher: z.string(),
  url: z.string().url(),
  published: z.string(),
  retrieved: z.iso.date(),
  licence: z.string(),
  notes: z.string().optional(),
});
export type Source = z.infer<typeof Source>;
