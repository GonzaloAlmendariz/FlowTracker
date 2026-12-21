/* Las invitaciones que una cuenta encuentra dentro de la app. En el iPhone el
 * enlace se abre en Safari y la app instalada no lo ve: aquí la busca por el
 * correo. Lo que se prueba es sobre todo a QUIÉN no se le muestra.
 * Sobre el relay en memoria y sobre SQLite de verdad. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { D1RelayStore } from "../d1-store.js";
import { handleSyncRequest } from "../protocol.js";

const origin = "https://flowtracker.example";
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1", MAIL_API_KEY: "de-prueba", MAIL_FROM: "FlowTracker <no-responder@ejemplo.pe>" };
const pedir = async (store, metodo, path, body, token) => {
  const r = await handleSyncRequest(new Request(`${origin}/api/sync/v1${path}`, {
    method: metodo, ...(body ? { body: JSON.stringify(body) } : {}),
    headers: { Origin: origin, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  }), env, store);
  return { status: r.status, body: await r.json() };
};
const alta = async (store, email) => {
  const creada = await pedir(store, "POST", "/accounts/register", { email, password: "una-clave-larga" });
  return (await pedir(store, "POST", "/accounts/verify", { email, code: creada.body.devCode })).body.token;
};
const recibidas = async (store, token) => (await pedir(store, "GET", "/accounts/invitations/received", undefined, token)).body.invitations;
const aceptar = (store, token, invitationId) => pedir(store, "POST", "/accounts/invitations/accept", { invitationId, localProfileId: "r", localName: "Renzo" }, token);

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
  async batch(stmts) { return Promise.all(stmts.map((s) => s.run())); }
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

for (const [nombre, crear] of [["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new SqliteD1())]]) {
  describe(`invitaciones que esperan dentro de la app (${nombre})`, () => {
    /** Una casa de G y el buzón falso: ningún correo sale de la prueba. */
    const casa = async () => {
      const enviados = [];
      vi.stubGlobal("fetch", vi.fn(async (_url, init) => { enviados.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); }));
      const store = crear();
      const g = await alta(store, "g@ejemplo.pe");
      await pedir(store, "POST", "/accounts/data", { documents: [{ profileId: "casa", document: { profileId: "casa", meta: { updatedAt: 1 } }, updatedAt: 1, baseRevision: 0 }] }, g);
      const invitar = async (extra) => (await pedir(store, "POST", "/accounts/invitations", { profileId: "casa", label: "Casita", origin, inviterName: "Gonzalo", ...extra }, g)).body;
      return { store, g, invitar, enviados };
    };

    it("la ve sólo la cuenta con ese correo, con quién la manda de verdad, y sin el código", async () => {
      const { store, g, invitar } = await casa();
      const creada = await invitar({ email: "Renzo@Ejemplo.pe", inviteeName: "Renzo" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const otra = await alta(store, "otra@ejemplo.pe");
      const lista = await recibidas(store, renzo);
      expect(lista).toMatchObject([{ label: "Casita", inviterName: "Gonzalo", inviterEmail: "g@ejemplo.pe" }]);
      expect(JSON.stringify(lista)).not.toContain(creada.token);
      expect(await recibidas(store, otra)).toEqual([]);
      expect(await recibidas(store, g)).toEqual([]);
      expect((await pedir(store, "GET", "/accounts/invitations/received")).status).toBe(401);
    });

    it("se acepta con el id, una vez, y deja de aparecer", async () => {
      const { store, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const [{ id }] = await recibidas(store, renzo);
      expect((await aceptar(store, renzo, id)).body).toMatchObject({ profileId: "casa", label: "Casita", sharedFrom: "g@ejemplo.pe" });
      expect(await recibidas(store, renzo)).toEqual([]);
      expect((await aceptar(store, renzo, id)).status).toBe(400);
      const { documents } = (await pedir(store, "GET", "/accounts/data", undefined, renzo)).body;
      expect(documents.map((d) => d.profileId)).toEqual(["casa"]);
    });

    it("el id en otras manos no sirve, no la gasta y no dice que existe", async () => {
      const { store, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const otra = await alta(store, "otra@ejemplo.pe");
      const [{ id }] = await recibidas(store, renzo);
      const ajeno = await aceptar(store, otra, id);
      const inventado = await aceptar(store, otra, "no-existe");
      expect(ajeno).toEqual(inventado);
      expect(ajeno.status).toBe(400);
      expect(await recibidas(store, renzo)).toHaveLength(1);
    });

    it("un enlace sin correo no aparece en ninguna cuenta ni se acepta por id", async () => {
      const { store, g, invitar } = await casa();
      await invitar({});
      const renzo = await alta(store, "renzo@ejemplo.pe");
      expect(await recibidas(store, renzo)).toEqual([]);
      const [{ id }] = (await pedir(store, "GET", "/accounts/invitations", undefined, g)).body.invitations;
      expect((await aceptar(store, renzo, id)).status).toBe(400);
    });

    it("con el correo escrito y sin confirmar, no se muestra ni se acepta", async () => {
      const { store, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const [{ id }] = await recibidas(store, renzo);
      const original = store.accountById.bind(store);
      store.accountById = async (cual) => { const c = await original(cual); return c?.email === "renzo@ejemplo.pe" ? { ...c, emailVerifiedAt: null } : c; };
      expect(await recibidas(store, renzo)).toEqual([]);
      expect((await aceptar(store, renzo, id)).status).toBe(400);
    });

    it("vencida o anulada, desaparece", async () => {
      const { store, g, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const [{ id }] = await recibidas(store, renzo);
      vi.useFakeTimers({ now: Date.now() + 73 * 3_600_000, toFake: ["Date"] });
      expect(await recibidas(store, renzo)).toEqual([]);
      expect((await aceptar(store, renzo, id)).status).toBe(400);
      vi.useRealTimers();
      await pedir(store, "DELETE", `/accounts/invitations/${id}`, undefined, g);
      expect(await recibidas(store, renzo)).toEqual([]);
    });

    it("dos a la misma casa se ven como una, y al aceptarla la otra no vuelve", async () => {
      const { store, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const lista = await recibidas(store, renzo);
      expect(lista).toHaveLength(1);
      expect((await aceptar(store, renzo, lista[0].id)).status).toBe(200);
      await pedir(store, "DELETE", "/accounts/shares/casa", undefined, renzo);
      expect(await recibidas(store, renzo)).toEqual([]);
    });

    it("aunque haya más de las que se listan, ninguna de esa casa sobrevive y las de otra sí", async () => {
      const { store, g, invitar } = await casa();
      await invitar({ email: "renzo@ejemplo.pe" });
      const renzo = await alta(store, "renzo@ejemplo.pe");
      const { accountId } = await store.accountByEmail("g@ejemplo.pe");
      const mas = (n, profileId) => store.createInvitation({ tokenHash: `h${profileId}${n}`, ownerAccountId: accountId, profileId, label: profileId, createdAt: n, expiresAt: Date.now() + 1e7, inviteeEmail: "renzo@ejemplo.pe", inviteeName: null, inviterName: null, memberProfileId: null });
      for (let n = 0; n < 25; n += 1) await mas(n, "casa");
      await mas(1, "otra");
      const lista = await recibidas(store, renzo);
      await aceptar(store, renzo, lista[0].id);
      await pedir(store, "DELETE", "/accounts/shares/casa", undefined, renzo);
      expect((await recibidas(store, renzo)).map((i) => i.label)).toEqual(["otra"]);
      expect((await pedir(store, "GET", "/accounts/invitations", undefined, g)).body.invitations).toHaveLength(1);
    });

    it("para WhatsApp queda atada al correo sin mandar ninguno", async () => {
      const { store, invitar, enviados } = await casa();
      const creada = await invitar({ email: "renzo@ejemplo.pe", sendEmail: false });
      expect(enviados).toEqual([]);
      expect(creada).toMatchObject({ forEmail: "renzo@ejemplo.pe" });
      expect(creada.emailedTo).toBeUndefined();
      expect(await recibidas(store, await alta(store, "renzo@ejemplo.pe"))).toHaveLength(1);
      // Y el enlace sigue sin abrirle a otra cuenta.
      const otra = await alta(store, "otra@ejemplo.pe");
      expect((await pedir(store, "POST", "/accounts/invitations/accept", { token: creada.token }, otra)).status).toBe(403);
    });
  });
}
