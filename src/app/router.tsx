import { createHashHistory, createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { Layout } from "./Layout";
import { MapPage } from "@/routes/MapPage";
import { TablePage } from "@/routes/TablePage";
import { AboutPage } from "@/routes/AboutPage";
import { PLACEHOLDERS, PlaceholderPage } from "@/routes/PlaceholderPage";
import { LinesTable, PlantsTable, SubstationsTable } from "@/features/tables/AssetTables";
import { LoadFlowPage } from "@/features/simulation/LoadFlowPage";
import { SingleLinePage } from "@/features/sld/SingleLinePage";

const rootRoute = createRootRoute({ component: Layout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/map" });
  },
});

const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/map",
  validateSearch: (s: Record<string, unknown>): { asset?: string } =>
    typeof s.asset === "string" && s.asset ? { asset: s.asset } : {},
  component: MapPage,
});

const substationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/substations",
  component: () => (
    <TablePage
      title="Grid substations"
      intro="The 72 grid substations listed in EWURA's December 2025 report (Annex 22). Click a row to inspect it; the map will fly there when you switch back."
    >
      <SubstationsTable />
    </TablePage>
  ),
});

const linesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/lines",
  component: () => (
    <TablePage
      title="Transmission lines"
      intro="The 85 transmission and sub-transmission lines listed in EWURA's December 2025 report (Annex 21), with the substation each end was matched to."
    >
      <LinesTable />
    </TablePage>
  ),
});

const plantsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/plants",
  component: () => (
    <TablePage title="Power plants" intro="Major grid-connected generating plants from EWURA's December 2025 report (Annex 20).">
      <PlantsTable />
    </TablePage>
  ),
});

const loadFlowRoute = createRoute({ getParentRoute: () => rootRoute, path: "/load-flow", component: LoadFlowPage });

const singleLineRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/single-line",
  validateSearch: (s: Record<string, unknown>): { asset?: string } =>
    typeof s.asset === "string" && s.asset ? { asset: s.asset } : {},
  component: SingleLinePage,
});

const aboutRoute = createRoute({ getParentRoute: () => rootRoute, path: "/about", component: AboutPage });

const placeholderRoutes = Object.entries(PLACEHOLDERS).map(([path, p]) =>
  createRoute({ getParentRoute: () => rootRoute, path: `/${path}`, component: () => <PlaceholderPage p={p} /> }),
);

const routeTree = rootRoute.addChildren([
  indexRoute,
  mapRoute,
  substationsRoute,
  linesRoute,
  plantsRoute,
  loadFlowRoute,
  singleLineRoute,
  aboutRoute,
  ...placeholderRoutes,
]);

// Hash history keeps deep links working on any static host (GitHub Pages, Netlify, …).
export const router = createRouter({ routeTree, history: createHashHistory() });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
