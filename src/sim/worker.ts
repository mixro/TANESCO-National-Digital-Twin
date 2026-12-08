/// <reference lib="webworker" />
import { runSimulation, type SimAssets, type SimInputs, type SimResult } from "./network";

export type SimRequest = { id: number; assets: SimAssets; inputs: SimInputs; positions: Record<string, [number, number]> };
export type SimResponse = { id: number; result?: SimResult; error?: string };

self.onmessage = (e: MessageEvent<SimRequest>) => {
  const { id, assets, inputs, positions } = e.data;
  try {
    const result = runSimulation(assets, inputs, positions);
    (self as DedicatedWorkerGlobalScope).postMessage({ id, result } satisfies SimResponse);
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies SimResponse);
  }
};
