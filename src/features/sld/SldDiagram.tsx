import { useState } from "react";
import { Minus, Plus, Maximize2 } from "lucide-react";
import { KV_COLORS } from "@/lib/grid";
import { fmt } from "@/lib/utils";
import { loadingColor } from "@/features/simulation/loading";
import type { Bay, SldModel } from "./layout";

type Props = {
  model: SldModel;
  selectedId: string | null;
  /** A breaker was clicked: `kind` is the bay kind, or "transformer". */
  onBreaker: (target: { switchId: string | null; kind: string }) => void;
  onSelect: (id: string) => void;
};

const BREAKER = 16;
const DEAD = "#8a94a3";

/** Utility convention: closed breaker = filled red, open breaker = hollow green. */
function Breaker({ x, y, closed, interactive, onClick, title }: { x: number; y: number; closed: boolean; interactive: boolean; onClick?: () => void; title: string }) {
  return (
    <g
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={title}
      aria-pressed={interactive ? closed : undefined}
      onClick={interactive ? onClick : undefined}
      onKeyDown={interactive ? (e) => (e.key === "Enter" || e.key === " ") && onClick?.() : undefined}
      className={interactive ? "cursor-pointer focus:outline-none [&:focus-visible>rect:first-child]:stroke-sky-500" : undefined}
    >
      <title>{title}</title>
      {interactive && <rect x={x - 14} y={y - 14} width={28} height={28} fill="transparent" stroke="transparent" strokeWidth={2} rx={4} />}
      <rect
        x={x - BREAKER / 2}
        y={y - BREAKER / 2}
        width={BREAKER}
        height={BREAKER}
        rx={2}
        fill={closed ? "#dc2626" : "var(--sld-bg)"}
        stroke={closed ? "#dc2626" : "#16a34a"}
        strokeWidth={2.2}
      />
      {!closed && <line x1={x - 5} y1={y + 5} x2={x + 5} y2={y - 5} stroke="#16a34a" strokeWidth={2} />}
    </g>
  );
}

/** Disconnector drawn as an angled blade; follows the breaker state for clarity. */
function Isolator({ x, y, closed, color }: { x: number; y: number; closed: boolean; color: string }) {
  return (
    <g stroke={color} strokeWidth={2}>
      <line x1={x} y1={y + 8} x2={x} y2={y + 4} />
      <line x1={x} y1={y - 8} x2={x} y2={y - 4} />
      {closed ? <line x1={x} y1={y + 4} x2={x} y2={y - 4} /> : <line x1={x} y1={y + 4} x2={x + 7} y2={y - 5} />}
      <line x1={x - 4} y1={y - 8} x2={x + 4} y2={y - 8} />
    </g>
  );
}

/** Moving dashes along a conductor, in the direction of power flow (from x1,y1 to x2,y2). Faster when more loaded. */
function FlowDash({ x1, y1, x2, y2, loadingPct }: { x1: number; y1: number; x2: number; y2: number; loadingPct?: number | null }) {
  const pct = loadingPct ?? 40;
  const secs = Math.max(0.45, 1.8 - pct / 70);
  return (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke="var(--sld-flow)"
      strokeOpacity={0.9}
      strokeWidth={2}
      strokeLinecap="round"
      className="sld-flow pointer-events-none"
      style={{ ["--flow-s" as string]: `${secs.toFixed(2)}s` }}
    />
  );
}

function FlowLabel({ x, y, bay }: { x: number; y: number; bay: Bay }) {
  if (bay.pOutMw === null) return null;
  const mw = Math.abs(bay.pOutMw);
  const out = bay.pOutMw >= 0;
  const color = bay.kind === "line" ? loadingColor(bay.loadingPct) : "currentColor";
  return (
    <g fontSize={11} className="font-mono">
      <text x={x + 12} y={y} fill={color} fontWeight={600}>
        {out ? "▲" : "▼"} {fmt(mw, 1)} MW
      </text>
      {bay.kind === "line" && bay.loadingPct !== null && (
        <text x={x + 12} y={y + 14} fill={color} className={bay.loadingPct > 100 ? "scada-blink" : undefined} fontWeight={bay.loadingPct > 100 ? 700 : undefined}>
          {fmt(bay.loadingPct)}%
        </text>
      )}
      {bay.kind === "gen" && bay.loadingPct !== null && (
        <text x={x + 12} y={y + 14} className="fill-slate-500">
          {fmt(bay.loadingPct)}% of cap.
        </text>
      )}
    </g>
  );
}

