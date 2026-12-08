/// <reference lib="webworker" />
import { runSimulation, type SimAssets, type SimInputs } from "./network";
import { runContingencies, type ContingencyResult } from "./contingency";
import { runShortCircuit, type ScResult } from "./shortcircuit";

export type StudiesRequest = { id: number; assets: SimAssets; inputs: SimInputs; positions: Record<string, [number, number]> };
export type StudiesResponse = { id: number; n1?: ContingencyResult; sc?: ScResult; error?: string };

self.onmessage = (e: MessageEvent<StudiesRequest>) => {
  const { id, assets, inputs, positions } = e.data;
  const post = (m: StudiesResponse) => (self as DedicatedWorkerGlobalScope).postMessage(m);
  try {
    // fault levels first: they are quick, so the fault page fills in at once
    const sc = runShortCircuit(assets, inputs, positions);
    post({ id, sc });
    const base = runSimulation(assets, inputs, positions);
    post({ id, n1: runContingencies(assets, inputs, positions, base) });
  } catch (err) {
    post({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
