import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { setWorkerUrl } from "maplibre-gl";
// MapLibre 6 resolves its worker at runtime; hand Vite the file so it is copied into the build.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { router } from "./app/router";
import "./index.css";

setWorkerUrl(maplibreWorkerUrl);

// The router uses hash URLs (/#/overview). If someone opens or refreshes a plain path such as /overview
// (the host serves index.html for it), move that path into the hash so the right page opens.
{
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { pathname, search, hash } = window.location;
  const path = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  if (path && path !== "/" && path !== "/index.html" && !hash) {
    window.history.replaceState(null, "", `${base}/#${path}${search}`);
  }
}

// Offline support for the installed app. Production only, so the dev server never serves stale bundles.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}

const queryClient = new QueryClient();

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
