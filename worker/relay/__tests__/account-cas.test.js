/* Y4 · `putDocument` guardaba siempre: el comentario decía «se guarda si es
 * más nuevo» y se probó que `updatedAt: 1` pisaba a `updatedAt: 9999`. Dos
 * aparatos que suben casi a la vez se borraban lo del otro sin aviso.
 * Ahora: con `baseRevision`, sólo se escribe si nadie escribió desde esa
 * revisión; sin ella (cliente viejo), sólo si no es más viejo que lo guardado.
 * Se prueba sobre el relay en memoria y sobre SQLite de verdad. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { D1RelayStore } from "../d1-store.js";
import { handleSyncRequest } from "../protocol.js";

const origin = "https://flowtracker.example";
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };
const post = (path, body, token) => new Request(`${origin}/api/sync/v1${path}`, {
  method: "POST", body: JSON.stringify(body),
  headers: { Origin: origin, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
});
const get = (path, token) => new Request(`${origin}/api/sync/v1${path}`, { headers: { Origin: origin, Authorization: `Bearer ${token}` } });
const pedir = async (store, request) => { const r = await handleSyncRequest(request, env, store); return { status: r.status, body: await r.json() }; };
const alta = async (store) => {
  const creada = await pedir(store, post("/accounts/register", { email: "g@ejemplo.pe", password: "una-clave-larga" }));
  return (await pedir(store, post("/accounts/verify", { email: "g@ejemplo.pe", code: creada.body.devCode }))).body.token;
};
const doc = (updatedAt, marca, baseRevision) => ({ profileId: "p1", document: { profileId: "p1", marca, meta: { updatedAt } }, updatedAt, ...(baseRevision != null ? { baseRevision } : {}) });
const bajado = async (store, token) => (await pedir(store, get("/accounts/data", token))).body.documents[0];

class SqliteD1 {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    const carpeta = new URL("../../migrations/", import.meta.url);
    for (const f of readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort()) this.database.exec(readFileSync(new URL(f, carpeta), "utf8"));
  }
  prepare(sql) {
    const db = this.database;
    const stmt = { args: [], bind(...a) { this.args = a; return this; },
      async first() { return db.prepare(sql).get(...this.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...this.args) }; },
      async run() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; } };
    return stmt;
  }
  async batch(stmts) { return Promise.all(stmts.map((s) => s.run())); }
}

for (const [nombre, crear] of [["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new SqliteD1())]]) {
  describe(`los datos de la cuenta no se pisan (${nombre})`, () => {
    it("con una revisión vieja no se escribe y se avisa el conflicto", async () => {
      const store = crear();
      const token = await alta(store);
      await pedir(store, post("/accounts/data", { documents: [doc(10, "base", 0)] }, token));
      const a = await pedir(store, post("/accounts/data", { documents: [doc(20, "telefono", 1)] }, token));
      expect(a.body.saved).toEqual([{ profileId: "p1", revision: 2 }]);

      // La laptop leyó la revisión 1 y sube encima: no puede borrar lo del teléfono.
      const b = await pedir(store, post("/accounts/data", { documents: [doc(30, "laptop", 1)] }, token));
      expect(b.body.saved).toEqual([]);
      expect(b.body.conflicts).toEqual([{ profileId: "p1", revision: 2 }]);
      expect(JSON.parse(JSON.stringify((await bajado(store, token)).document)).marca).toBe("telefono");
    });

    it("un cliente viejo (sin revisión) no pisa algo más nuevo", async () => {
      const store = crear();
      const token = await alta(store);
      await pedir(store, post("/accounts/data", { documents: [doc(9999, "nuevo")] }, token));
      const r = await pedir(store, post("/accounts/data", { documents: [doc(1, "viejo")] }, token));
      expect(r.body.conflicts).toEqual([{ profileId: "p1", revision: 1 }]);
      expect((await bajado(store, token)).document.marca).toBe("nuevo");
    });
  });
}
