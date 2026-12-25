import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error guion sin tipos
import { huella, separarHoja } from "./scripts/lib/separar-selectores.mjs";
import tailwindcss from "@tailwindcss/vite";
import identityManifest from "./identity.json";
import securityHeaders from "./worker/security-headers.json";

declare const process: { env: Record<string, string | undefined> };
const port = Number(process.env.PORT) || 4173;
export const DEFAULT_SYNC_ORIGIN = "https://flowtracker-private.flowtracker-gonzalo.workers.dev";

export function configuredSyncOrigin(rawOrigin?: string): string {
  const rawSyncOrigin = rawOrigin?.trim() || DEFAULT_SYNC_ORIGIN;
  let url: URL;
  try {
    url = new URL(rawSyncOrigin);
  } catch {
    throw new Error("FLOWTRACKER_SYNC_ORIGIN debe ser un origen URL válido.");
  }
  const localHttp = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if (url.protocol !== "https:" && !localHttp) {
    throw new Error("FLOWTRACKER_SYNC_ORIGIN debe usar HTTPS; solo localhost puede usar HTTP.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("FLOWTRACKER_SYNC_ORIGIN debe contener solo el origen, sin credenciales, ruta, query ni fragmento.");
  }
  return url.origin;
}

const syncOrigin = configuredSyncOrigin(process.env.FLOWTRACKER_SYNC_ORIGIN);

/* `dist/_headers`: los encabezados de seguridad del Worker, puestos por
   Cloudflare en cada archivo estático. El Worker sólo corre primero en
   `/api/sync/*`, así que index.html, el JS y el CSS se servían sin ellos
   —sin `frame-ancestors`, la app publicada se podía meter en un iframe—. La
   lista es la misma que usa el Worker (worker/security-headers.json); la app
   de escritorio ignora este archivo. */
export function cloudflareHeadersFile(source: Record<string, string | string[]> = securityHeaders): string {
  const lines = Object.entries(source).map(([name, value]) => `  ${name}: ${Array.isArray(value) ? value.join("; ") : value}`);
  return ["/*", ...lines, ""].join("\n");
}

/* Revisar con la cuenta real desde el servidor local (Gonzalo, 2026-09-23:
   «todo eso lo podemos revisar en mi cuenta, pero no me deja»). Vite sirve la
   página pero no la API, así que entrar respondía «No se pudo contactar con
   el servidor». Con `FLOWTRACKER_API_PROXY=1` (`npm run dev:cuenta`) las
   peticiones a `/api` van al relay publicado como si fueran de su mismo
   origen. Apagado por defecto: los gates siembran una sesión falsa a
   propósito, y contra el relay real los echaría a la puerta. */
const apiProxy = process.env.FLOWTRACKER_API_PROXY === "1"
  ? {
      "/api": {
        target: syncOrigin,
        changeOrigin: true,
        secure: true,
        configure: (proxy: { on: (event: "proxyReq", listener: (request: { setHeader: (name: string, value: string) => void }) => void) => void }) => {
          proxy.on("proxyReq", (request) => request.setHeader("origin", syncOrigin));
        }
      }
    }
  : undefined;

export default defineConfig({
  /* Las partes de UI SDK que usa el kit de vidrio (src/vendor/liquid-glass),
     preparadas de una vez: si Vite las descubre a mitad de visita, rehace sus
     dependencias y la página queda con dos copias de React. */
  optimizeDeps: {
    include: [
      "@ui-sdk/react/accordion",
      "@ui-sdk/react/alert-dialog",
      "@ui-sdk/react/button",
      "@ui-sdk/react/carousel",
      "@ui-sdk/react/checkbox",
      "@ui-sdk/react/command",
      "@ui-sdk/react/date-input",
      "@ui-sdk/react/dialog",
      "@ui-sdk/react/field",
      "@ui-sdk/react/input",
      "@ui-sdk/react/menu",
      "@ui-sdk/react/popover",
      "@ui-sdk/react/segmented-control",
      "@ui-sdk/react/select",
      "@ui-sdk/react/slider",
      "@ui-sdk/react/switch",
      "@ui-sdk/react/time-input",
      "@ui-sdk/react/toast",
      "@ui-sdk/react/toolbar"
    ]
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "flowtracker-exact-sync-csp",
      transformIndexHtml(html) {
        if (!syncOrigin) return html;
        const directive = "connect-src 'self'";
        if (!html.includes(directive)) throw new Error("No se encontró la directiva connect-src de FlowTracker.");
        return html.replace(directive, `${directive} ${syncOrigin}`);
      }
    },
    {
      name: "flowtracker-separar-selectores",
      apply: "build",
      enforce: "post",
      generateBundle(_, archivos) {
        for (const archivo of Object.values(archivos)) if (archivo.type === "asset" && archivo.fileName.endsWith(".css")) archivo.source = separarHoja(String(archivo.source));
      }
    },
    {
      name: "flowtracker-cloudflare-headers",
      apply: "build",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "_headers", source: cloudflareHeadersFile() });
      }
    }
  ],
  define: {
    __FLOWTRACKER_IDENTITY_VERSION__: JSON.stringify(identityManifest.identity.version),
    __FLOWTRACKER_IDENTITY_HASH__: JSON.stringify(identityManifest.identity.manifest_hash),
    __FLOWTRACKER_SYNC_ORIGIN__: JSON.stringify(syncOrigin)
  },
  // `out/` holds the packaged desktop builds — 297 MB with a whole Chromium inside.
  // Vite's dev server watches the project root, so it was walking all of it and
  // startup went from 124 ms to 9 s. It is already git-ignored; this keeps the
  // watcher out of it so the folder can live where its owner wants it.
  server: { host: "127.0.0.1", port, watch: { ignored: ["**/out/**"] }, ...(apiProxy ? { proxy: apiProxy } : {}) },
  preview: { host: "127.0.0.1", port, ...(apiProxy ? { proxy: apiProxy } : {}) },
  /* El CSS se minifica con lightningcss y objetivos EXPLÍCITOS. Sin objetivos, el
     optimizador por defecto colapsaba la receta de material a sólo
     `-webkit-backdrop-filter`, que el Chromium actual ignora al exponer el estilo
     computado estándar; por eso esto estaba apagado y el CSS viajaba sin
     minificar (558 kB). Con objetivos que incluyen Safari 16 se conservan las dos
     formas —con y sin prefijo—, y el archivo baja casi a la mitad. */
  css: {
    lightningcss: {
      // Versiones codificadas como major << 16 (formato de lightningcss).
      targets: { chrome: 111 << 16, edge: 111 << 16, firefox: 115 << 16, safari: 16 << 16, ios_saf: 16 << 16 }
    }
  },
  build: {
    cssMinify: "lightningcss",
    /* El nombre de cada hoja sale de su contenido antes de separar los selectores, y
       los navegadores la guardan un año. Con la huella del separador, cambiarlo
       también cambia el nombre. */
    rolldownOptions: { output: { assetFileNames: (hoja) => `assets/[name]-[hash]${hoja.names.some((nombre) => nombre.endsWith(".css")) ? `-${huella}` : ""}[extname]` } }
  }
});
