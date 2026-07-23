// FlowTracker application Worker. Sync routes store only opaque E2E-encrypted
// envelopes in D1; all other routes preserve the existing static SPA behavior.
import { D1RelayStore } from "./relay/d1-store.js";
import { handleSyncRequest, isSyncPath } from "./relay/protocol.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (isSyncPath(url.pathname)) {
      if (!env.SYNC_DB) {
        return new Response(JSON.stringify({ error: { code: "relay-not-configured", message: "El relay no está configurado." } }), {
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
      return handleSyncRequest(request, env, new D1RelayStore(database));
    }

    const response = await env.ASSETS.fetch(request);
    const acceptsHtml = request.headers.get("accept")?.includes("text/html");

    if (response.status !== 404 || !acceptsHtml) return response;

    return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
  }
};
