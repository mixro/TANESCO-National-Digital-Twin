import { Badge } from "@/components/ui/badge";

export type Placeholder = { title: string; phase: string; summary: string; needs: string[]; produces: string[] };

export const PLACEHOLDERS: Record<string, Placeholder> = {
  "load-flow": {
    title: "Load flow",
    phase: "Phase 2",
    summary:
      "A DC then AC power flow solved in the browser (TypeScript, Web Worker). Pick a demand scenario, colour lines by loading, and switch a line out to see flows redistribute.",
    needs: [
      "Line impedances: today these are typical per-km values marked Estimated",
      "Transformer ratings and impedances per substation",
      "Generator dispatch per plant and demand allocation per substation",
      "pandapower cross-check fixtures so the solver can be tested",
    ],
    produces: ["Bus voltages and angles", "Line flows and loading %", "Losses", "Every result tagged Simulated"],
  },
  "single-line": {
    title: "Substation single-line diagrams",
    phase: "Phase 3",
    summary: "SVG single-line diagrams per substation built from a small symbol library: busbars, bays, breakers, isolators and transformers.",
    needs: ["Busbar arrangement and bay list per substation", "Transformer count and ratings"],
    produces: ["One diagram per grid substation, linked from the inspector"],
  },
  contingency: {
    title: "N-1 contingency",
    phase: "Phase 4",
    summary: "Take each line and transformer out in turn, rerun the load flow and list overloads, voltage violations and islanded load.",
    needs: ["A working load flow (Phase 2)", "Thermal limits per branch"],
    produces: ["Ranked contingency list", "Comparison with the N-1 flags EWURA publishes"],
  },
  "short-circuit": {
    title: "Short-circuit studies",
    phase: "Phase 5",
    summary: "IEC 60909-style fault levels at each substation.",
    needs: ["Generator and transformer sequence impedances", "Earthing arrangements"],
    produces: ["Three-phase and single-phase fault levels per bus"],
  },
  distribution: {
    title: "Distribution networks",
    phase: "Phase 6",
    summary: "33 kV and 11 kV feeders by region, starting with one pilot region.",
    needs: ["Feeder routes and ratings from a regional partner", "Vector tiles for larger datasets"],
    produces: ["Feeder maps per region", "Feeder loading"],
  },
};

export function PlaceholderPage({ p }: { p: Placeholder }) {
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl">
        <Badge variant="outline">{p.phase} · not built yet</Badge>
        <h1 className="mt-2 text-xl font-semibold">{p.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{p.summary}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">Data it needs</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              {p.needs.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">What it will show</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              {p.produces.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
