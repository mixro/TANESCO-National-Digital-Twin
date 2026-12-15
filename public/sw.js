/*
 * Service worker: makes the installed app open offline and load fast.
 *  - Page loads: network first, so a new deploy shows up straight away; the cached shell is the offline fallback.
 *  - /assets/* (content-hashed bundles): cache first, they never change.
 *  - Data, icons and other same-origin files: served from cache and refreshed in the background.
 *  - Other hosts (map tiles, fonts) pass through untouched.
 * Bump VERSION to drop every old cache.
 */
const VERSION = "v2";
const MATCH = { ignoreVary: true }; // hosts add "Vary: Origin", which would stop module scripts matching their cached copy
const SHELL = `shell-${VERSION}`;
const RUNTIME = `runtime-${VERSION}`;
const scope = new URL(self.registration.scope);
const INDEX = new URL("index.html", scope).href;

// Grid data the pages need on first open; anything else is cached the first time it is used.
const DATA = ["assets.json", "sources.json", "substations.geojson", "lines.geojson", "plants.geojson", "nodes.geojson", "regions.geojson"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      const runtime = await caches.open(RUNTIME);
      const res = await fetch(INDEX, { cache: "no-cache" });
      const html = await res.clone().text();
      await shell.put(INDEX, res);
      // The entry bundle and stylesheet named in index.html, so the app opens offline after the first visit.
      const bundles = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], scope).href);
      // Web workers (load flow, studies, map) are referenced from inside the entry bundle, so scan it for them.
      for (const js of bundles.filter((u) => u.endsWith(".js"))) {
        const code = await fetch(js).then((r) => r.text()).catch(() => "");
        for (const m of code.matchAll(/[\w-]+-[\w-]{8}\.m?js/g)) bundles.push(new URL(m[0], js).href);
      }
      const extra = ["site.webmanifest", "apple-touch-icon.png?v=2", "icons/icon-192.png?v=2", "icons/icon-512.png?v=2", "icons/favicon-32.png?v=2", ...DATA.map((d) => `data/${d}`)].map((u) => new URL(u, scope).href);
      // One missing file must not stop the install, so add them one by one.
      await Promise.all([...bundles, ...extra].map((u) => runtime.add(u).catch(() => {})));
    })(),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put(INDEX, res.clone()));
          return res;
        })
        .catch(() => caches.match(INDEX, MATCH)),
    );
    return;
  }

  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      caches.match(req, MATCH).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(RUNTIME).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(req, MATCH).then((hit) => {
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) caches.open(RUNTIME).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => hit);
      if (hit) event.waitUntil(fresh);
      return hit || fresh;
    }),
  );
});
