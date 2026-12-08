import { Fragment, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useNameOf } from "@/data";
import { Inspector } from "@/features/inspector/Inspector";
import { ConfidenceBadge } from "@/features/inspector/ConfidenceBadge";
import { Seg, Stat } from "@/features/simulation/LoadFlowPage";
import { N1_LIMITS, type ContingencyCase, type Outcome, type Violation } from "@/sim/contingency";
import { useSim } from "@/state/sim";
import { useStudies } from "@/state/studies";
import { useUi } from "@/state/ui";
import { cn, fmt } from "@/lib/utils";
import { OUTCOMES, OUTCOME_COLOR, OUTCOME_LABEL, OUTCOME_SHORT } from "./outcomes";

function OutcomeChip({ o }: { o: Outcome }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium">
      <span className="inline-block size-2.5 rounded-full" style={{ background: OUTCOME_COLOR[o] }} />
      {OUTCOME_SHORT[o]}
    </span>
  );
}

function ViolationText({ v, nameOf }: { v: Violation; nameOf: (id: string) => string }) {
  const name = `${nameOf(v.id)}${v.kv && v.kind !== "overload" ? ` ${v.kv} kV` : ""}`;
  if (v.kind === "overload")
    return (
      <>
        {name} <span className="font-mono text-red-600">{fmt(v.value)}%</span>
        {v.base !== null && <span className="font-mono text-slate-400"> (was {fmt(v.base)}%)</span>}
      </>
    );
  return (
    <>
      {name} <span className="font-mono text-amber-600">{fmt(v.value, 3)} pu</span>
      {v.base !== null && <span className="font-mono text-slate-400"> (was {fmt(v.base, 3)})</span>}
    </>
  );
}

