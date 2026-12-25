import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./generated/tokens.css";
import "./styles.css";
import { hydrateFromDexie } from "./data/dexie";
import { captureResetToken, loadSession } from "./account/session";
import { cargarRaiz } from "./bootRoot";
import { vigilarVersion } from "./lib/appVersion";
import { bootMaterial } from "./lib/material";
import { prepararRaiz } from "./lib/raiz";
import { VISTA_PREVIA, sembrarSesionDeVistaPrevia } from "./lib/preview";

/* LO PRIMERO, antes de cualquier espera: el enlace del correo apunta a
   `#cuenta/nueva-clave/<código>`, que no es una ruta de la app. Si se recoge
   después de un `await`, el enrutador ya normalizó el hash a su destino por
   defecto y el código se perdió sin decir nada. */
captureResetToken();

/* El material del laboratorio de vidrio se pone en <html> antes de pintar,
   para que la primera vista ya salga con el que eligió este aparato. */
bootMaterial();
prepararRaiz();

/* Vista previa: entra sin cuenta (ver lib/preview.ts). */
if (VISTA_PREVIA) sembrarSesionDeVistaPrevia();

/* Tras publicar una versión nueva, una página que seguía abierta pide los
   trozos de la vieja (sus nombres llevan el hash) y ya no existen: «No se pudo
   dibujar la pantalla» sin motivo. Vite avisa con `vite:preloadError`; se
   recarga UNA vez para traer la versión nueva (la marca evita un bucle si el
   fallo fuera otro). */
window.addEventListener("vite:preloadError", (event) => {
  const MARCA = "flowtracker.recarga-por-version";
  if (sessionStorage.getItem(MARCA) === "1") return;
  sessionStorage.setItem(MARCA, "1");
  event.preventDefault();
  location.reload();
});
window.addEventListener("load", () => { setTimeout(() => sessionStorage.removeItem("flowtracker.recarga-por-version"), 10_000); });

// Recover/seed localStorage from the durable Dexie mirror before the store reads it,
// then mount. If IndexedDB is unavailable the app still boots on localStorage alone.
async function boot() {
  await hydrateFromDexie();
  /* La vista previa abre con la demo completa la primera vez: es para mirar
     cómo queda la interfaz con datos de verdad, no para empezar de cero. */
  if (VISTA_PREVIA) {
    const { store } = await import("./state/useStore");
    /* Sólo en la PRIMERA visita: un perfil vacío a propósito (para probar el
       primer uso) no se vuelve a llenar al recargar. */
    const MARCA = "flowtracker.vista-previa.sembrada";
    let sembrada = false;
    try { sembrada = localStorage.getItem(MARCA) === "1"; } catch { /* sin almacenamiento: se siembra */ }
    if (!sembrada && store.getSnapshot().document.movements.length === 0) store.loadDemoData();
    try { localStorage.setItem(MARCA, "1"); } catch { /* sin almacenamiento */ }
  }
  const { ErrorBoundary } = await import("./components/ErrorBoundary");
  // Si construir el store falla, el error se muestra con la salida de respaldo (E5).
  const Root = await cargarRaiz(() => import("./Root"));
  /* La cuenta se pone al día en segundo plano. No se espera: quién entra ya
     está decidido por la sesión guardada, que es una lectura local, y el
     producto tiene que abrir sin red (ADR-0010). */
  void import("./account/controller").then(({ account }) => (VISTA_PREVIA ? account.vistaPrevia() : account.boot())).catch(() => {});
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {/* Un render que lanza desmonta el árbol entero, así que sin esto un solo
          dato a medio escribir deja TODAS las rutas en blanco y sin salida. */}
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </StrictMode>
  );
}

const abierta = boot();

// Installation is optional: the same capture surface works in a normal browser tab.
// The worker keeps the shell available after the first successful visit; financial
// writes remain in IndexedDB/outbox and never use the HTTP cache.
if (!VISTA_PREVIA) vigilarVersion();

/* La vista previa no instala el service worker: cambia con cada empuje a la
   rama, y una copia guardada enseñaría la versión anterior. */
if (!VISTA_PREVIA && "serviceWorker" in navigator && (window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  /* La copia sin conexión baja la app entera. Empezaba con `load`, cuando
     todavía faltaba la mitad de lo que dibuja la primera pantalla, y con señal
     lenta le quitaba la línea: espera a que la pantalla que toca haya llegado. */
  void abierta.catch(() => {})
    .then(() => (loadSession() ? import("./App").then(() => {}, () => {}) : undefined))
    .then(() => navigator.serviceWorker.register("/sw.js", { scope: "/" }))
    .catch(() => {
      /* Offline shell is progressive enhancement; local capture still persists. */
    });
}
