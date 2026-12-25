// FlowTracker application Worker. Sync routes store only opaque E2E-encrypted
// envelopes in D1; all other routes preserve the existing static SPA behavior.
import { CRON_DE_AVISOS, avisarPagosDelDia } from "./relay/avisos.js";
import { D1RelayStore } from "./relay/d1-store.js";
import { handleSyncRequest, isSyncPath } from "./relay/protocol.js";
import securityHeaderSource from "./security-headers.json";

/* Encabezados de seguridad de lo que sirve el Worker (la app publicada).
 *
 * El `<meta>` CSP de index.html no puede decir `frame-ancestors`: sin este
 * encabezado cualquier sitio podía meter FlowTracker en un iframe y engañar un
 * clic (clickjacking). Y el `<meta>` sigue permitiendo `http://127.0.0.1:*`
 * porque la app de escritorio y el desarrollo hablan con un relay local; en la
 * web publicada eso sobra. El navegador aplica AMBAS políticas —la del meta y la
 * de este encabezado—, así que aquí se cierra lo que la web no necesita sin
 * tocar el build que comparte con Electron.
 *
 * La lista vive en security-headers.json porque la usan dos: este Worker, para
 * lo que responde él (el respaldo a index.html de la SPA), y el build, que la
 * escribe en `dist/_headers` para que Cloudflare la ponga en cada archivo
 * estático, que se sirve sin pasar por aquí. */
export const SECURITY_HEADERS = Object.fromEntries(
  Object.entries(securityHeaderSource).map(([name, value]) => [name, Array.isArray(value) ? value.join("; ") : value])
);

const withSecurityHeaders = (response) => {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) secured.headers.set(name, value);
  return secured;
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (isSyncPath(url.pathname)) {
      if (!env.SYNC_DB) {
        return new Response(JSON.stringify({ error: { code: "relay-not-configured", message: "El servidor de sincronización no está configurado." } }), {
          status: 503,
          headers: { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8", "X-FlowTracker-Sync-Protocol": "1" }
        });
      }
      // Pairing is a hand-off between two independent clients. Start every
      // protocol request from the primary so a newly paired phone cannot read
      // a lagging replica before the laptop's initial encrypted snapshot.
      const database = typeof env.SYNC_DB.withSession === "function"
        ? env.SYNC_DB.withSession("first-primary")
        : env.SYNC_DB;
      return handleSyncRequest(request, env, new D1RelayStore(database), ctx);
    }

    const response = await env.ASSETS.fetch(request);
    const acceptsHtml = request.headers.get("accept")?.includes("text/html");

    if (response.status !== 404 || !acceptsHtml) return withSecurityHeaders(response);

    return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request)));
  },

  /* Dos tareas diarias (`triggers.crons` en wrangler.jsonc). A las 9:00 a. m. de
     Lima, el aviso de los pagos por vencer. De madrugada, la limpieza: sesiones,
     enlaces y códigos vencidos, y cuentas que nadie confirmó en una semana. */
  async scheduled(event, env, ctx) {
    if (!env.SYNC_DB) return;
    const almacen = new D1RelayStore(env.SYNC_DB);
    const ahora = event.scheduledTime ?? Date.now();
    if (event.cron === CRON_DE_AVISOS) { ctx.waitUntil(avisarPagosDelDia(almacen, ahora)); return; }
    // Por separado: que falle una no puede dejar a la otra sin correr.
    ctx.waitUntil(almacen.purgeExpired(ahora));
    ctx.waitUntil(almacen.purgeCopies(ahora));
  }
};
