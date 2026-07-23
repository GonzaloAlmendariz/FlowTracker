const CACHE = "flowtracker-shell-2.3.1-v1";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/generated/flowtracker-mark.svg",
  "/generated/ft-mark.svg",
  "/icons/ft-192.png",
  "/icons/ft-512.png"
];

async function cacheCompiledGraph(cache, seedPaths) {
  const pending = [...seedPaths];
  const visited = new Set();
  while (pending.length) {
    const path = pending.shift();
    if (!path || visited.has(path)) continue;
    visited.add(path);
    const response = await fetch(path, { cache: "reload" });
    if (!response.ok) throw new Error(`No se pudo preparar ${path} para uso sin conexión.`);
    await cache.put(path, response.clone());
    if (!path.endsWith(".js") && !path.endsWith(".css")) continue;
    const source = await response.text();
    for (const match of source.matchAll(/\/?assets\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|png|svg)/g)) {
      const dependencyPath = new URL(match[0], `${self.location.origin}/`).pathname;
      if (!visited.has(dependencyPath)) pending.push(dependencyPath);
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const indexResponse = await fetch("/index.html", { cache: "reload" });
    if (!indexResponse.ok) throw new Error("No se pudo preparar FlowTracker para uso sin conexión.");
    const html = await indexResponse.clone().text();
    const compiledAssets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => new URL(match[1], self.location.origin))
      .filter((url) => url.origin === self.location.origin && url.pathname.startsWith("/assets/"))
      .map((url) => url.pathname);
    await cache.put("/index.html", indexResponse);
    await cache.addAll([...new Set(SHELL.filter((path) => path !== "/index.html"))]);
    await cacheCompiledGraph(cache, compiledAssets);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("flowtracker-shell-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/sync/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) void caches.open(CACHE).then((cache) => cache.put("/index.html", response.clone()));
          return response;
        })
        .catch(async () => (await caches.match("/index.html")) || Response.error())
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok && ["script", "style", "font", "image"].includes(request.destination)) {
        void caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
      }
      return response;
    }))
  );
});
