import { createHashHistory, createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { Layout } from "./Layout";
import { MapPage } from "@/routes/MapPage";
import { TablePage } from "@/routes/TablePage";
import { AboutPage } from "@/routes/AboutPage";
import { LinesTable, PlantsTable, SubstationsTable } from "@/features/tables/AssetTables";
import { LoadFlowPage } from "@/features/simulation/LoadFlowPage";
import { SingleLinePage } from "@/features/sld/SingleLinePage";
import { ContingencyPage } from "@/features/studies/ContingencyPage";
import { FaultPage } from "@/features/studies/FaultPage";
import { DistributionPage } from "@/features/distribution/DistributionPage";
import { FrequencyPage } from "@/features/dynamics/FrequencyPage";
import { DocsPage } from "@/features/docs/DocsPage";
import { LabPage } from "@/features/lab/LabPage";
import { OverviewPage } from "@/features/scada/OverviewPage";
import { InterconnectionsPage } from "@/features/dynamics/InterconnectionsPage";

const rootRoute = createRootRoute({ component: Layout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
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

const contingencyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/contingency", component: ContingencyPage });

const faultRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/short-circuit",
  validateSearch: (s: Record<string, unknown>): { bus?: string } => (typeof s.bus === "string" && s.bus ? { bus: s.bus } : {}),
  component: FaultPage,
});

const aboutRoute = createRoute({ getParentRoute: () => rootRoute, path: "/about", component: AboutPage });

const distributionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/distribution",
  validateSearch: (s: Record<string, unknown>): { region?: string } =>
    typeof s.region === "string" && s.region ? { region: s.region } : {},
  component: DistributionPage,
});

const frequencyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/frequency", component: FrequencyPage });
const interconnectionsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/interconnections", component: InterconnectionsPage });

const overviewRoute = createRoute({ getParentRoute: () => rootRoute, path: "/overview", component: OverviewPage });

const labRoute = createRoute({ getParentRoute: () => rootRoute, path: "/lab", component: LabPage });

const docsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/docs", component: DocsPage });

const routeTree = rootRoute.addChildren([
  indexRoute,
  docsRoute,
  labRoute,
  overviewRoute,
  mapRoute,
  substationsRoute,
  linesRoute,
  plantsRoute,
  loadFlowRoute,
  singleLineRoute,
  contingencyRoute,
  faultRoute,
  aboutRoute,
  distributionRoute,
  frequencyRoute,
  interconnectionsRoute,
]);

// Hash history keeps deep links working on any static host (GitHub Pages, Netlify, …).
export const router = createRouter({ routeTree, history: createHashHistory() });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
