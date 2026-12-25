/* El nombre sigue la versión de la app (`package.json`): subirla desaloja el
   shell viejo. Una prueba (`sw-version.test.ts`) cuida que no se desalineen. */
const CACHE = "flowtracker-shell-3.59.0-v1";
/* Sin «/index.html»: la página la pone `prepararCopia`, al final. */
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/apertura.js",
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

/* Los archivos de `/assets/` llevan su huella en el nombre: lo que la página
   acaba de bajar se reutiliza sin preguntar por cada uno. Al reparar una copia
   se pide todo otra vez. */
async function cacheCompiledGraph(cache, seedPaths, desdeCero) {
  const pending = [...seedPaths];
  const visited = new Set();
  while (pending.length) {
    const path = pending.shift();
    if (!path || visited.has(path)) continue;
    visited.add(path);
    let response = desdeCero ? undefined : await fetch(path, { cache: "force-cache" });
    if (!response?.ok) response = await fetch(path, { cache: "reload" });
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

/* La copia completa de la versión publicada. La página entra AL FINAL: mientras
   no esté, la copia no se usa, así que nunca se abre una versión a medias. */
async function prepararCopia({ desdeCero = false } = {}) {
  const cache = await caches.open(CACHE);
  const indexResponse = await sinRedireccion(await fetch("/", { cache: "reload" }));
  if (!indexResponse.ok) throw new Error("No se pudo preparar FlowTracker para uso sin conexión.");
  const html = await indexResponse.clone().text();
  const compiledAssets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], self.location.origin))
    .filter((url) => url.origin === self.location.origin && url.pathname.startsWith("/assets/"))
    .map((url) => url.pathname);
  await Promise.all(SHELL.map(async (path) => {
    const response = await sinRedireccion(await fetch(path, { cache: "reload" }));
    if (!response.ok) throw new Error(`No se pudo preparar ${path} para uso sin conexión.`);
    await cache.put(path, response);
  }));
  await cacheCompiledGraph(cache, compiledAssets, desdeCero);
  await cache.put("/index.html", indexResponse);
}

/* Si a la copia le falta algo (el aparato liberó espacio), se vuelve a bajar
   entera. De a una: varios archivos pueden faltar a la vez. */
let reparacion = null;
function repararCopia() {
  reparacion ??= prepararCopia({ desdeCero: true }).catch(() => {}).finally(() => { reparacion = null; });
  return reparacion;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    try {
      await prepararCopia();
    } catch (error) {
      // Una descarga cortada no deja una copia a medias: se intenta en la próxima apertura.
      if (!(await (await caches.open(CACHE)).match("/index.html"))) await caches.delete(CACHE);
      throw error;
    }
    await self.skipWaiting();
  })());
});

/* Se conserva también la copia anterior: la página que está abierta sigue
   siendo de esa versión y pide sus archivos hasta que se recarga. */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => keys.filter((key) => key.startsWith("flowtracker-shell-") && key !== CACHE))
      .then((anteriores) => Promise.all(anteriores.slice(0, -1).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

/* Primero la copia de ESTA versión; `caches.match` a secas empieza por la más
   antigua y devolvería el `/apertura.js` o el manifest de la anterior. */
const guardado = async (request) =>
  (await (await caches.open(CACHE)).match(request, { ignoreVary: true })) || caches.match(request, { ignoreVary: true });

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/sync/")) return;

  if (request.mode === "navigate") {
    /* La app abre SIEMPRE desde la copia completa, sin preguntar a la red: con
       señal débil la red tardaba, o entregaba la página nueva y se cortaba
       antes de sus archivos, y la app se quedaba en el logo. La versión nueva
       se baja por detrás y entra cuando está entera (src/lib/appVersion.ts).
       Un SVG o el manifest abiertos en una pestaña también son navegaciones:
       esos van a la red. */
    const esLaApp = url.pathname === "/" || url.pathname === "/index.html";
    event.respondWith((async () => {
      const copia = async () => sinRedireccion(await (await caches.open(CACHE)).match("/index.html"));
      if (esLaApp) {
        const pagina = await copia();
        if (pagina) return pagina;
        event.waitUntil(repararCopia());
      }
      try {
        return await fetch(request);
      } catch {
        return (await copia()) || (await sinRedireccion(await caches.match("/index.html"))) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await guardado(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.status === 404 && url.pathname.startsWith("/assets/")) event.waitUntil(repararCopia());
    return response;
  })());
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

/* Avisos que manda el servidor (ADR-0015). Siempre se muestra algo: si no, el
   iPhone retira el permiso. */
self.addEventListener("push", (event) => {
  let aviso = {};
  try { aviso = event.data.json().notification || {}; } catch { /* llegó sin texto legible */ }
  event.waitUntil(self.registration.showNotification(aviso.title || "FlowTracker", {
    body: aviso.body || "Hay un aviso por revisar.", tag: aviso.tag, lang: "es-PE", icon: "/icons/ft-192.png", data: { url: aviso.navigate || "/" }
  }));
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
