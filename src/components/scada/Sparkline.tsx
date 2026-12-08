/** Tiny inline trend: one line, no axes, a dot on the latest value. */
export function Sparkline({
  values,
  width = 96,
  height = 26,
  color = "currentColor",
  band,
  className,
  label,
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
  /** Normal operating band drawn behind the line, in data units. */
  band?: [number, number];
  className?: string;
  label?: string;
}) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return <svg width={width} height={height} className={className} aria-hidden />;
  let lo = Math.min(...v);
  let hi = Math.max(...v);
  if (band) {
    lo = Math.min(lo, band[0]);
    hi = Math.max(hi, band[1]);
  }
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.01 || 1;
  lo -= pad;
  hi += pad;
  const n = values.length;
  const x = (i: number) => (i / (n - 1)) * (width - 4) + 1;
  const y = (val: number) => height - 2 - ((val - lo) / (hi - lo)) * (height - 4);
  let d = "";
  values.forEach((val, i) => {
    if (!Number.isFinite(val)) return;
    d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`;
  });
  const last = values[n - 1] as number;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {band && <rect x={0} y={y(band[1])} width={width} height={Math.max(0, y(band[0]) - y(band[1]))} className="fill-slate-100" />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      {Number.isFinite(last) && <circle cx={x(n - 1)} cy={y(last)} r={2.2} fill={color} />}
    </svg>
  );
}
