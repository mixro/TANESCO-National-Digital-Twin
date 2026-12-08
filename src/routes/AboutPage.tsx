import { ExternalLink } from "lucide-react";
import { useSources } from "@/data/api";
import { CONFIDENCE_HELP, CONFIDENCE_LEVELS, ConfidenceBadge, LocationBadge } from "@/features/inspector/ConfidenceBadge";

export function AboutPage() {
  const { data: sources } = useSources();
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl space-y-8 text-sm text-slate-700">
        <section>
          <h1 className="text-xl font-semibold text-slate-900">About this twin</h1>
          <p className="mt-2">
            An independent research and simulation model of Tanzania&apos;s transmission grid, built from public regulatory reports. It is{" "}
            <strong>not an official TANESCO or EWURA system</strong>, is not endorsed by either, and must not be used for operational decisions.
          </p>
          <p className="mt-2">
            Version 1 covers the 400, 220 and 132 kV transmission system (plus the 66 kV lines EWURA lists) as published in the December 2025
            Electricity Sub-Sector Regulatory Performance Updates.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-slate-900">How to read the badges</h2>
          <ul className="mt-2 space-y-1.5">
            {CONFIDENCE_LEVELS.map((c) => (
              <li key={c} className="flex items-center gap-3">
                <span className="w-24">
                  <ConfidenceBadge level={c} />
                </span>
                {CONFIDENCE_HELP[c]}
              </li>
            ))}
            <li className="flex items-center gap-3">
              <span className="w-24">
                <LocationBadge precision="locality" />
              </span>
              <span className="pl-8">Marker placed at the named town or site; it can be several km off.</span>
            </li>
          </ul>
          <p className="mt-3">
            Lines are drawn as straight dashed links between their two endpoint markers. They show which substations are connected, not where the
            conductors run.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-slate-900">Asset IDs</h2>
          <p className="mt-2">Every asset has one stable ID used across the map, tables, URLs and any future backend.</p>
          <table className="mt-2 w-full text-left">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1">Asset</th>
                <th>Pattern</th>
                <th>Example</th>
              </tr>
            </thead>
            <tbody className="font-mono text-xs">
              <tr>
                <td className="py-1 font-sans">Substation</td>
                <td>SS-&lt;region&gt;-&lt;name&gt;</td>
                <td>SS-DSM-UBUNGO-220</td>
              </tr>
              <tr>
                <td className="py-1 font-sans">Power plant</td>
                <td>PP-&lt;region&gt;-&lt;name&gt;</td>
                <td>PP-PWA-JNHPP</td>
              </tr>
              <tr>
                <td className="py-1 font-sans">Line</td>
                <td>LN-&lt;kV&gt;-&lt;from&gt;-&lt;to&gt;-&lt;circuit&gt;</td>
                <td>LN-220-MSAMVU-KIDATU-2</td>
              </tr>
              <tr>
                <td className="py-1 font-sans">Other line endpoint</td>
                <td>XN-&lt;region&gt;-&lt;name&gt;</td>
                <td>XN-ZNZ-ZANZIBAR</td>
              </tr>
              <tr>
                <td className="py-1 font-sans">Region</td>
                <td>RG-&lt;ISO 3166-2&gt;</td>
                <td>RG-TZ-02</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2">
            Full rules are in <code>docs/ID_SCHEME.md</code> in the repository.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-slate-900">Sources</h2>
          <ul className="mt-2 space-y-2">
            {sources?.map((s) => (
              <li key={s.id} className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="font-medium text-slate-900">{s.title}</p>
                <p className="text-xs text-slate-500">
                  {s.publisher} · {s.published} · retrieved {s.retrieved} · {s.licence}
                </p>
                {s.notes && <p className="mt-1 text-xs">{s.notes}</p>}
                <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-sky-700 hover:underline">
                  {s.url.length > 80 ? `${s.url.slice(0, 80)}…` : s.url} <ExternalLink className="size-3" />
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            Basemap © OpenMapTiles, data © OpenStreetMap contributors, served by OpenFreeMap.
          </p>
        </section>
      </div>
    </div>
  );
}
