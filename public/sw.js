/* El nombre sigue la versión de la app (`package.json`): subirla desaloja el
   shell viejo. Una prueba (`sw-version.test.ts`) cuida que no se desalineen. */
const CACHE = "flowtracker-shell-3.20.1-v1";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/generated/flowtracker-mark.svg",
  "/generated/ft-mark.svg",
  "/icons/ft-192.png",
  "/icons/ft-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/ft-maskable-512.png"
];

/* Safari no abre una navegación servida con una respuesta que vino de una
   redirección («Response served by service worker has redirections»), y
   Cloudflare responde `/index.html` con un 307 hacia `/`. La copia sin
   conexión se guardaba así y, con la red lenta, la app no abría. Lo que se
   guarda o se entrega como página sale siempre sin rastro de redirección. */
async function sinRedireccion(response) {
  if (!response || !response.redirected) return response;
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers });
}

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
    /* Un `import("./ErrorBoundary-abc.js")` sin dependencias no lleva la ruta
       `assets/…` en ningún lado: sólo el nombre relativo al propio chunk. Sin esto
       ese archivo no se guardaba, y `main.tsx` lo espera antes de montar: la
       primera apertura sin conexión se quedaba en blanco. */
    for (const match of source.matchAll(/["'`]\.\/([A-Za-z0-9._-]+\.(?:js|css))["'`]/g)) {
      const dependencyPath = new URL(match[1], `${self.location.origin}${path}`).pathname;
      if (!visited.has(dependencyPath)) pending.push(dependencyPath);
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const indexResponse = await sinRedireccion(await fetch("/", { cache: "reload" }));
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
    /* Red primero, pero no sin límite: con señal débil, a los 3 s se abre la
       copia guardada (si la hay) y la red sigue en segundo plano para dejar
       la próxima al día. Y sólo una PÁGINA se guarda como la app: un SVG o el
       manifest abiertos en una pestaña también son navegaciones. */
    const desdeLaRed = fetch(request).then((response) => {
      const esPagina = (response.headers.get("content-type") || "").includes("text/html");
      if (response.ok && esPagina) void caches.open(CACHE).then((cache) => cache.put("/index.html", response.clone()));
      return response;
    });
    const guardada = async () => sinRedireccion(await caches.match("/index.html"));
    event.respondWith(new Promise((resolve) => {
      let resuelto = false;
      const entregar = (response) => { if (!resuelto && response) { resuelto = true; resolve(response); } };
      const espera = setTimeout(async () => { entregar(await guardada()); }, 3000);
      desdeLaRed
        .then((response) => { clearTimeout(espera); entregar(response); })
        .catch(async () => { clearTimeout(espera); entregar((await guardada()) || Response.error()); });
    }));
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

/* Avisos (src/lib/reminders.ts): la app deja la agenda en IndexedDB y aquí se
   entrega lo que ya toca, también con la app cerrada donde el navegador ofrece
   Periodic Background Sync. Lo ya mostrado no se repite. */
const REMINDER_DB = "flowtracker-reminders";
const openReminderDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(REMINDER_DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("kv");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const reminderGet = (db, key) => new Promise((resolve, reject) => {
  const request = db.transaction("kv", "readonly").objectStore("kv").get(key);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const reminderPut = (db, key, value) => new Promise((resolve, reject) => {
  const request = db.transaction("kv", "readwrite").objectStore("kv").put(value, key);
  request.onsuccess = () => resolve();
  request.onerror = () => reject(request.error);
});
const limaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

async function deliverReminders() {
  const db = await openReminderDB();
  const agenda = (await reminderGet(db, "agenda")) || [];
  const shown = new Set((await reminderGet(db, "shown")) || []);
  const today = limaToday();
  for (const reminder of agenda) {
    if (reminder.date > today || shown.has(reminder.id)) continue;
    await self.registration.showNotification(reminder.title, { body: reminder.body, tag: reminder.id, icon: "/icons/ft-192.png", data: { url: "/#inicio/resumen" } });
    shown.add(reminder.id);
  }
  await reminderPut(db, "shown", [...shown].slice(-200));
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "flowtracker-reminders") event.waitUntil(deliverReminders().catch(() => {}));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (open) { await open.focus(); if ("navigate" in open) await open.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url);
  })());
});
