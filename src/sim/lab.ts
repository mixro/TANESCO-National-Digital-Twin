/**
 * Simulation lab: predefined scenarios and the events that can be injected into the running twin. Each event
 * changes the shared simulation inputs (outages, demand, plant availability, cross-border exchange) or runs the
 * Estimated protection model, so its effects appear on every page. Everything here is SIMULATED.
 */
import type { Plant } from "@/schemas/assets";

export type LabAction =
  | { kind: "tripLine"; id: string }
  | { kind: "restoreLine"; id: string }
  | { kind: "tripTransformer"; id: string }
  | { kind: "tripPlant"; id: string }
  | { kind: "restorePlant"; id: string }
  /** Short circuit on a busbar; the Estimated protection clears it and the breakers it opens stay open. */
  | { kind: "busFault"; asset: string; kv?: number; busbarProtection?: boolean }
  /** Short circuit along a line at `at` (0 = its "from" end). */
  | { kind: "lineFault"; line: string; at: number; teleprotection?: boolean }
  /** Demand as % of published substation peaks; `step` applies the change at once (frequency dip). */
  | { kind: "demand"; pct: number }
  /** Available share of installed capacity for one fuel (drought, gas curtailment). */
  | { kind: "derate"; fuel: Plant["fuel"]; available: number }
  /** Scheduled cross-border exchange at a connection point (MW, negative = import). */
  | { kind: "exchange"; point: string; mw: number }
  /** The interconnector line trips; any import over it is lost. */
  | { kind: "interconnectorTrip"; point: string; line: string }
  /** Thermal overload protection on lines and transformers (enables cascades). */
  | { kind: "overloadProtection"; on: boolean }
  | { kind: "note"; text: string };

export interface LabStep {
  atS: number;
  action: LabAction;
}

export type ScenarioSeverity = "Minor" | "Major" | "Severe";

export interface LabScenario {
  id: string;
  name: string;
  category: "Generation" | "Demand" | "Network" | "Faults" | "Interconnection" | "Cascade";
  severity: ScenarioSeverity;
  description: string;
  /** What to look for while it runs. */
  watch: string;
  steps: LabStep[];
}

/** A line trips if it stays above this loading for this long, while overload protection is on (Estimated). */
export const OVERLOAD_TRIP_PCT = 115;
export const OVERLOAD_TRIP_S = 6;
export const TRANSFORMER_TRIP_PCT = 130;

export const LAB_ASSUMPTIONS: string[] = [
  "Scenarios change the same inputs as the rest of the twin (outages, demand, plant availability, exchange), so the load flow, map, overview, diagrams, alarms and event log all follow.",
  "A sudden loss of generation, import or a step up in demand replays the estimated frequency-response model (Phase 7) in the live frequency.",
  "When under-frequency load shedding operates, the shed share of demand is taken off the load flow. A collapse in the frequency model trips every generator (simulated blackout).",
  "Bus and line faults run the Estimated protection model; the breakers it opens stay open until you reset.",
  `With overload protection on, a line above ${OVERLOAD_TRIP_PCT}% for ${OVERLOAD_TRIP_S} s, or a transformer above ${TRANSFORMER_TRIP_PCT}%, trips. That is how cascades develop. The settings are Estimated, not TANESCO's.`,
  "Reset to normal restores the inputs from before the first lab event and clears the frequency transient.",
];

const JNHPP = "PP-PWA-JNHPP";

