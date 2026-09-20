import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./generated/tokens.css";
import "./styles.css";
import { hydrateFromDexie } from "./data/dexie";

// Recover/seed localStorage from the durable Dexie mirror before the store reads it,
// then mount. If IndexedDB is unavailable the app still boots on localStorage alone.
async function boot() {
  await hydrateFromDexie();
  const { default: App } = await import("./App");
  const { ErrorBoundary } = await import("./components/ErrorBoundary");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {/* Un render que lanza desmonta el árbol entero, así que sin esto un solo
          dato a medio escribir deja TODAS las rutas en blanco y sin salida. */}
      <ErrorBoundary>
        <App />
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
