import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useAssetIndex } from "@/data";
import { useUi } from "@/state/ui";
import { KIND_LABEL } from "@/lib/grid";
import type { Asset } from "@/schemas/assets";

function haystack(a: Asset): string {
  const extra = a.kind === "substation" ? a.nameAsPublished : a.kind === "line" ? a.nameAsPublished : "";
  return `${a.name} ${a.id} ${extra}`.toLowerCase();
}

export function AssetSearch({ onPick }: { onPick?: (id: string) => void }) {
  const index = useAssetIndex();
  const select = useUi((s) => s.select);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    const all = [...index.values()];
    return all
      .filter((a) => haystack(a).includes(term))
      .sort((a, b) => Number(!a.name.toLowerCase().startsWith(term)) - Number(!b.name.toLowerCase().startsWith(term)))
      .slice(0, 10);
  }, [q, index]);

  const pick = (a: Asset) => {
    select(a.id, { focus: true });
    onPick?.(a.id);
    setQ(a.name);
    setOpen(false);
  };

  return (
    <div className="relative w-80">
      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
      <input
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="asset-search-results"
        aria-label="Search substations, lines and plants"
        placeholder="Search substations, lines, plants…"
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((i) => Math.min(i + 1, results.length - 1));
          else if (e.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
          else if (e.key === "Enter" && results[active]) pick(results[active]);
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && results.length > 0 && (
        <ul
          id="asset-search-results"
          role="listbox"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {results.map((a, i) => (
            <li
              key={a.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(a);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-sky-50" : ""}`}
            >
              <div className="font-medium">{a.name}</div>
              <div className="text-xs text-slate-500">
                {KIND_LABEL[a.kind]} · <span className="font-mono">{a.id}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