/** Estimated relay functions on each bay (see src/sim/protection.ts). */
function relayTag(kind: string, kv: number | null): string | null {
  if (kind === "line") return kv !== null && kv >= 132 ? "21" : "51";
  if (kind === "gen") return "51V·81";
  return null;
}

function BayAbove({ bay, busY, color, selected, onBreaker, onSelect, kv }: { bay: Bay; busY: number; color: string; selected: boolean; kv: number | null } & Pick<Props, "onBreaker" | "onSelect">) {
  const live = bay.closed && bay.energised;
  const stroke = live ? color : DEAD;
  const dash = live ? undefined : "5 4";
  const x = bay.x;
  const yIso = busY - 26;
  const yBrk = busY - 62;
  const yEnd = busY - 140;
  return (
    <g>
      <line x1={x} y1={busY} x2={x} y2={yIso + 8} stroke={stroke} strokeWidth={2} />
      <Isolator x={x} y={yIso} closed={bay.closed} color={stroke} />
      <line x1={x} y1={yIso - 8} x2={x} y2={yBrk + BREAKER / 2} stroke={stroke} strokeWidth={2} />
      <line x1={x} y1={yBrk - BREAKER / 2} x2={x} y2={yEnd} stroke={stroke} strokeWidth={2} strokeDasharray={dash} />
      {live && bay.pOutMw !== null && Math.abs(bay.pOutMw) >= 0.5 &&
        (bay.pOutMw > 0 ? (
          <FlowDash x1={x} y1={busY} x2={x} y2={yEnd} loadingPct={bay.loadingPct} />
        ) : (
          <FlowDash x1={x} y1={yEnd} x2={x} y2={busY} loadingPct={bay.loadingPct} />
        ))}
      <Breaker
        x={x}
        y={yBrk}
        closed={bay.closed}
        interactive={!!bay.switchId}
        onClick={() => onBreaker(bay)}
        title={bay.switchId ? `${bay.closed ? "Open" : "Close"} breaker: ${bay.label}` : `${bay.label} (not switchable in the model)`}
      />
      {relayTag(bay.kind, kv) && (
        <text x={x + 12} y={yBrk + 4} fontSize={9} className="fill-violet-800 font-mono">
          <title>Estimated protection: {bay.kind === "line" ? (kv !== null && kv >= 132 ? "distance (21)" : "overcurrent (51)") : "generator backup overcurrent and frequency (51V, 81)"}</title>
          {relayTag(bay.kind, kv)}
        </text>
      )}
      {bay.kind === "gen" ? (
        <g>
          <circle cx={x} cy={yEnd - 16} r={16} fill="var(--sld-bg)" stroke={stroke} strokeWidth={2} />
          <text x={x} y={yEnd - 11} textAnchor="middle" fontSize={13} fontWeight={700} fill={stroke}>
            G~
          </text>
        </g>
      ) : bay.kind === "tie" ? (
        <g>
          <circle cx={x} cy={yEnd - 10} r={10} fill="none" stroke={stroke} strokeWidth={2} />
          <circle cx={x} cy={yEnd - 24} r={10} fill="none" stroke={stroke} strokeWidth={2} />
        </g>
      ) : (
        <path d={`M ${x - 6} ${yEnd + 8} L ${x} ${yEnd} L ${x + 6} ${yEnd + 8}`} fill="none" stroke={stroke} strokeWidth={2} />
      )}
      <FlowLabel x={x} y={busY - 104} bay={bay} />
      <g
        className={bay.targetId ? "cursor-pointer" : undefined}
        onClick={() => bay.targetId && onSelect(bay.targetId)}
        role={bay.targetId ? "link" : undefined}
      >
        <text
          x={x}
          y={yEnd - (bay.kind === "gen" ? 52 : bay.kind === "tie" ? 54 : 24)}
          textAnchor="middle"
          fontSize={12}
          fontWeight={600}
          className={selected ? "fill-sky-700" : "fill-slate-800"}
          textDecoration={selected ? "underline" : undefined}
        >
          {bay.label.length > 22 ? `${bay.label.slice(0, 21)}…` : bay.label}
        </text>
        <text x={x} y={yEnd - (bay.kind === "gen" ? 38 : bay.kind === "tie" ? 40 : 10)} textAnchor="middle" fontSize={10} className="fill-slate-500">
          {bay.sublabel}
          {bay.ratingLabel ? ` · ${bay.ratingLabel}` : ""}
        </text>
      </g>
    </g>
  );
}

