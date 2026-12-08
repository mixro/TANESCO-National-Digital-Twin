import { Badge } from "@/components/ui/badge";
import type { Confidence, LocationPrecision } from "@/schemas/assets";

const LABEL: Record<Confidence, string> = {
  verified: "Verified",
  published: "Published",
  estimated: "Estimated",
  simulated: "Simulated",
  unknown: "Unknown",
};

const HELP: Record<Confidence, string> = {
  verified: "Checked against a primary record or site visit",
  published: "Taken from a public source, as printed",
  estimated: "Filled in by this project; not from an official source",
  simulated: "Output of this project's model",
  unknown: "No value available",
};

export function ConfidenceBadge({ level }: { level: Confidence }) {
  return (
    <Badge variant={level} title={HELP[level]}>
      {LABEL[level]}
    </Badge>
  );
}

export function LocationBadge({ precision }: { precision: LocationPrecision }) {
  if (precision === "surveyed") return <Badge variant="verified">Surveyed location</Badge>;
  if (precision === "locality")
    return (
      <Badge variant="approximate" title="Placed at the named town or site, not the exact substation fence">
        Approximate location
      </Badge>
    );
  return <Badge variant="unknown">Location unknown</Badge>;
}

export const CONFIDENCE_LEVELS = Object.keys(LABEL) as Confidence[];
export { HELP as CONFIDENCE_HELP };
