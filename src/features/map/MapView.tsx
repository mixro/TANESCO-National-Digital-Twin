import { useEffect, useMemo, useRef, useState } from "react";
import Map, { Layer, NavigationControl, ScaleControl, Source, type MapLayerMouseEvent, type MapRef } from "react-map-gl/maplibre";
import type { ExpressionSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useGeo, type GeoFC } from "@/data/api";
import { useUi } from "@/state/ui";
import { FUEL_COLORS, KV_COLORS, MAP_THEME, TZ_BOUNDS } from "@/lib/grid";
import { useTheme } from "@/state/theme";
import { useBasemap } from "./useBasemap";
import { useSim } from "@/state/sim";
import { flowArrows, flowDots, flowLines, flowPaths, preparePaths, type PreparedPath } from "@/features/simulation/flowGeo";
import { useLive, useTelemetry } from "@/state/telemetry";
import { LOADING_STOPS, OUT_OF_SERVICE_COLOR, loadingColor } from "@/features/simulation/loading";
import { KV_LEVELS } from "@/schemas/assets";
import { useStudies } from "@/state/studies";
import { OUTCOME_COLOR } from "@/features/studies/outcomes";
import { useDistribution } from "@/state/distribution";
import { feederCoords, feederSectionsGeo, transformerPointsGeo } from "@/features/distribution/distGeo";

/** Synthetic distribution appears only when zoomed in: feeders from zoom 8, transformer clusters from 10. */
export const FEEDER_MINZOOM = 8;
export const DT_MINZOOM = 10;

const INTERACTIVE = ["substations", "plants", "nodes", ...KV_LEVELS.map((kv) => `lines-${kv}`), "flow-arrows", "dist-feeders", "dist-transformers"];

const kvColor: ExpressionSpecification = [
  "match",
  ["get", "maxKv"],
  400,
  KV_COLORS[400],
  220,
  KV_COLORS[220],
  132,
  KV_COLORS[132],
  66,
  KV_COLORS[66],
  KV_COLORS[0],
];

const fuelColor: ExpressionSpecification = [
  "match",
  ["get", "fuel"],
  ...Object.entries(FUEL_COLORS).flat(),
  "#444",
] as unknown as ExpressionSpecification;

const loadingColorExpr: ExpressionSpecification = [
  "case",
  ["!=", ["get", "state"], "on"],
  OUT_OF_SERVICE_COLOR,
  ["<", ["get", "loading"], 0],
  "#94a3b8",
  ["interpolate", ["linear"], ["get", "loading"], ...LOADING_STOPS.flat()],
] as unknown as ExpressionSpecification;

const n1ColorExpr: ExpressionSpecification = [
  "match",
  ["get", "n1"],
  ...Object.entries(OUTCOME_COLOR).flat(),
  OUT_OF_SERVICE_COLOR,
] as unknown as ExpressionSpecification;


const LINE_WIDTH: Record<number, number> = { 400: 3.2, 220: 2.4, 132: 1.8, 66: 1.2 };

