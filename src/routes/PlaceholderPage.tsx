import { Badge } from "@/components/ui/badge";

export type Placeholder = { title: string; phase: string; summary: string; needs: string[]; produces: string[] };

export const PLACEHOLDERS: Record<string, Placeholder> = {
  distribution: {
    title: "Distribution networks",
    phase: "Later phase",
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
