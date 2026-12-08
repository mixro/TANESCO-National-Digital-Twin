import type { Outcome } from "@/sim/contingency";

export const OUTCOME_COLOR: Record<Outcome, string> = {
  secure: "#22c55e",
  violations: "#f59e0b",
  "loss-of-load": "#dc2626",
  "not-converged": "#a855f7",
};

export const OUTCOME_LABEL: Record<Outcome, string> = {
  secure: "Secure",
  violations: "New overloads or voltage limits",
  "loss-of-load": "Load lost",
  "not-converged": "AC load flow fails",
};

export const OUTCOME_SHORT: Record<Outcome, string> = {
  secure: "Secure",
  violations: "Violations",
  "loss-of-load": "Load lost",
  "not-converged": "Diverges",
};

export const OUTCOMES: Outcome[] = ["loss-of-load", "not-converged", "violations", "secure"];