export function ContingencyPage() {
  const { n1, n1Status, error } = useStudies();
  const { inputs, toggleOutage, togglePlant } = useSim();
  const transformers = useSim((s) => s.result?.transformers);
  const select = useUi((s) => s.select);
  const selectedId = useUi((s) => s.selectedId);
  const nameOf = useNameOf();
  const [kind, setKind] = useState<"all" | "line" | "transformer" | "plant">("all");
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const cases = useMemo(
    () => (n1?.cases ?? []).filter((c) => (kind === "all" || c.kind === kind) && (!outcome || c.outcome === outcome)),
    [n1, kind, outcome],
  );
  const apply = (c: ContingencyCase) => (c.kind === "plant" ? togglePlant(c.id) : toggleOutage(c.id));
  const outCount = inputs.outages.length + inputs.plantOutages.length;

  return (
    <div className="flex min-w-0 flex-1">
      <div className="min-w-0 flex-1 space-y-5 overflow-y-auto p-6">
        <header>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold">N-1 contingency</h1>
            <ConfidenceBadge level="simulated" />
            {n1Status === "running" && <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Running" />}
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Every energised line, every transformer unit and every running plant is taken out in turn and the full load flow is rerun. Each case is compared with the
            current operating state: {inputs.method.toUpperCase()}, {inputs.demandPct}% demand
            {outCount > 0 ? `, with ${outCount} element${outCount === 1 ? "" : "s"} already out` : ", all elements in service"}. Change it on the{" "}
            <Link to="/load-flow" className="text-sky-700 hover:underline">
              load flow page
            </Link>{" "}
            and the screening reruns by itself.
          </p>
        </header>

        {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">Screening error: {error}</p>}

        {n1 && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="Cases run" value={n1.cases.length} sub={`${fmt(n1.ms, 0)} ms in the browser`} />
              {OUTCOMES.map((o) => (
                <Stat
                  key={o}
                  label={OUTCOME_LABEL[o]}
                  value={n1.counts[o]}
                  tone={o === "secure" ? "good" : n1.counts[o] ? (o === "violations" ? "warn" : "bad") : "good"}
                />
              ))}
            </section>

            {n1.baseViolations.length > 0 && (
              <details className="rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm text-amber-950">
                <summary className="cursor-pointer font-medium">
                  {n1.baseViolations.length} limit{n1.baseViolations.length === 1 ? " is" : "s are"} already exceeded before any outage. These are
                  not counted again unless an outage makes them worse.
                </summary>
                <ul className="mt-2 space-y-0.5 pl-5 text-xs">
                  {n1.baseViolations.map((v) => (
                    <li key={v.kind + v.id} className="list-disc">
                      <ViolationText v={{ ...v, base: null }} nameOf={nameOf} />
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <section>
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <Seg
                  value={kind}
                  options={[
                    { v: "all", label: "All" },
                    { v: "line", label: "Line outages" },
                    { v: "transformer", label: "Transformer outages" },
                    { v: "plant", label: "Plant outages" },
                  ]}
                  onChange={setKind}
                />
                <select
                  aria-label="Outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as Outcome | "")}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
                >
                  <option value="">Every outcome</option>
                  {OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {OUTCOME_LABEL[o]}
                    </option>
                  ))}
                </select>
                <span className="ml-auto text-xs text-slate-500">Ranked worst first. Click a row for the full list of violations.</span>
              </div>
              <div className="overflow-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-right">#</th>
                      <th className="px-3 py-2">Outage of</th>
                      <th className="px-3 py-2">Outcome</th>
                      <th className="px-3 py-2 text-right">Load lost MW</th>
                      <th className="px-3 py-2">Worst new problem</th>
                      <th className="px-3 py-2 text-right">New violations</th>
                      <th className="px-3 py-2 text-right">Severity</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {cases.map((c) => {
                      const rank = n1.cases.indexOf(c) + 1;
                      const open = expanded === c.id;
                      const applied = c.kind === "plant" ? inputs.plantOutages.includes(c.id) : inputs.outages.includes(c.id);
                      return (
                        <Fragment key={c.id}>
                          <tr
                            onClick={() => {
                              setExpanded(open ? null : c.id);
                              // transformers are shown through their substation
                              select(transformers?.[c.id]?.sub ?? c.id);
                            }}
                            className={cn("cursor-pointer border-t border-slate-100 hover:bg-sky-50/60", selectedId === c.id && "bg-sky-50")}
                          >
                            <td className="px-3 py-1.5 text-right font-mono text-xs text-slate-500">{rank}</td>
                            <td className="px-3 py-1.5">
                              {nameOf(c.id)}{" "}
                              <Badge variant="outline" className="ml-1">
                                {c.kind}
                              </Badge>
                            </td>
                            <td className="px-3 py-1.5">
                              <OutcomeChip o={c.outcome} />
                            </td>
                            <td className={cn("px-3 py-1.5 text-right font-mono", c.lostLoadMw > N1_LIMITS.unservedMw && "font-semibold text-red-600")}>
                              {c.lostLoadMw > 0.05 ? fmt(c.lostLoadMw, 1) : "—"}
                            </td>
                            <td className="max-w-80 truncate px-3 py-1.5 text-xs">
                              {c.violations[0] ? <ViolationText v={c.violations[0]} nameOf={nameOf} /> : c.converged ? "—" : "AC load flow does not converge"}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono">{c.violations.length || "—"}</td>
                            <td className="px-3 py-1.5 text-right font-mono text-xs">{fmt(c.severity, 0)}</td>
                            <td className="px-3 py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <Button variant="ghost" className="px-1.5 py-0.5 text-xs" onClick={() => apply(c)} title="Switch this element out in the load flow">
                                {applied ? "Restore" : "Apply"}
                              </Button>
                            </td>
                          </tr>
                          {open && (
                            <tr className="bg-slate-50">
                              <td />
                              <td colSpan={7} className="px-3 py-2 text-xs text-slate-600">
                                {c.violations.length === 0 ? (
                                  <p>No new overloads or voltage violations.</p>
                                ) : (
                                  <ul className="grid gap-x-6 gap-y-0.5 md:grid-cols-2">
                                    {c.violations.map((v) => (
                                      <li key={v.kind + v.id}>
                                        <span className="text-slate-400">{v.kind === "overload" ? "Overload: " : v.kind === "low-voltage" ? "Low voltage: " : "High voltage: "}</span>
                                        <ViolationText v={v} nameOf={nameOf} />
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {c.islandsAdded > 0 && <p className="mt-1">Splits the grid into {c.islandsAdded} more island{c.islandsAdded === 1 ? "" : "s"}.</p>}
                                {!c.converged && <p className="mt-1">The AC load flow did not converge; the figures come from the DC fallback, so voltages are not checked.</p>}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
        {!n1 && !error && <p className="text-sm text-slate-500">Screening…</p>}

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            How the screening works <ConfidenceBadge level="estimated" />
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>
              Limits: line loading above {N1_LIMITS.thermalPct}% of the published rating; bus voltage outside {N1_LIMITS.vMin}–{N1_LIMITS.vMax} pu
              (AC only).
            </li>
            <li>
              A violation counts as new when it is absent before the outage, or worse by more than {N1_LIMITS.worsenPct} percentage points of
              loading or {N1_LIMITS.worsenPu} pu of voltage.
            </li>
            <li>Transformer units are screened one at a time. Their ratings and impedances are Estimated, so treat transformer overloads as a pointer to check, not a finding.</li>
            <li>Taps start from the base case and may move again after the outage; capacitor banks and line reactors are reset from the new operating point.</li>
            <li>When a plant trips, the remaining plants in its island pick up its output in proportion to their capacity (unlimited reserve up to capacity).</li>
            <li>No protection, remedial action schemes or operator actions are modelled: this is a plain steady-state N-1 screen.</li>
            <li>
              "AC load flow fails" means Newton-Raphson did not converge after the outage, and the DC result is used instead. In a real grid this
              can point to voltage collapse, but here it more often reflects the missing capacitor banks and tap changers, so treat it as weak
              voltage support in that area rather than a prediction of collapse.
            </li>
            <li>Severity = MW of load lost + overload above 100% (in %) + voltage outside limits (in pu × 200, so 0.1 pu counts like a 20% overload), plus 500 if the AC load flow fails.</li>
            <li>All load flow assumptions apply as well; see the load flow page.</li>
          </ul>
        </section>
      </div>
      <Inspector />
    </div>
  );
}