function ShuntBay({ bay, busY, color, onBreaker }: { bay: Bay; busY: number; color: string } & Pick<Props, "onBreaker">) {
  const live = bay.closed && bay.energised;
  const stroke = live ? color : DEAD;
  const x = bay.x;
  const yBrk = busY + 60;
  const ySym = busY + 96;
  return (
    <g>
      <line x1={x} y1={busY} x2={x} y2={busY + 26} stroke={stroke} strokeWidth={2} />
      <Isolator x={x} y={busY + 34} closed={bay.closed} color={stroke} />
      <line x1={x} y1={busY + 42} x2={x} y2={yBrk - BREAKER / 2} stroke={stroke} strokeWidth={2} />
      <Breaker
        x={x}
        y={yBrk}
        closed={bay.closed}
        interactive={!!bay.switchId}
        onClick={() => onBreaker(bay)}
        title={`${bay.closed ? "Open" : "Close"} breaker: ${bay.label}`}
      />
      <line x1={x} y1={yBrk + BREAKER / 2} x2={x} y2={ySym - 8} stroke={stroke} strokeWidth={2} strokeDasharray={live ? undefined : "5 4"} />
      {bay.shunt === "capacitor" ? (
        <g stroke={stroke} strokeWidth={2.5}>
          <line x1={x - 11} y1={ySym - 4} x2={x + 11} y2={ySym - 4} />
          <line x1={x - 11} y1={ySym + 4} x2={x + 11} y2={ySym + 4} />
          <line x1={x} y1={ySym + 4} x2={x} y2={ySym + 12} strokeWidth={2} />
          <line x1={x - 7} y1={ySym + 12} x2={x + 7} y2={ySym + 12} strokeWidth={2} />
        </g>
      ) : (
        <g fill="none" stroke={stroke} strokeWidth={2}>
          <path d={`M ${x} ${ySym - 8} a 5 5 0 0 1 0 8 a 5 5 0 0 1 0 8 a 5 5 0 0 1 0 8`} />
          <line x1={x - 7} y1={ySym + 16} x2={x + 7} y2={ySym + 16} />
        </g>
      )}
      <text x={x} y={busY + 130} textAnchor="middle" fontSize={12} fontWeight={600} className="fill-slate-800">
        {bay.label}
      </text>
      <text x={x} y={busY + 144} textAnchor="middle" fontSize={10} className="fill-slate-500">
        {bay.sublabel}
      </text>
      {bay.mvar != null && Math.abs(bay.mvar) > 0.05 && (
        <text x={x + 14} y={busY + 86} fontSize={11} fontWeight={600} className="fill-slate-700 font-mono">
          {bay.mvar > 0 ? "+" : "−"}
          {fmt(Math.abs(bay.mvar), 1)} MVAr
        </text>
      )}
    </g>
  );
}

