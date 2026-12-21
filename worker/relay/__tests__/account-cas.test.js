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

    /* Con la casa abierta en los dos teléfonos se pregunta seguido si algo
       cambió: la respuesta no puede traer los libros, y tiene que nombrar
       también los que se ven por invitación. */
    it("dice la revisión de cada documento que se ve, propio o compartido, sin mandarlo", async () => {
      const store = crear();
      const token = await alta(store);
      await pedir(store, post("/accounts/data", { documents: [doc(10, "base", 0)] }, token));
      const { accountId } = await store.accountByEmail("g@ejemplo.pe");
      const otra = await pedir(store, post("/accounts/register", { email: "r@ejemplo.pe", password: "una-clave-larga" }));
      const suyo = (await pedir(store, post("/accounts/verify", { email: "r@ejemplo.pe", code: otra.body.devCode }))).body.token;
      const { accountId: miembro } = await store.accountByEmail("r@ejemplo.pe");
      expect((await pedir(store, get("/accounts/revisions", suyo))).body).toEqual({ revisions: [] });
      await store.addShare(accountId, "p1", miembro, 1, {});
      await pedir(store, post("/accounts/data", { documents: [doc(20, "otra", 1)] }, token));
      for (const quien of [token, suyo]) {
        expect((await pedir(store, get("/accounts/revisions", quien))).body).toEqual({ revisions: [{ profileId: "p1", revision: 2 }] });
      }
      await store.removeShare(accountId, "p1", miembro);
      expect((await pedir(store, get("/accounts/revisions", suyo))).body).toEqual({ revisions: [] });
    });

    /* Quitar a alguien de la casa no tenía vuelta atrás: su app subía su copia
       a su cuenta y desde entonces toda invitación nueva se rechazaba. */
    it("la copia suelta de una casa no impide volver a ella, y un libro personal sí", async () => {
      const store = crear();
      const token = await alta(store);
      const perfiles = (casa) => ({ activeProfileId: "g", schemaVersion: 1, profiles: [{ id: "g", name: "Gonzalo", kind: "personal" }, casa] });
      const CASA = "p-1000"; // creada a la hora 1000: el registro de Gonzalo lo dice igual
      const casa = { id: CASA, name: "Casita", kind: "shared", linkedProfileIds: ["g", "r"], createdAt: 1000 };
      const copia = { ...casa, createdAt: 5000 }; // en el de quien entró invitado, después
      const libro = (updatedAt, marca) => ({ profileId: CASA, document: { profileId: CASA, marca, meta: { updatedAt } }, updatedAt, baseRevision: 0 });
      const primera = await pedir(store, post("/accounts/data", { documents: [libro(10, "casa")], registry: perfiles(casa) }, token));
      expect(primera.status).toBe(200);
      const otra = await pedir(store, post("/accounts/register", { email: "r@ejemplo.pe", password: "una-clave-larga" }));
      const suyo = (await pedir(store, post("/accounts/verify", { email: "r@ejemplo.pe", code: otra.body.devCode }))).body.token;
      const suRegistro = (p1) => ({ activeProfileId: "r", schemaVersion: 1, profiles: [{ id: "r", name: "Renzo", kind: "personal" }, p1] });
      const invitar = async () => (await pedir(store, post("/accounts/invitations", { profileId: CASA, label: "Casita" }, token))).body.token;
      const aceptar = (codigo) => pedir(store, post("/accounts/invitations/accept", { token: codigo, localProfileId: "r", localName: "Renzo" }, suyo));

      // Un libro personal con ese id no se entrega a nadie, y la invitación no se gasta.
      await pedir(store, post("/accounts/data", { documents: [libro(20, "suyo")], registry: suRegistro({ id: CASA, name: "Mío", kind: "personal" }) }, suyo));
      const codigo = await invitar();
      expect((await aceptar(codigo)).body.error.code).toBe("profile-id-conflict");
      // Una casa propia con gente que no conozco, tampoco.
      await pedir(store, post("/accounts/data", { documents: [], registry: suRegistro({ ...copia, linkedProfileIds: ["r", "x"] }) }, suyo));
      expect((await aceptar(codigo)).status).toBe(409);
      // Si nació en su cuenta es la original, y aceptar no se la quita.
      await pedir(store, post("/accounts/data", { documents: [], registry: suRegistro(casa) }, suyo));
      expect((await aceptar(codigo)).status).toBe(409);
      // La copia de esta misma casa, sí.
      await pedir(store, post("/accounts/data", { documents: [], registry: suRegistro(copia) }, suyo));
      expect((await aceptar(codigo)).status).toBe(200);
      const { documents } = (await pedir(store, get("/accounts/data", suyo))).body;
      expect(documents).toMatchObject([{ profileId: CASA, sharedFrom: "g@ejemplo.pe", document: { marca: "casa" } }]);
    });
  });
}