export const SCENARIOS: LabScenario[] = [
  {
    id: "jnhpp-trip",
    name: "JNHPP trips (whole plant)",
    category: "Generation",
    severity: "Severe",
    description: "All of Julius Nyerere Hydro Power Plant is lost at once, the largest single infeed on the grid.",
    watch: "Frequency nadir and load-shedding stages on the status bar and overview, flows reversing on the map, slack and gas plants picking up.",
    steps: [
      { atS: 0, action: { kind: "note", text: "Pre-event: normal operation" } },
      { atS: 3, action: { kind: "tripPlant", id: JNHPP } },
    ],
  },
  {
    id: "kinyerezi-trip",
    name: "Kinyerezi I gas plant trips",
    category: "Generation",
    severity: "Major",
    description: "The 335 MW Kinyerezi I plant in Dar es Salaam trips on a gas-supply fault.",
    watch: "A smaller frequency dip that governors arrest without shedding; heavier imports into Dar es Salaam from Chalinze.",
    steps: [{ atS: 2, action: { kind: "tripPlant", id: "PP-DSM-KINYEREZI-GAS-1" } }],
  },
  {
    id: "drought",
    name: "Drought: hydro output falls to 45%",
    category: "Generation",
    severity: "Major",
    description: "Low reservoir levels cut the available hydro capacity in three steps over about 15 seconds (compressed time).",
    watch: "Spinning reserve shrinking in the status bar, gas plants running near their limits, line flows shifting away from the hydro corridor.",
    steps: [
      { atS: 1, action: { kind: "derate", fuel: "Hydro", available: 0.75 } },
      { atS: 8, action: { kind: "derate", fuel: "Hydro", available: 0.6 } },
      { atS: 15, action: { kind: "derate", fuel: "Hydro", available: 0.45 } },
    ],
  },
  {
    id: "evening-peak",
    name: "Evening peak surge",
    category: "Demand",
    severity: "Major",
    description: "Demand climbs quickly from the normal peak to 95% of the summed substation peaks (compressed time).",
    watch: "Demand trend climbing, more lines going amber and red, low-voltage alarms at the ends of long lines.",
    steps: [
      { atS: 1, action: { kind: "demand", pct: 72 } },
      { atS: 6, action: { kind: "demand", pct: 80 } },
      { atS: 11, action: { kind: "demand", pct: 88 } },
      { atS: 16, action: { kind: "demand", pct: 95 } },
    ],
  },
  {
    id: "iringa-dodoma",
    name: "400 kV Iringa–Dodoma line trips",
    category: "Network",
    severity: "Major",
    description: "The 400 kV backbone between Iringa (Tagamenda) and Dodoma trips, with overload protection in service.",
    watch: "Power rerouting over the 220 kV Mtera path on the map, loading alarms, and possibly a cascade.",
    steps: [
      { atS: 0, action: { kind: "overloadProtection", on: true } },
      { atS: 2, action: { kind: "tripLine", id: "LN-400-TAGAMENDA-DODOMA-1" } },
    ],
  },
  {
    id: "chalinze-transformer",
    name: "Chalinze 400/220 kV transformer fails",
    category: "Network",
    severity: "Major",
    description: "One of the two Estimated 400/220 kV units at Chalinze trips on its differential protection.",
    watch: "The remaining unit overloading on the Chalinze single-line diagram, Dar es Salaam supply alarms.",
    steps: [
      { atS: 0, action: { kind: "overloadProtection", on: true } },
      { atS: 2, action: { kind: "tripTransformer", id: "TR-PWA-CHALINZE-400-400-220-1" } },
    ],
  },
  {
    id: "tagamenda-busfault",
    name: "Busbar fault at Tagamenda 220 kV",
    category: "Faults",
    severity: "Severe",
    description: "A three-phase fault on the Tagamenda (Iringa) 220 kV busbar, cleared by busbar differential protection.",
    watch: "Every 220 kV bay at Tagamenda opening on the single-line diagram, Kidatu and Kihansi power rerouting, the event log sequence.",
    steps: [{ atS: 2, action: { kind: "busFault", asset: "SS-IRI-TAGAMENDA", kv: 220, busbarProtection: true } }],
  },
  {
    id: "tagamenda-busfault-no87b",
    name: "Same bus fault, busbar protection out",
    category: "Faults",
    severity: "Severe",
    description: "The Tagamenda 220 kV fault again, with busbar protection out of service, so remote distance relays clear it.",
    watch: "A much longer clearing time in the event log, and more lines lost because remote ends trip.",
    steps: [{ atS: 2, action: { kind: "busFault", asset: "SS-IRI-TAGAMENDA", kv: 220, busbarProtection: false } }],
  },
  {
    id: "ubungo-linefault",
    name: "Line fault on Ubungo–Kinyerezi 220 kV",
    category: "Faults",
    severity: "Minor",
    description: "A fault 30% along the 220 kV line from Ubungo to Kinyerezi I, cleared by distance protection at both ends.",
    watch: "The line opening in Dar es Salaam, power rerouting via Luguruni.",
    steps: [{ atS: 2, action: { kind: "lineFault", line: "LN-220-UBUNGO-220-KINYEREZI-1-1", at: 0.3 } }],
  },
  {
    id: "kenya-import-loss",
    name: "Kenya import lost",
    category: "Interconnection",
    severity: "Major",
    description: "Tanzania imports 200 MW from Kenya over the 400 kV Isinya line, then the interconnector trips.",
    watch: "Net exchange in the status bar going from 200 MW in to 0, then a frequency dip as the import is lost.",
    steps: [
      { atS: 1, action: { kind: "exchange", point: "XN-KEN-ISINYA", mw: -200 } },
      { atS: 12, action: { kind: "interconnectorTrip", point: "XN-KEN-ISINYA", line: "LN-400-LEMUGUR-ISINYA-1" } },
    ],
  },
  {
    id: "cascade",
    name: "Cascading outage under stress",
    category: "Cascade",
    severity: "Severe",
    description: "High demand, then a 220 kV corridor line and a gas plant trip, with overload protection in service. Further trips follow if lines stay overloaded.",
    watch: "Lines tripping one after another on the map and in the event log, islands forming, unserved load and frequency excursions.",
    steps: [
      { atS: 0, action: { kind: "overloadProtection", on: true } },
      { atS: 1, action: { kind: "demand", pct: 70 } },
      { atS: 3, action: { kind: "demand", pct: 76 } },
      { atS: 5, action: { kind: "demand", pct: 82 } },
      { atS: 9, action: { kind: "tripLine", id: "LN-220-KIDATU-TAGAMENDA-1" } },
      { atS: 15, action: { kind: "tripPlant", id: "PP-DSM-KINYEREZI-GAS-1" } },
    ],
  },
];

export const ACTION_LABEL: Record<LabAction["kind"], string> = {
  tripLine: "Trip line",
  restoreLine: "Restore line",
  tripTransformer: "Trip transformer",
  tripPlant: "Trip generator",
  restorePlant: "Restore generator",
  busFault: "Busbar fault",
  lineFault: "Line fault",
  demand: "Set demand",
  derate: "Derate fuel",
  exchange: "Set exchange",
  interconnectorTrip: "Interconnector trips",
  overloadProtection: "Overload protection",
  note: "Note",
};
