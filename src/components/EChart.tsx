import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";
import { useTheme } from "@/state/theme";

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, CanvasRenderer]);

/** Chart colours, validated for colour-vision deficiency on each surface (dataviz validator). */
export const CHART = {
  light: { series: ["#2563eb", "#c2410c"], text: "#475569", muted: "#94a3b8", grid: "#e2e8f0", critical: "#dc2626", surface: "#ffffff" },
  dark: { series: ["#3b82f6", "#ea580c"], text: "#b7c3cf", muted: "#7a8899", grid: "#1f2a37", critical: "#f87171", surface: "#121821" },
} as const;

export function useChartColors() {
  return CHART[useTheme()];
}

/** Thin ECharts wrapper: one instance per element, resized with its container, option replaced on change. */
export function EChart({ option, height = 280, ariaLabel }: { option: EChartsCoreOption; height?: number; ariaLabel: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    chart.current?.setOption(option, { notMerge: true });
  }, [option]);
  return <div ref={el} role="img" aria-label={ariaLabel} style={{ height, width: "100%" }} />;
}
