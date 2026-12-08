/**
 * Cross-border interconnections. Status labels come from the cited public reports, with the date each
 * status was read; anything not confirmed by a source is labelled "Not yet verified".
 */
export type InterconnectionStatus = "Operational" | "Under construction" | "Planned" | "Proposed" | "Not yet verified";

export interface InterconnectionSource {
  title: string;
  publisher: string;
  url: string;
  date: string;
}

export interface Interconnection {
  id: string;
  name: string;
  countries: string[];
  kv: number | null;
  status: InterconnectionStatus;
  /** When the status was last confirmed by a source. */
  statusAsOf: string;
  route: string;
  detail: string;
  /** Where the twin can place a simulated exchange, and the line that carries it. */
  model: { point: string; line: string | null; note: string } | null;
  sources: InterconnectionSource[];
}

export const INTERCONNECTIONS: Interconnection[] = [
  {
    id: "IC-KEN-400",
    name: "Kenya–Tanzania 400 kV",
    countries: ["Kenya"],
    kv: 400,
    status: "Operational",
    statusAsOf: "December 2024",
    route: "Isinya (Kenya) – Namanga – Arusha (Lemugur) – Singida",
    detail:
      "KETRACO energised the Kenyan section in December 2024. A power exchange agreement between Kenya Power and TANESCO, with a wheeling agreement with KETRACO, provides for imports of Ethiopian power through Kenya starting at 100 MW and rising to 200 MW within three years.",
    model: { point: "XN-KEN-ISINYA", line: "LN-400-LEMUGUR-ISINYA-1", note: "Exchange placed at the Isinya border node." },
    sources: [
      { title: "KETRACO energises Kenya–Tanzania power line", publisher: "KETRACO", url: "https://www.ketraco.co.ke/node/907", date: "2024-12-13" },
      { title: "Tanzania seals 400 MW power import deal with Kenya", publisher: "Construction Review", url: "https://constructionreviewonline.com/tanzania-seals-400-mw-power-import-deal-with-kenya/", date: "2025-07-21" },
    ],
  },
  {
    id: "IC-ZMB-400",
    name: "Tanzania–Zambia 400 kV (TAZA)",
    countries: ["Zambia"],
    kv: 400,
    status: "Under construction",
    statusAsOf: "October 2026",
    route: "Iringa – Mbeya – Tunduma (Nkangamo) – Sumbawanga (Malangali) – Nakonde border",
    detail:
      "About 618 km on the Tanzanian side. The Energy Ministry put overall progress at 92% in October 2026 with commissioning expected in December 2026; an earlier target was May 2026.",
    model: {
      point: "SS-MBE-MBEYA",
      line: "LN-220-MAKAMBAKO-MBEYA-1",
      note: "TAZA's own 400 kV substations are not in the EWURA annexes yet, so the exchange is placed at Mbeya 220 kV and flows over the existing Makambako–Mbeya 220 kV line, which limits it. Simulated as if commissioned.",
    },
    sources: [
      { title: "Tanzania–Zambia power line 92 percent complete", publisher: "Rio Times", url: "https://www.riotimesonline.com/tanzania-zambia-power-line-92-percent-2026/", date: "2026-10-16" },
      { title: "Zambia–Tanzania Interconnector factsheet", publisher: "EU Delegation to Zambia", url: "https://www.eeas.europa.eu/sites/default/files/2025/documents/Zambia%20Tanzania%20Interconnector.pdf", date: "2025" },
    ],
  },
  {
    id: "IC-RUSUMO-220",
    name: "Rusumo 220 kV (Rwanda, Burundi)",
    countries: ["Rwanda", "Burundi"],
    kv: 220,
    status: "Operational",
    statusAsOf: "December 2025",
    route: "Rusumo Falls (shared plant) – Nyakanazi",
    detail: "Tanzania's one-third share of the 80 MW Rusumo plant (26.67 MW) is listed among grid plants in EWURA's December 2025 report.",
    model: { point: "XN-KAG-RUSUMO", line: "LN-220-NYAKANAZI-RUSUMO-1", note: "Exchange placed at the Rusumo node, on top of Tanzania's plant share." },
    sources: [
      {
        title: "Electricity Sub-Sector Regulatory Performance Updates, December 2025 (Annex 20)",
        publisher: "EWURA",
        url: "https://www.ewura.go.tz/uploads/documents/en-1771937532-Electricty%20Sub-Sector%20Performance%20Updates_Dec_2025.pdf",
        date: "2025-12",
      },
    ],
  },
  {
    id: "IC-UGA-220",
    name: "Uganda–Tanzania 220 kV (Masaka–Mwanza)",
    countries: ["Uganda"],
    kv: 220,
    status: "Planned",
    statusAsOf: "Date not given by the source",
    route: "Masaka (Uganda) – Mutukula – Mwanza, about 298 km",
    detail: "UETCL describes the project as in procurement and contractor mobilisation.",
    model: { point: "SS-MWA-MWANZA", line: "LN-220-SHINYANGA-MWANZA-1", note: "Exchange placed at Mwanza 220 kV. Simulated as if built." },
    sources: [
      { title: "Uganda–Tanzania power interconnection to start", publisher: "Daily Monitor", url: "https://www.monitor.co.ug/uganda/business/markets/uganda-tanzania-power-interconnection-to-start-5508436", date: "undated" },
      { title: "Masaka – Mwanza Transmission Line Project", publisher: "AU-PIDA", url: "https://au-pida.org/prospectus/brochure-onepage.php?id=79", date: "undated" },
    ],
  },
  {
    id: "IC-UGA-KAGERA",
    name: "Uganda supply to Kagera (132 kV)",
    countries: ["Uganda"],
    kv: 132,
    status: "Not yet verified",
    statusAsOf: "—",
    route: "Masaka – Mutukula – Kyaka",
    detail:
      "Kyaka and Kibeta appear in EWURA's substation annex but no listed transmission line reaches them, which fits a supply from Uganda. Not confirmed by a source the twin has read.",
    model: null,
    sources: [],
  },
  {
    id: "IC-ZMB-SUMBAWANGA",
    name: "Zambia supply to Rukwa (66 kV)",
    countries: ["Zambia"],
    kv: 66,
    status: "Not yet verified",
    statusAsOf: "—",
    route: "Zambia – Tunduma – Sumbawanga",
    detail: "Sumbawanga appears in EWURA's substation annex with no listed line from the national grid. A cross-border supply is commonly reported but not confirmed by a source the twin has read.",
    model: null,
    sources: [],
  },
  {
    id: "IC-MWI-400",
    name: "Tanzania–Malawi 400 kV",
    countries: ["Malawi"],
    kv: 400,
    status: "Proposed",
    statusAsOf: "Undated AU-PIDA project sheet",
    route: "Kyela (Tanzania) – Songwe (Malawi)",
    detail: "Listed as a project in the Programme for Infrastructure Development in Africa (PIDA). No construction reported in the sources read.",
    model: null,
    sources: [
      {
        title: "Kyela (Tanzania) – Songwe (Malawi) 400 kV Transmission Line",
        publisher: "AU-PIDA",
        url: "https://lfs.au-pida.org/uploads/files/Fiches/03/Energy/8.Kyela-Tanzania-%E2%80%93-Songwe-Malawi-400-kV-Transmission-Line.pdf",
        date: "undated",
      },
    ],
  },
  {
    id: "IC-MOZ",
    name: "Tanzania–Mozambique",
    countries: ["Mozambique"],
    kv: null,
    status: "Not yet verified",
    statusAsOf: "—",
    route: "Southern Tanzania – northern Mozambique",
    detail: "A Tanzania–Mozambique link is often mentioned as a way to join the Southern African Power Pool, but the twin has not found a source giving its route, voltage or status.",
    model: null,
    sources: [],
  },
];
