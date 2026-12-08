import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "default" | "outline" | "verified" | "published" | "estimated" | "simulated" | "unknown" | "approximate" | "synthetic";

const VARIANTS: Record<Variant, string> = {
  default: "bg-slate-900 text-white border-transparent",
  outline: "bg-white text-slate-700 border-slate-300",
  verified: "bg-emerald-600 text-[#fff] border-transparent",
  published: "bg-sky-100 text-sky-800 border-sky-200",
  estimated: "bg-amber-100 text-amber-900 border-amber-300",
  simulated: "bg-violet-100 text-violet-800 border-violet-200",
  unknown: "bg-slate-100 text-slate-500 border-slate-200",
  approximate: "bg-orange-50 text-orange-800 border-orange-200 border-dashed",
  synthetic: "bg-teal-50 text-teal-800 border-teal-300 border-dashed",
};

export function Badge({ variant = "default", className, ...props }: HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
