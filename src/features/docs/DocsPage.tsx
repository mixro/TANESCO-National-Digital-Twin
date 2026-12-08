import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, BookOpen, Info, Lightbulb } from "lucide-react";
import { ConfidenceBadge, CONFIDENCE_HELP, CONFIDENCE_LEVELS } from "@/features/inspector/ConfidenceBadge";
import { Badge } from "@/components/ui/badge";
import { LiveBadge } from "@/components/scada/LiveBadge";
import { SCENARIOS } from "@/sim/lab";
import { cn } from "@/lib/utils";

// ------------------------------------------------------------------ building blocks

type Toc = { id: string; title: string; children?: { id: string; title: string }[] };

const TOC: Toc[] = [
  { id: "introduction", title: "Introduction" },
  { id: "quick-start", title: "Quick start" },
  { id: "layout", title: "Screen layout" },
  {
    id: "pages",
    title: "Pages and components",
    children: [
      { id: "page-overview", title: "System overview" },
      { id: "page-map", title: "National map" },
      { id: "page-sld", title: "Single-line diagrams" },
      { id: "page-interconnections", title: "Interconnections" },
      { id: "page-lab", title: "Simulation lab" },
      { id: "page-assets", title: "Asset tables" },
      { id: "page-loadflow", title: "Load flow" },
      { id: "page-n1", title: "N-1 contingency" },
      { id: "page-faults", title: "Faults and protection" },
      { id: "page-frequency", title: "Frequency response" },
      { id: "page-distribution", title: "Distribution" },
      { id: "page-inspector", title: "Inspector panel" },
    ],
  },
  {
    id: "walkthroughs",
    title: "Step-by-step guides",
    children: [
      { id: "how-explore", title: "Explore an asset" },
      { id: "how-switch", title: "Switch equipment out" },
      { id: "how-loadflow", title: "Run a load flow scenario" },
      { id: "how-n1", title: "Screen N-1 contingencies" },
      { id: "how-fault", title: "Simulate a fault" },
      { id: "how-trip", title: "Test a generator trip" },
      { id: "how-scenario", title: "Run a lab scenario" },
      { id: "how-inject", title: "Inject events, build a cascade" },
      { id: "how-exchange", title: "Simulate cross-border exchange" },
      { id: "how-alarms", title: "Handle alarms" },
      { id: "how-distribution", title: "Explore a region" },
    ],
  },
  { id: "data", title: "Data and confidence labels" },
  { id: "live", title: "Live readings and alarms" },
  { id: "limitations", title: "Limitations" },
  { id: "glossary", title: "Glossary" },
  { id: "faq", title: "Troubleshooting" },
];

function Section({ id, title, children, lead }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} data-doc-section className="scroll-mt-4 border-b border-slate-200 pb-10 pt-8 first:pt-0 last:border-b-0">
      <h2 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
      {lead && <p className="mt-1.5 max-w-3xl text-[15px] text-slate-600">{lead}</p>}
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

function Sub({ id, title, children, to, toLabel }: { id: string; title: string; children: ReactNode; to?: string; toLabel?: string }) {
  return (
    <div id={id} data-doc-section className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline gap-3">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        {to && (
          <Link to={to} className="text-xs font-medium text-sky-700 hover:underline">
            {toLabel ?? "Open"} →
          </Link>
        )}
      </div>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">{children}</div>
    </div>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="max-w-3xl text-sm leading-relaxed text-slate-700">{children}</p>;
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="max-w-3xl list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700 marker:text-slate-400">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

