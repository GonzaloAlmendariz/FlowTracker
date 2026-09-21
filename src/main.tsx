import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./generated/tokens.css";
import "./styles.css";
import { hydrateFromDexie } from "./data/dexie";
import { captureResetToken } from "./account/session";

/* LO PRIMERO, antes de cualquier espera: el enlace del correo apunta a
   `#cuenta/nueva-clave/<código>`, que no es una ruta de la app. Si se recoge
   después de un `await`, el enrutador ya normalizó el hash a su destino por
   defecto y el código se perdió sin decir nada. */
captureResetToken();

// Recover/seed localStorage from the durable Dexie mirror before the store reads it,
// then mount. If IndexedDB is unavailable the app still boots on localStorage alone.
async function boot() {
  await hydrateFromDexie();
  const { Root } = await import("./Root");
  const { ErrorBoundary } = await import("./components/ErrorBoundary");
  /* La cuenta se pone al día en segundo plano. No se espera: quién entra ya
     está decidido por la sesión guardada, que es una lectura local, y el
     producto tiene que abrir sin red (ADR-0010). */
  void import("./account/controller").then(({ account }) => account.boot()).catch(() => {});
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

void boot();

// Installation is optional: the same capture surface works in a normal browser tab.
// The worker keeps the shell available after the first successful visit; financial
// writes remain in IndexedDB/outbox and never use the HTTP cache.
if ("serviceWorker" in navigator && (window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* Offline shell is progressive enhancement; local capture still persists. */
    });
  });
}
