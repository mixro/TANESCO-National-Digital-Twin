import type { ReactNode } from "react";
import { Inspector } from "@/features/inspector/Inspector";

export function TablePage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1">
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mb-4 mt-1 max-w-3xl text-sm text-slate-600">{intro}</p>
        {children}
      </div>
      <Inspector />
    </div>
  );
}