function Steps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="max-w-3xl space-y-2.5">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm leading-relaxed text-slate-700">
          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sky-600 text-[11px] font-semibold text-[#fff]">{i + 1}</span>
          <span className="min-w-0 pt-0.5">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Callout({ kind = "note", title, children }: { kind?: "note" | "tip" | "caution"; title?: string; children: ReactNode }) {
  const style = {
    note: { Icon: Info, cls: "border-sky-500/40 bg-sky-50", icon: "text-sky-700" },
    tip: { Icon: Lightbulb, cls: "border-emerald-500/40 bg-emerald-500/5", icon: "text-emerald-600" },
    caution: { Icon: AlertTriangle, cls: "border-amber-500/50 bg-amber-100", icon: "text-amber-700 dark:text-amber-400" },
  }[kind];
  return (
    <div className={cn("flex max-w-3xl gap-3 rounded-lg border p-3.5 text-sm leading-relaxed text-slate-700", style.cls)}>
      <style.Icon className={cn("mt-0.5 size-4 shrink-0", style.icon)} />
      <div>
        {title && <p className="mb-0.5 font-semibold text-slate-900">{title}</p>}
        {children}
      </div>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="max-w-4xl overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full border-collapse bg-white text-sm">
        <thead className="bg-slate-50">
          <tr>
            {head.map((h) => (
              <th key={h} className="border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0 align-top">
              {r.map((c, j) => (
                <td key={j} className={cn("px-3 py-2 text-slate-700", j === 0 && "font-medium text-slate-900")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const K = ({ children }: { children: ReactNode }) => <span className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[12px] font-medium text-slate-800">{children}</span>;
const Go = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="font-medium text-sky-700 hover:underline">
    {children}
  </Link>
);

// ------------------------------------------------------------------ page

export function DocsPage() {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState("introduction");

  // Highlight the section being read.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const onScroll = () => {
      const els = [...root.querySelectorAll<HTMLElement>("[data-doc-section]")];
      const top = root.getBoundingClientRect().top + 90;
      let cur = els[0]?.id ?? "introduction";
      for (const el of els) if (el.getBoundingClientRect().top <= top) cur = el.id;
      setActive(cur);
    };
    onScroll();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => root.removeEventListener("scroll", onScroll);
  }, []);

  const go = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex min-w-0 flex-1">
      <nav aria-label="Documentation contents" className="hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white px-3 py-5 lg:block dark:bg-(--surface-sidebar)">
        <p className="mb-2 flex items-center gap-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <BookOpen className="size-3.5" /> On this page
        </p>
        <ul className="space-y-0.5 text-[13px]">
          {TOC.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => go(t.id)}
                className={cn("w-full rounded px-2 py-1 text-left hover:bg-slate-100", active === t.id || t.children?.some((c) => c.id === active) ? "font-semibold text-sky-800" : "text-slate-700")}
              >
                {t.title}
              </button>
              {t.children && (
                <ul className="mb-1 ml-2 border-l border-slate-200">
                  {t.children.map((c) => (
                    <li key={c.id}>
                      <button
                        onClick={() => go(c.id)}
                        className={cn("-ml-px w-full border-l-2 py-0.5 pl-3 text-left text-[12px] hover:text-slate-900", active === c.id ? "border-sky-600 text-sky-800" : "border-transparent text-slate-500")}
                      >
                        {c.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </nav>

      <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
        <article className="mx-auto max-w-5xl px-8 py-8">
          <header className="mb-2 border-b border-slate-200 pb-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Documentation</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Tanzania Grid Twin user guide</h1>
            <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-slate-600">
              What the platform contains, what each page and component does, and step-by-step guides for exploring the network, running studies and
              testing disturbances in the simulation lab.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <ConfidenceBadge level="published" />
              <ConfidenceBadge level="estimated" />
              <ConfidenceBadge level="simulated" />
              <LiveBadge />
            </div>
          </header>

          <Section id="introduction" title="Introduction" lead="A research digital twin of Tanzania's national electricity grid, built from public data and run entirely in the browser.">
            <P>
              The twin brings together the grid substations, transmission lines and power plants that EWURA (the Energy and Water Utilities Regulatory
              Authority) publishes, places them on a map, and builds an electrical model from them. On top of that model it runs power-system studies (load
              flow, N-1 contingency, short circuit, protection and frequency response), generates synthetic distribution feeders, and shows the result as a
              control-room style display with simulated live readings, alarms and a simulation lab.
            </P>
            <Table
              head={["You can", "Where"]}
              rows={[
                ["See the whole grid at a glance: frequency, demand, generation, alarms and trends", <Go to="/overview">System overview</Go>],
                ["Find any substation, line or plant, and see its published data and simulated state", <Go to="/map">National map</Go>],
                ["Open the single-line diagram of any substation or plant and switch breakers", <Go to="/single-line">Single-line diagrams</Go>],
                ["Change demand and outages and see power flows, losses and voltages", <Go to="/load-flow">Load flow</Go>],
                ["Check which single outage would cause overloads or lost load", <Go to="/contingency">N-1 contingency</Go>],
                ["Compute fault levels and watch protection clear a fault", <Go to="/short-circuit">Faults and protection</Go>],
                ["See how far frequency falls when a generator trips", <Go to="/frequency">Frequency response</Go>],
                ["Run scenarios such as a JNHPP trip, a drought or a cascading outage", <Go to="/lab">Simulation lab</Go>],
              ]}
            />
            <Callout kind="caution" title="Not an official system">
              This is an independent research and simulation platform. It is not operated by, connected to, or endorsed by TANESCO or EWURA. It has no SCADA
              connection: every "live" value is simulated. Positions are approximate, line routes are schematic, and many electrical parameters are estimated.
              Do not use it for operational decisions.
            </Callout>
          </Section>

          <Section id="quick-start" title="Quick start" lead="Five minutes to a feel for the platform.">
            <Steps
              steps={[
                <>
                  Open <Go to="/overview">System overview</Go>. The tiles and trends update every second; the green <K>Simulated live</K> badge means the values
                  are simulated, not metered.
                </>,
                <>
                  Go to <Go to="/map">National map</Go>. Dots move along each line in the direction of power flow; line colour shows loading. Click any
                  substation to open the inspector on the right.
                </>,
                <>In the inspector, choose <K>Open single-line diagram</K> to see that substation's busbars, bays, transformers and breakers.</>,
                <>
                  Open the <Go to="/lab">Simulation lab</Go> and press <K>Run</K> on "JNHPP trips (whole plant)". Watch the frequency fall in the status bar,
                  alarms appear, and flows change on the map.
                </>,
                <>
                  Press <K>Reset to normal</K> in the violet lab banner to put everything back.
                </>,
              ]}
            />
          </Section>

          <Section id="layout" title="Screen layout" lead="Every page shares the same frame.">
            <Table
              head={["Area", "What it shows", "What you can do"]}
              rows={[
                [
                  "Status bar (top)",
                  "System frequency (green, amber or red by band), demand, generation, losses, net cross-border exchange, spinning reserve and the most loaded line, each with a short trend. Time in Tanzania (EAT).",
                  "Open the alarm list or event log; pause or resume the simulated readings.",
                ],
                ["Lab banner (violet)", "Appears only while the simulation lab has changed the system: scenario name, elapsed time, overload protection state.", "Open the lab, stop a scenario, reset to normal."],
                ["Sidebar (left)", "Pages grouped as Monitoring, Simulation, Network assets, Studies and Help. Badges show active alarms and lab state.", "Navigate; switch light, dark or system theme at the bottom."],
                ["Main area", "The page you are on.", ""],
                ["Inspector (right)", "Details of the selected asset: published data and sources, live readings with a 5-minute trend, study results, protection settings.", "Take equipment out of service, open its diagram, jump to studies."],
                ["Alarm panel", "Slides in from the right: active alarms or the event log.", "Acknowledge alarms; click one to show it on the map."],
                ["Footer", "Newest unacknowledged alarm (or last event) and the disclaimer.", "Click to open the alarm panel."],
              ]}
            />
          </Section>

          <Section id="pages" title="Pages and components" lead="What each page is for and what you can do on it.">
            <Sub id="page-overview" title="System overview" to="/overview">
              <P>The start page and the best single view of the grid's state.</P>
              <Bullets
                items={[
                  "KPI tiles: frequency, demand, generation, losses, net exchange and spinning reserve, with the change over the last minute and a 2-minute trend.",
                  "Demand and generation chart and a frequency chart for the last few minutes, with the 49.8–50.2 Hz normal band shaded.",
                  "Generation by fuel and the ten largest plants with their output against capacity.",
                  "The ten most loaded lines, active alarms, and a voltage board for every 400 kV and 220 kV busbar (green normal, amber warning, red alarm).",
                  "Click any plant, line, alarm or busbar to show it on the map.",
                ]}
              />
            </Sub>
            <Sub id="page-map" title="National map" to="/map">
              <Bullets
                items={[
                  "Substations coloured by their highest voltage (400, 220, 132, 66 kV), plants sized by capacity and coloured by fuel, lines drawn as straight schematic links.",
                  "With load-flow colouring on, line colour shows loading (green to red, grey when out of service); arrows and moving dots show the direction of power, and dots move faster on heavily loaded lines. Substations with an active alarm pulse red or amber.",
                  "Layer panel (top right): voltage levels, plants, regions, labels, synthetic distribution feeders (from zoom 8) and N-1 colouring.",
                  "Search box (top left): find any substation, line or plant by name or ID; the map flies to it.",
                  "Zoom in past level 8 to see synthetic 33 kV and 11 kV feeders, and past 10 to see distribution transformer clusters.",
                ]}
              />
            </Sub>
            <Sub id="page-sld" title="Single-line diagrams" to="/single-line">
              <Bullets
                items={[
                  "Generated for any substation, line end or plant: one busbar per voltage level, one bay per line, estimated transformers, reactors and capacitors, the plant and the load.",
                  "Breakers are drawn closed (filled red) or open (hollow green). Click a breaker to switch that element; the whole twin reruns.",
                  "Each bay shows live MW (▲ out of the bus, ▼ into it) and loading; moving dashes show the direction of flow. Overloads and out-of-limit voltages blink.",
                  "Violet tags show the estimated protection on each bay: 21 distance, 51 overcurrent, 87T transformer differential, 87B busbar differential, 81 frequency.",
                ]}
              />
              <Callout kind="note">TANESCO does not publish busbar arrangements, so every diagram is an Estimated typical layout.</Callout>
            </Sub>
            <Sub id="page-interconnections" title="International interconnections" to="/interconnections">
              <P>
                Every cross-border link (Kenya, Zambia via TAZA, Rwanda and Burundi via Rusumo, Uganda, Malawi, Mozambique) with its status — Operational,
                Under construction, Planned, Proposed or Not yet verified — dated sources, and a slider to simulate imports or exports of up to 500 MW where
                the twin has a connection point.
              </P>
            </Sub>
            <Sub id="page-lab" title="Simulation lab" to="/lab">
              <P>
                A place to disturb the system on purpose. Run one of {SCENARIOS.length} predefined scenarios or inject your own events: trips, faults,
                demand changes, fuel derating, exchange schedules and interconnector trips. Events act on the shared twin, so the map, overview, diagrams,
                tables and alarms all respond. A live response panel shows frequency, demand, unserved load, overloads and islands, and the sequence of events
                is logged with timestamps.
              </P>
              <Table
                head={["Scenario", "Severity", "What happens"]}
                rows={SCENARIOS.map((s) => [s.name, s.severity, s.description])}
              />
            </Sub>
            <Sub id="page-assets" title="Asset tables: substations, transmission lines, power plants" to="/substations" toLabel="Substations">
              <P>
                Sortable, filterable tables of every asset imported from EWURA's December 2025 report, with published values (installed MVA, peak load,
                length, capacity, outage statistics) and live columns marked with a green dot (voltage and load per substation, flow and loading per line,
                output per plant). Click a row to select the asset; the map flies to it when you switch back.
              </P>
            </Sub>
            <Sub id="page-loadflow" title="Load flow" to="/load-flow">
              <Bullets
                items={[
                  "Choose a demand scenario (system peak, daytime, night minimum, stress) or set demand, power factor and generator voltage directly.",
                  "AC (full Newton–Raphson, voltages and reactive power) or DC (fast, active power only). Automatic tap changers and capacitor switching can be on or off.",
                  "Results: load, generation, losses, highest loading, overloaded lines, voltage range and unserved load, plus tables of every line, transformer and shunt with in-service switches.",
                  "Everything else in the twin (map colours, diagrams, overview, alarms) is driven by this result.",
                ]}
              />
            </Sub>
            <Sub id="page-n1" title="N-1 contingency" to="/contingency">
              <P>
                Takes out every line and every plant one at a time, reruns the load flow, and ranks the outages by what they cause: new overloads, voltage
                violations, islands or lost load. Click a row to see all new violations. On the map, turn on "Colour lines by outage impact" to see the
                result geographically.
              </P>
            </Sub>
            <Sub id="page-faults" title="Faults and protection" to="/short-circuit">
              <Bullets
                items={[
                  "Fault levels (S″k in MVA and I″k in kA per voltage level) at every substation, IEC 60909-style, validated against pandapower.",
                  "Pick a substation to see the voltage dip across the grid during a fault, the lines carrying the most fault current and each plant's contribution.",
                  "Fault-clearing sequence: place the fault on a busbar or along a line, choose whether busbar protection and teleprotection are in service, and see which relays pick up, operate or reset and which breakers open, in time order. Apply the resulting trips to the load flow with one click.",
                ]}
              />
            </Sub>
            <Sub id="page-frequency" title="Frequency response" to="/frequency">
              <P>
                Pick a plant and trip one unit or the whole plant. The aggregate swing model with governors and under-frequency load shedding shows the rate of
                change of frequency, the nadir (lowest point), load shed and where frequency settles, with charts of frequency and governor response. A table
                ranks every single-plant trip worst first.
              </P>
            </Sub>
            <Sub id="page-distribution" title="Distribution (region explorer)" to="/distribution">
              <P>
                For each of the 31 regions: published statistics (customers, consumption), the grid substations that supply it, and a synthetic 33 kV and
                11 kV feeder network generated from them, with feeder loading, voltage, faults and outages. Reliability indices (SAIFI, SAIDI) are
                placeholders calibrated to the national figures. Zanzibar (ZECO) is shown separately.
              </P>
            </Sub>
            <Sub id="page-inspector" title="Inspector panel">
              <P>Opens on the right whenever an asset is selected, on the map, single-line, tables and region pages.</P>
              <Bullets
                items={[
                  "Identity and location, with a badge for how precise the location is.",
                  "Every published value with its confidence label and the source it came from.",
                  "Live readings with a 5-minute trend, and a button to take the element out of service (or back in).",
                  "Study results: N-1 outcome, fault level, and links to simulate a fault there.",
                  "Protection: the estimated relays and their settings (expand a relay to see zones, pickup and time settings).",
                ]}
              />
            </Sub>
          </Section>

          <Section id="walkthroughs" title="Step-by-step guides" lead="Common tasks, in order. Each one can be undone with Reset to normal (in the lab) or by restoring the element.">
            <Sub id="how-explore" title="Explore an asset">
              <Steps
                steps={[
                  <>Open the <Go to="/map">National map</Go> and type a name in the search box, for example "Tagamenda".</>,
                  "Pick the result: the map flies there and the inspector opens.",
                  "Read the published values and their sources; check the location badge to see how precise the position is.",
                  "Look at Live readings for voltage and load, and the 5-minute trend.",
                  <>Press <K>Open single-line diagram</K> to see the substation's internal layout.</>,
                ]}
              />
            </Sub>
            <Sub id="how-switch" title="Switch equipment out (and back in)">
              <Steps
                steps={[
                  <>Open a <Go to="/single-line">single-line diagram</Go>, for example Tagamenda (400/220 kV).</>,
                  "Click the breaker of a line bay. It turns hollow green (open), the bay goes grey and dashed, and the load flow reruns.",
                  "Watch the other bays: their MW and loading change as power reroutes. Check the map and the overview to see the effect across the grid.",
                  "The event log records \"Breaker opened\" with the time.",
                  <>Click the breaker again to close it, or use <K>restore all</K> in the Outages box to bring everything back.</>,
                ]}
              />
              <Callout kind="tip">You can also switch lines, transformers and plants from the inspector or from the tables on the Load flow page.</Callout>
            </Sub>
            <Sub id="how-loadflow" title="Run a load flow scenario">
              <Steps
                steps={[
                  <>Open <Go to="/load-flow">Load flow</Go>.</>,
                  "Choose a scenario button (for example Night minimum) or drag the demand slider.",
                  "Keep AC selected for voltages and reactive power; switch to DC for a quick active-power estimate.",
                  "Read the summary: losses, highest loading, overloaded lines, voltage range and unserved load.",
                  "Scroll to the tables to see every line and transformer; untick a row to take it out of service.",
                  "Switch to the map to see the same result coloured geographically.",
                ]}
              />
            </Sub>
            <Sub id="how-n1" title="Screen N-1 contingencies">
              <Steps
                steps={[
                  <>Open <Go to="/contingency">N-1 contingency</Go>. Screening of every line and plant outage starts automatically and takes about half a second.</>,
                  "Read the counts by outcome, then the ranked table: the worst outages are at the top.",
                  "Click a row to see every new overload or voltage violation that outage would cause.",
                  "On the map, tick \"Colour lines by outage impact\" in the layer panel to see which lines are critical.",
                  "Change the load flow (for example to Stress) and the screening reruns for the new case.",
                ]}
              />
            </Sub>
            <Sub id="how-fault" title="Simulate a fault and watch protection clear it">
              <Steps
                steps={[
                  <>Open <Go to="/short-circuit">Faults and protection</Go> and choose a substation (or use "Simulate a fault here" in the inspector).</>,
                  "Read the fault level and the voltage-dip chart: how deep the voltage falls at other substations.",
                  "In Fault-clearing sequence, choose the busbar or a line and, for a line, the fault position along it.",
                  "Leave busbar protection and teleprotection on and read the clearing time and the breakers opened. Then turn busbar protection off and compare: remote relays now clear the fault, more slowly and with more lines lost.",
                  <>Press <K>Apply these trips to the load flow</K> to keep the result, and see it on the map and diagrams.</>,
                ]}
              />
            </Sub>
            <Sub id="how-trip" title="Test a generator trip">
              <Steps
                steps={[
                  <>Open <Go to="/frequency">Frequency response</Go>.</>,
                  "Choose a plant, then One unit or Whole plant. Leave load shedding on.",
                  "Read the rate of change of frequency, the nadir, the load shed and where frequency settles.",
                  "Check the ranking table to compare every single-plant trip.",
                  <>To see the same event affect the whole twin live, trip the plant from its diagram, the inspector or the <Go to="/lab">lab</Go>: the status bar frequency follows the same curve.</>,
                ]}
              />
            </Sub>
            <Sub id="how-scenario" title="Run a predefined scenario in the simulation lab">
              <Steps
                steps={[
                  <>Open the <Go to="/lab">Simulation lab</Go>. Use the category filters (Generation, Demand, Network, Faults, Interconnection, Cascade) to narrow the list.</>,
                  <>Press <K>Run</K> on a scenario. Its card shows a timeline; each dot fills as the event happens, and "Watch" tells you what to look for.</>,
                  "Follow the Live system response panel: frequency, demand, unserved load, overloads, islands and alarms, with a frequency chart.",
                  "Open the map, overview or a single-line diagram while it runs; the violet banner stays on top so you can always get back.",
                  "Read Sequence of events: lab actions (in violet), breaker operations, frequency nadir, load-shedding stages and alarms, in time order.",
                  <>Press <K>Stop</K> to cancel any remaining scripted events, or <K>Reset to normal</K> to restore the system as it was before.</>,
                ]}
              />
              <Callout kind="note">Scenario time is compressed: a drought or an evening ramp plays out in seconds, not hours.</Callout>
            </Sub>
            <Sub id="how-inject" title="Inject your own events and build a cascade">
              <Steps
                steps={[
                  <>In the lab's <K>Inject an event</K> panel, choose an event: trip or restore a line, transformer or generator; a busbar or line fault; set demand; derate a fuel; set an exchange; trip an interconnector; or switch overload protection.</>,
                  "Pick the target and any setting (fault position, demand %, availability %, MW).",
                  <>Press <K>Inject now</K>. It applies at once and is logged.</>,
                  "To build a cascade: turn Overload protection on, raise demand to about 80%, then trip a heavily loaded line. Any line that stays above 115% for 6 seconds trips, which can overload the next one.",
                  "If frequency falls far enough, load shedding takes demand off the load flow; a collapse trips every generator (a simulated blackout).",
                  <><K>Reset to normal</K> restores everything.</>,
                ]}
              />
            </Sub>
            <Sub id="how-exchange" title="Simulate cross-border exchange">
              <Steps
                steps={[
                  <>Open <Go to="/interconnections">Interconnections</Go>.</>,
                  "On a link with a connection point (for example Kenya 400 kV), drag the slider left to import or right to export.",
                  "The load flow reruns; the card shows the interconnector line's flow and loading, and the status bar shows net exchange.",
                  <>In the lab, the "Kenya import lost" scenario then trips the line to show the frequency effect of losing an import.</>,
                ]}
              />
            </Sub>
            <Sub id="how-alarms" title="Handle alarms and read the event log">
              <Steps
                steps={[
                  "Watch the alarm counters in the status bar: red is alarms, amber is warnings; a blinking bell means some are not acknowledged.",
                  "Click the counters to open Active alarms. New alarms blink until acknowledged.",
                  <>Press <K>Ack</K> on one alarm or <K>Acknowledge all</K>. Acknowledged alarms stay listed while the condition lasts.</>,
                  "Click an alarm's text to show that element on the map.",
                  "Switch to Event log for the time-stamped history: alarms raised and returned to normal, breaker operations, trips, frequency events and lab actions.",
                ]}
              />
            </Sub>
            <Sub id="how-distribution" title="Explore a region's distribution network">
              <Steps
                steps={[
                  <>Open <Go to="/distribution">Distribution</Go> and choose a region.</>,
                  "Read the published statistics and the grid substations that supply the region.",
                  "Browse the synthetic feeders: loading, lowest voltage and customers. Select one to see it in the inspector.",
                  "Simulate a feeder fault or outage from the inspector, and see the customers affected.",
                  "On the map, zoom in past level 8 near a substation to see the feeders drawn.",
                ]}
              />
              <Callout kind="caution">Feeder routes and parameters are generated, not real.</Callout>
            </Sub>
          </Section>

          <Section id="data" title="Data and confidence labels" lead="Every value says where it came from.">
            <Table head={["Label", "Meaning"]} rows={CONFIDENCE_LEVELS.map((l) => [<ConfidenceBadge level={l} />, CONFIDENCE_HELP[l]])} />
            <Table
              head={["Other labels", "Meaning"]}
              rows={[
                [<Badge variant="approximate">Approximate location</Badge>, "Placed at the named town or site, not the exact substation fence."],
                [<Badge variant="approximate">Schematic</Badge>, "Lines are drawn as straight links between endpoints, not real routes."],
                [<LiveBadge />, "Refreshed every second from the load flow plus simulated fluctuations; not metered."],
                [<Badge variant="synthetic">Synthetic</Badge>, "Generated distribution network (feeders, transformers)."],
              ]}
            />
            <P>
              The main source is EWURA's Electricity Sub-sector Regulatory Performance Report (December 2025): Annex 20 (plants), Annex 21 (lines) and Annex 22
              (substations). Region boundaries come from geoBoundaries. Asset IDs follow a fixed pattern, for example <K>SS-IRI-TAGAMENDA</K> (substation),{" "}
              <K>LN-400-TAGAMENDA-DODOMA-1</K> (line: kV, ends, circuit) and <K>PP-PWA-JNHPP</K> (plant). The full source list is on{" "}
              <Go to="/about">About and data sources</Go>.
            </P>
          </Section>

          <Section id="live" title="Live readings and alarms" lead="How the control-room view behaves.">
            <P>
              Live readings start from the latest load flow and add small, slowly varying fluctuations: system demand wanders about ±1.2%, each line, load and
              plant about ±0.8%, busbar voltages about ±0.0025 pu, and frequency about ±0.02 Hz around 50 Hz. Five minutes of history are kept for the trends.
              The pause button in the status bar freezes the readings.
            </P>
            <Table
              head={["Quantity", "Warning", "Alarm"]}
              rows={[
                ["Line and transformer loading", "above 90%", "above 100%"],
                ["Busbar voltage", "outside 0.95–1.05 pu", "outside 0.90–1.10 pu"],
                ["System frequency", "outside 49.8–50.2 Hz", "outside 49.5–50.5 Hz"],
                ["Substation de-energised, load not supplied", "", "always"],
              ]}
            />
            <Callout kind="note">These limits are typical values chosen for the twin, not the Tanzania Grid Code's. An alarm clears only once the value is back inside the limit by a small margin, so values sitting at a limit do not flicker.</Callout>
          </Section>

          <Section id="limitations" title="Limitations" lead="What the twin does not do, so its results are read correctly.">
            <Bullets
              items={[
                "No real-time data: there is no SCADA, EMS or metering connection. Live values and alarms are simulated.",
                "Electrical parameters are estimated where not published: line impedances by voltage class, transformer count and ratings, busbar layouts, reactive compensation, generator data and relay settings.",
                "Positions are town-level and line routes are straight schematic links. Some substations (for example Kasiga, Makuyuni and SGR traction substations) are not placed because their location is not known.",
                "The load model places each substation's published peak on its lowest voltage busbar and scales them together; real demand differs by place and hour.",
                "Frequency response uses one aggregate swing equation: no inter-area oscillations, voltage stability or transient stability.",
                "Short circuit covers three-phase faults only; single-phase and earth faults are not yet modelled.",
                "Distribution feeders are synthetic, and regional reliability indices are placeholders.",
                "Lab scenarios compress time and use estimated protection settings.",
              ]}
            />
          </Section>

          <Section id="glossary" title="Glossary">
            <Table
              head={["Term", "Meaning"]}
              rows={[
                ["Load flow", "Calculation of power flows, voltages and losses for a given demand, generation and network state."],
                ["AC / DC load flow", "AC solves voltage magnitudes and reactive power (Newton–Raphson); DC is a fast linear estimate of active power only."],
                ["pu (per unit)", "A value relative to its nominal: 1.00 pu on a 220 kV bus is 220 kV."],
                ["Slack plant", "The plant that balances losses and any mismatch in an island."],
                ["Island", "Part of the network electrically separated from the rest after outages."],
                ["N-1", "The system should withstand the loss of any single element without overloads or lost load."],
                ["S″k, I″k", "Initial symmetrical short-circuit power (MVA) and current (kA): the fault level."],
                ["21, 51, 87T, 87B, 81", "Protection functions: distance, overcurrent, transformer differential, busbar differential, frequency."],
                ["Teleprotection", "A signalling link between line ends so both trip fast for a fault anywhere on the line."],
                ["RoCoF", "Rate of change of frequency just after a disturbance, in Hz/s."],
                ["Nadir", "The lowest frequency reached after a generation loss."],
                ["UFLS", "Under-frequency load shedding: automatic disconnection of load in stages when frequency falls."],
                ["AGC", "Automatic generation control: slow control that returns frequency to 50 Hz."],
                ["Spinning reserve", "Capacity of plants in service that is not yet used."],
                ["SCADA", "Supervisory control and data acquisition: the real-time monitoring system of a utility."],
                ["SAIFI / SAIDI", "Average number / duration of interruptions per customer per year."],
              ]}
            />
          </Section>

          <Section id="faq" title="Troubleshooting">
            <Table
              head={["Problem", "What to do"]}
              rows={[
                ["The map shows the grid on a plain background", "The basemap tiles (OpenFreeMap) could not be reached. The grid still works; place labels and line MW labels need the basemap."],
                ["Everything looks disturbed or out of service", "Check for the violet lab banner and press Reset to normal, or use restore all on a single-line diagram."],
                ["Readings are not moving", "Telemetry may be paused: press the play button next to Simulated live in the status bar."],
                ["Nothing is animated", "Your system asks for reduced motion; animations are turned off on purpose."],
                ["The load flow says it did not converge", "Severe outages can make the AC solution fail; the twin falls back to DC. Restore elements or lower demand."],
                ["I want the original state back", "Reload the page: the twin always starts from the default system-peak case."],
              ]}
            />
          </Section>
        </article>
      </div>
    </div>
  );
}