function LoadBay({ bay, busY, color }: { bay: Bay; busY: number; color: string }) {
  const stroke = bay.energised ? color : DEAD;
  const x = bay.x;
  return (
    <g>
      <line x1={x} y1={busY} x2={x} y2={busY + 26} stroke={stroke} strokeWidth={2} />
      <Isolator x={x} y={busY + 34} closed color={stroke} />
      <line x1={x} y1={busY + 42} x2={x} y2={busY + 92} stroke={stroke} strokeWidth={2} />
      {bay.energised && (bay.pOutMw ?? 0) >= 0.5 && <FlowDash x1={x} y1={busY} x2={x} y2={busY + 92} />}
      <path d={`M ${x - 10} ${busY + 92} L ${x + 10} ${busY + 92} L ${x} ${busY + 108} Z`} fill={stroke} />
      <text x={x} y={busY + 126} textAnchor="middle" fontSize={12} fontWeight={600} className="fill-slate-800">
        {bay.label}
      </text>
      <text x={x} y={busY + 140} textAnchor="middle" fontSize={10} className="fill-slate-500">
        {bay.sublabel}
      </text>
      {bay.pOutMw !== null && (
        <text x={x + 14} y={busY + 72} fontSize={11} fontWeight={600} className="fill-slate-700 font-mono">
          {fmt(bay.pOutMw, 1)} MW
        </text>
      )}
    </g>
  );
}