export function MapView() {
  const mapRef = useRef<MapRef>(null);
  const [cursor, setCursor] = useState<string>("");
  const layers = useUi((s) => s.layers);
  const selectedId = useUi((s) => s.selectedId);
  const focusTick = useUi((s) => s.focusTick);
  const select = useUi((s) => s.select);
  const theme = useTheme();
  const c = MAP_THEME[theme];

  const substations = useGeo("substations").data;
  const lines = useGeo("lines").data;
  const plants = useGeo("plants").data;
  const nodes = useGeo("nodes").data;
  const regions = useGeo("regions").data;
  const simResult = useLive();
  const alarms = useTelemetry((s) => s.alarms);
  const colourByLoading = useSim((s) => s.colourByLoading);
  const n1 = useStudies((s) => s.n1);
  const colourByN1 = useStudies((s) => s.colourByN1);
  const n1On = colourByN1 && !!n1;
  const flowOn = colourByLoading && !!simResult && !n1On;
  const linesData = useMemo(() => (lines ? flowLines(lines, simResult, n1) : undefined), [lines, simResult, n1]);
  const dist = useDistribution();
  const feedersGeo = useMemo(() => (dist.net && layers.feeders ? feederSectionsGeo(dist.net, dist.result) : undefined), [dist.net, dist.result, layers.feeders]);
  const dtGeo = useMemo(() => (dist.net && layers.feeders ? transformerPointsGeo(dist.net, dist.result) : undefined), [dist.net, dist.result, layers.feeders]);
  const arrows = useMemo(() => (lines && flowOn ? flowArrows(lines, simResult) : undefined), [lines, simResult, flowOn]);
  const paths = useMemo(() => (lines && flowOn ? flowPaths(lines, simResult) : undefined), [lines, simResult, flowOn]);
  // Substations with an active alarm get a pulsing ring (worst severity wins).
  const alarmPoints = useMemo(() => {
    const sev = new globalThis.Map<string, string>();
    for (const a of alarms) if (a.element && (a.severity === "critical" || !sev.has(a.element))) sev.set(a.element, a.severity);
    const features = [...(substations?.features ?? []), ...(plants?.features ?? []), ...(nodes?.features ?? [])]
      .filter((f) => sev.has(String(f.properties.id)))
      .map((f) => ({ ...f, properties: { id: f.properties.id, severity: sev.get(String(f.properties.id)) } }));
    return { type: "FeatureCollection" as const, features };
  }, [alarms, substations, plants, nodes]);

  // id -> list of coordinates, for flying to the selection
  const positions = useMemo(() => {
    const m = new globalThis.Map<string, [number, number][]>();
    for (const fc of [substations, plants, nodes]) {
      for (const f of fc?.features ?? []) {
        if (f.geometry.type === "Point") m.set(String(f.properties.id), [f.geometry.coordinates as [number, number]]);
      }
    }
    for (const f of lines?.features ?? []) {
      if (f.geometry.type === "LineString") m.set(String(f.properties.id), f.geometry.coordinates as [number, number][]);
    }
    return m;
  }, [substations, plants, nodes, lines]);

  // Fly to the selection on explicit focus requests. A feeder may only exist once the synthetic network is
  // generated, so a request waits until its coordinates are known, and each request is handled once.
  const handledFocus = useRef(0);
  const [mapLoaded, setMapLoaded] = useState(false);
  const hasNet = !!dist.net;
  useEffect(() => {
    if (!focusTick || !selectedId || handledFocus.current === focusTick) return;
    const pts = selectedId.startsWith("FD-") && dist.net ? feederCoords(dist.net, selectedId) : positions.get(selectedId);
    const map = mapRef.current;
    if (!pts?.length || !map) return;
    handledFocus.current = focusTick;
    if (pts.length === 1) {
      map.flyTo({ center: pts[0], zoom: Math.max(map.getZoom(), 7.5), duration: 900 });
    } else {
      const lons = pts.map((p) => p[0]);
      const lats = pts.map((p) => p[1]);
      map.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        { padding: 120, duration: 900, maxZoom: selectedId.startsWith("FD-") ? 11.5 : 10 },
      );
    }
    // only react to explicit focus requests, and to the data a pending request is waiting for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick, hasNet, positions, mapLoaded]);

  // Moving dots along each line in the direction of flow, and a pulse on alarmed substations, drawn on a 2D
  // canvas over the map every animation frame. (Restyling MapLibre layers or resetting GeoJSON this often makes
  // it reload sources continuously, so the animation stays outside the map's own pipeline.)
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef({ paths, alarmPoints, flowOn, kvs: KV_LEVELS.filter((kv) => layers[`kv${kv}`]) as number[], dot: c.flowDash });
  animRef.current = { paths, alarmPoints, flowOn, kvs: KV_LEVELS.filter((kv) => layers[`kv${kv}`]), dot: c.flowDash };
  useEffect(() => {
    const map = mapRef.current?.getMap();
    const canvas = canvasRef.current;
    if (!map || !mapLoaded || !canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let prepared: { src: GeoFC | undefined; lines: PreparedPath[] } = { src: undefined, lines: [] };
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const a = animRef.current;
      const t = reduced ? 0 : (now - t0) / 1000;
      const zoom = map.getZoom();
      if (a.flowOn) {
        if (a.paths !== prepared.src) prepared = { src: a.paths, lines: preparePaths(a.paths) };
        const kvs = new Set(a.kvs);
        const dots = flowDots(prepared.lines.filter((p) => kvs.has(Number(p.props.kv))), t);
        const zf = Math.min(2, Math.max(0.8, (zoom - 4) / 3));
        ctx.fillStyle = a.dot;
        ctx.lineWidth = 1;
        for (const f of dots.features) {
          const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates;
          const pt = map.project([lon, lat]);
          if (pt.x < -5 || pt.y < -5 || pt.x > w + 5 || pt.y > h + 5) continue;
          const kv = Number(f.properties.kv);
          const r = (kv >= 400 ? 2.9 : kv >= 220 ? 2.5 : 2) * zf;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = loadingColor(Number(f.properties.loading));
          ctx.stroke();
        }
      }
      const ph = reduced ? 0.35 : (t % 1.6) / 1.6;
      for (const f of a.alarmPoints.features) {
        const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates;
        const pt = map.project([lon, lat]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7 + 20 * ph, 0, Math.PI * 2);
        ctx.strokeStyle = f.properties.severity === "critical" ? "#ef4444" : "#f59e0b";
        ctx.globalAlpha = 0.9 * (1 - ph);
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [mapLoaded]);

  const onClick = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    select(f ? String(f.properties?.id) : null);
  };

  const basemap = useBasemap(theme);
  const sel = selectedId ?? "";
  const vis = (on: boolean) => (on ? "visible" : "none") as "visible" | "none";

  if (!basemap.ready) return <div className="grid h-full place-items-center text-sm text-slate-500">Loading map…</div>;
  const labels = layers.labels && basemap.online;

  return (
    <>
    {!basemap.online && (
      <div className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 rounded bg-white/90 px-3 py-1 text-xs text-slate-600 shadow">
        Basemap unavailable (OpenFreeMap could not be reached). Showing the grid on a plain background.
      </div>
    )}
    <Map
      ref={mapRef}
      initialViewState={{ bounds: TZ_BOUNDS, fitBoundsOptions: { padding: 20 } }}
      mapStyle={basemap.style}
      interactiveLayerIds={INTERACTIVE}
      onClick={onClick}
      onLoad={() => setMapLoaded(true)}
      onMouseEnter={() => setCursor("pointer")}
      onMouseLeave={() => setCursor("")}
      cursor={cursor}
      attributionControl={{ compact: false, customAttribution: "Grid data: EWURA Dec 2025 · Boundaries: geoBoundaries / © OpenStreetMap" }}
      style={{ width: "100%", height: "100%" }}
    >
      <NavigationControl position="top-left" />
      <ScaleControl position="bottom-left" />

      {regions && (
        <Source id="regions" type="geojson" data={regions}>
          <Layer
            id="regions-fill"
            type="fill"
            layout={{ visibility: vis(layers.regions) }}
            paint={{ "fill-color": c.regionFill, "fill-opacity": c.regionFillOpacity }}
          />
          <Layer
            id="regions-line"
            type="line"
            layout={{ visibility: vis(layers.regions) }}
            paint={{ "line-color": c.regionLine, "line-width": 0.8, "line-dasharray": [3, 2], "line-opacity": 0.7 }}
          />
          {basemap.online && (
<Layer
            id="regions-label"
            type="symbol"
            minzoom={5.5}
            maxzoom={7.5}
            layout={{
              visibility: vis(layers.regions && labels),
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Italic"],
              "text-size": 11,
              "text-transform": "uppercase",
              "text-letter-spacing": 0.08,
            }}
            paint={{ "text-color": c.regionLabel, "text-halo-color": c.halo, "text-halo-width": 1 }}
          />
)}
        </Source>
      )}

      {linesData && (
        <Source id="lines" type="geojson" data={linesData} promoteId="id">
          {[...KV_LEVELS].reverse().map((kv) => (
            <Layer
              key={kv}
              id={`lines-${kv}`}
              type="line"
              filter={["==", ["get", "kv"], kv]}
              layout={{ visibility: vis(layers[`kv${kv}`]), "line-cap": "round" }}
              paint={{
                "line-color": n1On ? n1ColorExpr : flowOn ? loadingColorExpr : KV_COLORS[kv],
                "line-width": ["interpolate", ["linear"], ["zoom"], 5, (LINE_WIDTH[kv] ?? 1) * (flowOn || n1On ? 1.3 : 1), 10, (LINE_WIDTH[kv] ?? 1) * 2.4],
                "line-dasharray": flowOn ? [1, 0] : [4, 2],
                "line-opacity": flowOn || n1On ? ["case", ["==", ["get", "state"], "on"], 0.95, 0.45] : 0.85,
              }}
            />
          ))}
          <Layer
            id="lines-selected"
            type="line"
            filter={["==", ["get", "id"], sel]}
            paint={{ "line-color": c.ink, "line-width": 6, "line-opacity": 0.35 }}
          />
          {flowOn && basemap.online && (
            <Layer
              id="lines-mw"
              type="symbol"
              minzoom={6.6}
              filter={["all", ["==", ["get", "state"], "on"], ["!=", ["get", "mwLabel"], ""], ["in", ["get", "kv"], ["literal", KV_LEVELS.filter((kv) => layers[`kv${kv}`])]]]}
              layout={{
                visibility: vis(labels),
                "symbol-placement": "line-center",
                "text-field": ["get", "mwLabel"],
                "text-font": ["Noto Sans Bold"],
                "text-size": 10,
                "text-offset": [0, -0.9],
                "text-keep-upright": true,
                "text-optional": true,
              }}
              paint={{ "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.6 }}
            />
          )}
        </Source>
      )}


      {arrows && (
        <Source id="flow-arrows" type="geojson" data={arrows}>
          <Layer
            id="flow-arrows"
            type="line"
            filter={["in", ["get", "kv"], ["literal", KV_LEVELS.filter((kv) => layers[`kv${kv}`])]]}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": loadingColorExpr, "line-width": 2.6 }}
          />
        </Source>
      )}

      {feedersGeo && (
        <Source id="dist-feeders" type="geojson" data={feedersGeo}>
          <Layer
            id="dist-feeders"
            type="line"
            minzoom={FEEDER_MINZOOM}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{
              "line-color": loadingColorExpr,
              "line-width": ["interpolate", ["linear"], ["zoom"], FEEDER_MINZOOM, ["case", ["get", "trunk"], 1.2, 0.7], 12, ["case", ["get", "trunk"], 3, 1.6]],
              "line-opacity": ["case", ["==", ["get", "state"], "on"], 0.85, 0.5],
              "line-dasharray": [2, 1],
            }}
          />
          <Layer
            id="dist-feeders-selected"
            type="line"
            minzoom={FEEDER_MINZOOM}
            filter={["==", ["get", "id"], sel]}
            paint={{ "line-color": c.ink, "line-width": 5, "line-opacity": 0.3 }}
          />
        </Source>
      )}
      {dtGeo && (
        <Source id="dist-transformers" type="geojson" data={dtGeo}>
          <Layer
            id="dist-transformers"
            type="circle"
            minzoom={DT_MINZOOM}
            paint={{
              "circle-radius": ["interpolate", ["linear"], ["zoom"], DT_MINZOOM, 2.5, 13, 5],
              "circle-color": ["case", ["==", ["get", "state"], "on"], "#0d9488", OUT_OF_SERVICE_COLOR],
              "circle-stroke-color": c.markerStroke,
              "circle-stroke-width": 1,
            }}
          />
          {basemap.online && (
            <Layer
              id="dist-transformers-label"
              type="symbol"
              minzoom={11}
              layout={{
                visibility: vis(labels),
                "text-field": ["concat", ["get", "label"], " kVA"],
                "text-font": ["Noto Sans Regular"],
                "text-size": 10,
                "text-offset": [0, 0.9],
                "text-anchor": "top",
                "text-optional": true,
              }}
              paint={{ "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.2 }}
            />
          )}
        </Source>
      )}

      {nodes && (
        <Source id="nodes" type="geojson" data={nodes}>
          <Layer
            id="nodes"
            type="circle"
            paint={{
              "circle-radius": 4,
              "circle-color": c.nodeFill,
              "circle-stroke-color": c.regionLine,
              "circle-stroke-width": 1.5,
            }}
          />
        </Source>
      )}

      {substations && (
        <Source id="substations" type="geojson" data={substations}>
          <Layer
            id="substations"
            type="circle"
            paint={{
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["match", ["get", "maxKv"], 400, 6, 220, 5, 4], 10, 10],
              "circle-color": kvColor,
              "circle-stroke-color": c.markerStroke,
              "circle-stroke-width": 1.5,
            }}
          />
          {basemap.online && (
<Layer
            id="substations-label"
            type="symbol"
            minzoom={6.2}
            layout={{
              visibility: vis(labels),
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Regular"],
              "text-size": 11,
              "text-offset": [0, 1.1],
              "text-anchor": "top",
              "text-optional": true,
            }}
            paint={{ "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.4 }}
          />
)}
        </Source>
      )}

      {plants && (
        <Source id="plants" type="geojson" data={plants}>
          <Layer
            id="plants"
            type="circle"
            layout={{ visibility: vis(layers.plants) }}
            paint={{
              "circle-radius": ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "capacityMw"], 1]], 1, 4, 46, 16],
              "circle-color": fuelColor,
              "circle-opacity": 0.75,
              "circle-stroke-color": c.ink,
              "circle-stroke-width": 1,
              "circle-translate": [8, -8],
            }}
          />
        </Source>
      )}


      {/* selection ring for points; sits on top of everything */}
      {substations && (
        <Source id="selected-point" type="geojson" data={{
          type: "FeatureCollection",
          features: [...(substations?.features ?? []), ...(nodes?.features ?? [])].filter((f) => f.properties.id === sel),
        }}>
          <Layer
            id="selected-ring"
            type="circle"
            paint={{ "circle-radius": 13, "circle-color": "transparent", "circle-stroke-color": c.ink, "circle-stroke-width": 2.5 }}
          />
        </Source>
      )}
    </Map>
    <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
    </>
  );
}
