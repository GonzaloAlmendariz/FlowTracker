/* Y6 · El código de recuperación se mostraba, pero el sobre que abre vivía
 * SÓLO en el aparato: perder el aparato era perder el sobre, y el código ya
 * no abría nada (docs/sync/02-recuperacion.md, pasos 3 y 4). El relay guarda
 * ahora el sobre, que va cifrado con el código y no lo puede abrir, bajo un
 * `lookupId` que es un hash del código: sólo quien tiene el código lo pide. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { D1RelayStore } from "../d1-store.js";
import { handleSyncRequest } from "../protocol.js";
import { capabilityHash } from "../util.js";

const origin = "https://flowtracker.example";
const env = { SYNC_PROVISIONING_SECRET: "provision-secret-which-is-not-a-capability", SYNC_ALLOWED_ORIGINS: origin };
const workspaceId = "workspace_1234567890";
const readToken = "read_" + "r".repeat(43);
const writeToken = "write_" + "w".repeat(43);
const adminToken = "admin_" + "a".repeat(43);
const lookupId = "L".repeat(43);
const vault = "sobre-opaco." + "x".repeat(200);

const request = (path, init = {}) => new Request(`${origin}/api/sync/v1${path}`, {
  ...init,
  headers: { Origin: origin, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }
});
const pedir = async (store, req) => { const r = await handleSyncRequest(req, env, store); return { status: r.status, body: r.status === 204 ? null : await r.json() }; };

class SqliteD1 {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    const carpeta = new URL("../../migrations/", import.meta.url);
    for (const f of readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort()) this.database.exec(readFileSync(new URL(f, carpeta), "utf8"));
  }
  prepare(sql) {
    const db = this.database;
    return { args: [], bind(...a) { this.args = a; return this; },
      async first() { return db.prepare(sql).get(...this.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...this.args) }; },
      async run() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; } };
  }
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; }
}

async function provision(store) {
  const r = await pedir(store, request("/workspaces", {
    method: "POST",
    headers: { "X-FlowTracker-Provisioning": env.SYNC_PROVISIONING_SECRET },
    body: JSON.stringify({ workspaceId, readTokenHash: await capabilityHash(readToken), writeTokenHash: await capabilityHash(writeToken), adminTokenHash: await capabilityHash(adminToken), currentKeyVersion: 1 })
  }));
  expect(r.status).toBe(201);
}
const depositar = (store, token, body = { lookupId, vault }) => pedir(store, request(`/workspaces/${workspaceId}/recovery`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));

for (const [nombre, crear] of [["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new SqliteD1())]]) {
  describe(`el sobre de recuperación vive también en el relay (${nombre})`, () => {
    it("se deposita con la capability de administración y se recupera con el lookupId", async () => {
      const store = crear();
      await provision(store);
      expect((await depositar(store, adminToken)).status).toBe(204);
      const r = await pedir(store, request(`/recovery/${lookupId}`));
      expect(r).toEqual({ status: 200, body: { workspaceId, vault } });
    });

    it("con la capability de escritura o lectura no se puede depositar", async () => {
      const store = crear();
      await provision(store);
      expect((await depositar(store, writeToken)).status).toBe(401);
      expect((await depositar(store, readToken)).status).toBe(401);
      expect((await pedir(store, request(`/recovery/${lookupId}`))).status).toBe(404);
    });

    it("un lookupId que no existe no dice nada, y uno mal formado tampoco", async () => {
      const store = crear();
      await provision(store);
      await depositar(store, adminToken);
      expect((await pedir(store, request(`/recovery/${"M".repeat(43)}`))).status).toBe(404);
      expect((await pedir(store, request("/recovery/corto"))).status).toBe(404);
    });

    it("un sobre desmedido se rechaza", async () => {
      const store = crear();
      await provision(store);
      expect((await depositar(store, adminToken, { lookupId, vault: "x".repeat(70 * 1024) })).status).toBe(413);
    });

    it("volver a depositar reemplaza; borrar el espacio borra el sobre", async () => {
      const store = crear();
      await provision(store);
      await depositar(store, adminToken);
      await depositar(store, adminToken, { lookupId, vault: "otro-sobre" });
      expect((await pedir(store, request(`/recovery/${lookupId}`))).body.vault).toBe("otro-sobre");
      await pedir(store, request(`/workspaces/${workspaceId}`, { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } }));
      expect((await pedir(store, request(`/recovery/${lookupId}`))).status).toBe(404);
    });
  });
}
