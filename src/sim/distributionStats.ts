/**
 * Published distribution statistics and the region table used by the synthetic distribution layer.
 * Every number carries the source id it came from (see data/sources.json). Nothing here is per feeder:
 * TANESCO does not publish feeder routes, so the feeders themselves are generated (see distribution.ts).
 */

export interface PublishedStat {
  value: number;
  unit: string;
  label: string;
  source: string;
  ref?: string;
  period?: string;
}

export const DIST_STATS = {
  customers: { value: 4_982_259, unit: "customers", label: "TANESCO customers", source: "EWURA-FY2023-24-PERF", period: "June 2024" },
  distributionKm: { value: 188_266.23, unit: "km", label: "Distribution lines (33 kV, 11 kV and low voltage)", source: "EWURA-FY2023-24-PERF", period: "June 2024" },
  lossesPct: { value: 14.61, unit: "%", label: "Transmission and distribution losses", source: "EWURA-FY2023-24-PERF", period: "FY2023/24" },
  saifi: { value: 14, unit: "interruptions per customer per year", label: "SAIFI (national)", source: "EWURA-FY2023-24-PERF", period: "FY2023/24" },
  saidi: { value: 554, unit: "minutes per customer per year", label: "SAIDI (national)", source: "EWURA-FY2023-24-PERF", period: "FY2023/24" },
  caidi: { value: 40.8, unit: "minutes per interruption", label: "CAIDI (national)", source: "EWURA-FY2023-24-PERF", period: "FY2023/24" },
  saifiPrev: { value: 26, unit: "interruptions per customer per year", label: "SAIFI (national)", source: "EWURA-FY2023-24-PERF", period: "FY2022/23" },
  saidiPrev: { value: 1536, unit: "minutes per customer per year", label: "SAIDI (national)", source: "EWURA-FY2023-24-PERF", period: "FY2022/23" },
  saifiTarget: { value: 3, unit: "interruptions per customer per year", label: "SAIFI target (TZS 1374:2011)", source: "NAO-2020-RELIABILITY" },
  saidiTarget: { value: 650, unit: "minutes per customer per year", label: "SAIDI target (TZS 1374:2011)", source: "NAO-2020-RELIABILITY" },
  outages33: { value: 1548, unit: "outages per year", label: "Average outages on 33 kV lines", source: "NAO-2020-RELIABILITY", period: "2016/17–2018/19" },
  outages11: { value: 489, unit: "outages per year", label: "Average outages on 11 kV lines", source: "NAO-2020-RELIABILITY", period: "2016/17–2018/19" },
} satisfies Record<string, PublishedStat>;

export type Utility = "TANESCO" | "ZECO";

export interface RegionInfo {
  /** Code used in asset ids (SS-<code>-...). */
  code: string;
  /** Region id of the boundary polygon, or null when the boundary set has none. */
  id: string | null;
  name: string;
  utility: Utility;
  note?: string;
}

/**
 * The 31 regions. Codes match the substation ids. The boundary set (geoBoundaries ADM1) has 30 polygons:
 * Songwe is not split from Mbeya there. Zanzibar's five regions are served by ZECO, not TANESCO.
 */
export const REGIONS: RegionInfo[] = [
  { code: "ARU", id: "RG-TZ-01", name: "Arusha", utility: "TANESCO" },
  { code: "DSM", id: "RG-TZ-02", name: "Dar es Salaam", utility: "TANESCO" },
  { code: "DOD", id: "RG-TZ-03", name: "Dodoma", utility: "TANESCO" },
  { code: "GEI", id: "RG-TZ-27", name: "Geita", utility: "TANESCO" },
  { code: "IRI", id: "RG-TZ-04", name: "Iringa", utility: "TANESCO" },
  { code: "KAG", id: "RG-TZ-05", name: "Kagera", utility: "TANESCO" },
  { code: "KAT", id: "RG-TZ-28", name: "Katavi", utility: "TANESCO" },
  { code: "KIG", id: "RG-TZ-08", name: "Kigoma", utility: "TANESCO" },
  { code: "KIL", id: "RG-TZ-09", name: "Kilimanjaro", utility: "TANESCO" },
  { code: "LIN", id: "RG-TZ-12", name: "Lindi", utility: "TANESCO" },
  { code: "MNY", id: "RG-TZ-26", name: "Manyara", utility: "TANESCO" },
  { code: "MAR", id: "RG-TZ-13", name: "Mara", utility: "TANESCO" },
  { code: "MBE", id: "RG-TZ-14", name: "Mbeya", utility: "TANESCO" },
  { code: "MOR", id: "RG-TZ-16", name: "Morogoro", utility: "TANESCO" },
  { code: "MTW", id: "RG-TZ-17", name: "Mtwara", utility: "TANESCO" },
  { code: "MWA", id: "RG-TZ-18", name: "Mwanza", utility: "TANESCO" },
  { code: "NJO", id: "RG-TZ-29", name: "Njombe", utility: "TANESCO" },
  { code: "PWA", id: "RG-TZ-19", name: "Pwani", utility: "TANESCO" },
  { code: "RUK", id: "RG-TZ-20", name: "Rukwa", utility: "TANESCO" },
  { code: "RUV", id: "RG-TZ-21", name: "Ruvuma", utility: "TANESCO" },
  { code: "SHI", id: "RG-TZ-22", name: "Shinyanga", utility: "TANESCO" },
  { code: "SIM", id: "RG-TZ-30", name: "Simiyu", utility: "TANESCO", note: "No grid substation is listed in this region; it is supplied over 33 kV from neighbouring regions." },
  { code: "SIN", id: "RG-TZ-23", name: "Singida", utility: "TANESCO" },
  { code: "SON", id: null, name: "Songwe", utility: "TANESCO", note: "No grid substation is listed in this region, and the boundary set has no Songwe polygon (it is still part of Mbeya there)." },
  { code: "TAB", id: "RG-TZ-24", name: "Tabora", utility: "TANESCO" },
  { code: "TAN", id: "RG-TZ-25", name: "Tanga", utility: "TANESCO" },
  { code: "ZN-UW", id: "RG-TZ-15", name: "Zanzibar Urban/West", utility: "ZECO" },
  { code: "ZN-N", id: "RG-TZ-07", name: "Zanzibar North", utility: "ZECO" },
  { code: "ZN-SC", id: "RG-TZ-11", name: "Zanzibar South & Central", utility: "ZECO" },
  { code: "PB-N", id: "RG-TZ-06", name: "North Pemba", utility: "ZECO" },
  { code: "PB-S", id: "RG-TZ-10", name: "South Pemba", utility: "ZECO" },
];

export const ZECO_NOTE =
  "Zanzibar's distribution network belongs to the Zanzibar Electricity Corporation (ZECO), a separate utility with its own regulator (ZURA). The twin models only the bulk supply from the mainland grid and generates no feeders here.";

export const regionByCode = new Map(REGIONS.map((r) => [r.code, r]));
export const regionById = new Map(REGIONS.filter((r) => r.id).map((r) => [r.id as string, r]));