export function SldDiagram({ model, selectedId, onBreaker, onSelect }: Props) {
  // null = fit to the panel width
  const [zoom, setZoom] = useState<number | null>(null);
  return (
    <div className="relative rounded-lg border border-slate-200 bg-white [--sld-bg:#ffffff] [--sld-flow:#ffffff] dark:[--sld-bg:#121821] dark:[--sld-flow:#e6edf3]">
      <div className="absolute right-2 top-2 z-10 flex gap-1">
        {[
          { icon: Minus, label: "Zoom out", f: () => setZoom((z) => Math.max(0.4, (z ?? 1) - 0.15)) },
          { icon: Maximize2, label: "Fit to width", f: () => setZoom(null) },
          { icon: Plus, label: "Zoom in", f: () => setZoom((z) => Math.min(2.5, (z ?? 1) + 0.15)) },
        ].map(({ icon: Icon, label, f }) => (
          <button key={label} onClick={f} aria-label={label} title={label} className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100">
            <Icon className="size-4" />
          </button>
        ))}
      </div>
      <div className="overflow-auto p-2">
        <svg
          role="img"
          aria-label="Single-line diagram"
          width={zoom === null ? "100%" : model.width * zoom}
          height={zoom === null ? undefined : model.height * zoom}
          style={{ fontFamily: "inherit", maxWidth: zoom === null ? model.width : undefined, minWidth: zoom === null ? model.width * 0.8 : undefined }}
          viewBox={`0 0 ${model.width} ${model.height}`}
          className="text-slate-700"
        >
          {model.transformers.map((t) => {
            const live = t.switchId ? !!t.closed && !!t.energised : model.energised;
            const color = live ? "currentColor" : DEAD;
            const mid = (t.yTop + t.yBottom) / 2;
            const closed = t.closed ?? true;
            const toggle = () => t.switchId && onBreaker({ switchId: t.switchId, kind: "transformer" });
            const title = t.switchId ? `${closed ? "Open" : "Close"} breaker: ${t.label ?? t.key}` : "Transformer breaker (not a separate element in the model)";
            return (
              <g key={t.key}>
                <line x1={t.x} y1={t.yTop} x2={t.x} y2={t.yTop + 30} stroke={color} strokeWidth={2} />
                {live && t.pDownMw !== null && Math.abs(t.pDownMw) >= 0.5 &&
                  (t.pDownMw >= 0 ? (
                    <FlowDash x1={t.x} y1={t.yTop} x2={t.x} y2={t.yBottom} loadingPct={t.loadingPct} />
                  ) : (
                    <FlowDash x1={t.x} y1={t.yBottom} x2={t.x} y2={t.yTop} loadingPct={t.loadingPct} />
                  ))}
                <Breaker x={t.x} y={t.yTop + 40} closed={closed} interactive={!!t.switchId} onClick={toggle} title={title} />
                {t.switchId && (
                  <text x={t.x - 12} y={t.yTop + 44} fontSize={9} textAnchor="end" className="fill-violet-800 font-mono">
                    <title>Estimated protection: transformer differential (87T) and HV backup overcurrent (51)</title>
                    87T·51
                  </text>
                )}
                <line x1={t.x} y1={t.yTop + 48} x2={t.x} y2={mid - 30} stroke={color} strokeWidth={2} strokeDasharray={live ? undefined : "5 4"} />
                <circle cx={t.x} cy={mid - 12} r={18} fill="none" stroke={live && t.hvKv ? KV_COLORS[t.hvKv] : color} strokeWidth={2.2} />
                <circle cx={t.x} cy={mid + 12} r={18} fill="none" stroke={live && t.lvKv ? KV_COLORS[t.lvKv] : color} strokeWidth={2.2} />
                <line x1={t.x} y1={mid + 30} x2={t.x} y2={t.yBottom - 48} stroke={color} strokeWidth={2} strokeDasharray={live ? undefined : "5 4"} />
                <Breaker x={t.x} y={t.yBottom - 40} closed={closed} interactive={!!t.switchId} onClick={toggle} title={title} />
                <line x1={t.x} y1={t.yBottom - 32} x2={t.x} y2={t.yBottom} stroke={color} strokeWidth={2} />
                <text x={t.x + 28} y={mid - 6} fontSize={12} fontWeight={600} className="fill-slate-800">
                  {t.label ?? `${t.key} ${t.hvKv}/${t.lvKv} kV`}
                </text>
                <text x={t.x + 28} y={mid + 9} fontSize={10} className="fill-slate-500">
                  {t.note ?? "ideal, rating not published"}
                </text>
                {t.pDownMw !== null && (
                  <text x={t.x + 28} y={mid + 26} fontSize={11} fontWeight={600} className="fill-slate-700 font-mono">
                    {t.pDownMw >= 0 ? "▼" : "▲"} {fmt(Math.abs(t.pDownMw), 1)} MW
                  </text>
                )}
                {t.loadingPct != null && (
                  <text x={t.x + 28} y={mid + 40} fontSize={11} fill={loadingColor(t.loadingPct)} className={t.loadingPct > 100 ? "scada-blink font-mono" : "font-mono"}>
                    {fmt(t.loadingPct)}% loaded
                  </text>
                )}
              </g>
            );
          })}

          {model.levels.map((lv, i) => {
            const color = lv.kv ? KV_COLORS[lv.kv] : KV_COLORS[0];
            const busColor = lv.energised ? color : DEAD;
            return (
              <g key={i}>
                {lv.bays
                  .filter((b) => !b.below)
                  .map((b) => (
                    <BayAbove key={b.key} bay={b} busY={lv.y} color={color} kv={lv.kv} selected={selectedId === b.targetId} onBreaker={onBreaker} onSelect={onSelect} />
                  ))}
                {lv.bays
                  .filter((b) => b.below)
                  .map((b) =>
                    b.kind === "shunt" ? (
                      <ShuntBay key={b.key} bay={b} busY={lv.y} color={color} onBreaker={onBreaker} />
                    ) : (
                      <LoadBay key={b.key} bay={b} busY={lv.y} color={color} />
                    ),
                  )}
                <line x1={lv.x0} y1={lv.y} x2={lv.x1} y2={lv.y} stroke={busColor} strokeWidth={7} strokeLinecap="round" />
                {lv.kv !== null && lv.kv >= 132 && (
                  <text x={lv.x1} y={lv.y + 22} fontSize={9} textAnchor="end" className="fill-violet-800 font-mono">
                    <title>Estimated protection: busbar differential (87B)</title>
                    87B
                  </text>
                )}
                <text x={lv.x0} y={lv.y + 22} fontSize={12} fontWeight={700} fill={busColor}>
                  {lv.label ?? (lv.kv ? `${lv.kv} kV bus` : "Bus (voltage not known)")}
                </text>
                {lv.vm !== null && lv.kv && (
                  <text x={lv.x0} y={lv.y + 37} fontSize={11} className={lv.vm < 0.9 || lv.vm > 1.1 ? "scada-blink fill-red-600 font-mono font-semibold" : lv.vm < 0.95 || lv.vm > 1.05 ? "fill-amber-600 font-mono" : "fill-slate-500 font-mono"}>
                    {fmt(lv.vm, 3)} pu · {fmt(lv.vm * lv.kv, 1)} kV
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
