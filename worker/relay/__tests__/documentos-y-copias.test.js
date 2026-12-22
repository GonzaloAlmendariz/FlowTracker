/* Perfiles que no caben en una fila de D1, y copias de días anteriores
 * (ADR-0010, enmienda 4). Datos inventados. Se prueba sobre SQLite de verdad y,
 * donde la regla es la misma, también sobre el relay en memoria. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { D1RelayStore } from "../d1-store.js";
import { handleSyncRequest } from "../protocol.js";
import { PART_CHARS, copiasQueQuedan, diaDe, inicioDelDia, trocear } from "../documents.js";

const carpeta = new URL("../../migrations/", import.meta.url);
const migraciones = readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort();
class SqliteD1 {
  constructor(hasta = migraciones) {
    this.database = new DatabaseSync(":memory:");
    for (const f of hasta) this.migrar(f);
  }
  migrar(f) { this.database.exec(readFileSync(new URL(f, carpeta), "utf8")); }
  prepare(sql) {
    const db = this.database;
    const stmt = { args: [], bind(...a) { this.args = a; return this; },
      async first() { return db.prepare(sql).get(...this.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...this.args) }; },
      async run() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; } };
    return stmt;
  }
  async batch(stmts) {
    this.database.exec("BEGIN IMMEDIATE");
    try { const r = []; for (const s of stmts) r.push(await s.run()); this.database.exec("COMMIT"); return r; }
    catch (error) { this.database.exec("ROLLBACK"); throw error; }
  }
  filas(sql, ...a) { return this.database.prepare(sql).all(...a); }
}

const DIA = 86_400_000;
const LUNES = Date.parse("2026-12-07T15:00:00Z");
const conCuenta = async (store, ...ids) => {
  for (const id of ids) await store.db?.prepare("INSERT INTO accounts (account_id, email, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES (?, ?, 'h', 's', 100000, ?, ?)").bind(id, `${id}@prueba.pe`, LUNES, LUNES).run();
  return store;
};
const grande = (marca, veces = 60_000) => JSON.stringify({ marca, nota: "Café de la esquina 🧾 ".repeat(veces) });
const leer = async (store, id = "a", perfil = "p1") => (await store.documents(id)).find((d) => d.profileId === perfil)?.payload;

describe("trocear", () => {
  it("vuelve a armar lo mismo y no corta un emoji por la mitad", () => {
    const texto = "🧾".repeat(1_001) + "ñ";
    for (const n of [2, 3, 7, 1_000]) {
      const trozos = trocear(texto, n);
      expect(trozos.join("")).toBe(texto);
      for (const t of trozos) expect(new TextDecoder().decode(new TextEncoder().encode(t))).toBe(t);
    }
  });
});

describe("perfiles grandes en D1", () => {
  it("lo guardado antes de la migración se sigue leyendo igual", async () => {
    const db = new SqliteD1(migraciones.filter((f) => f < "0008"));
    const store = await conCuenta(new D1RelayStore(db), "a");
    db.database.prepare("INSERT INTO account_documents (account_id, profile_id, payload, document_updated_at, revision, stored_at) VALUES ('a','p1',?,10,4,?)").run('{"marca":"de antes"}', LUNES);
    for (const f of migraciones.filter((n) => n >= "0008")) db.migrar(f);
    expect(await store.documents("a")).toEqual([{ profileId: "p1", payload: '{"marca":"de antes"}', documentUpdatedAt: 10, revision: 4 }]);
    expect(await store.putDocument("a", "p1", '{"marca":"después"}', 11, LUNES + DIA, 4)).toBe(5);
    expect(await leer(store)).toBe('{"marca":"después"}');
  });

  it("ida y vuelta: chico, grande, más grande y otra vez chico, sin trozos sueltos", async () => {
    const db = new SqliteD1();
    const store = await conCuenta(new D1RelayStore(db), "a");
    const pasos = ['{"marca":1}', grande(2), grande(3, 130_000), grande(4), '{"marca":5}'];
    for (const [i, payload] of pasos.entries()) {
      expect(await store.putDocument("a", "p1", payload, i, LUNES + i, i)).toBe(i + 1);
      expect(await leer(store)).toBe(payload);
      expect((await store.documentOf("a", "p1")).payload).toBe(payload);
      const { n, mayor } = db.filas("SELECT COUNT(*) n, COALESCE(MAX(LENGTH(CAST(payload AS BLOB))), 0) mayor FROM account_document_parts")[0];
      expect(n).toBe(payload.length > PART_CHARS ? trocear(payload).length : 0);
      expect(mayor).toBeLessThan(2_000_000);
    }
  });

  it("una subida que llega tarde no cambia ni el documento, ni sus trozos, ni las copias", async () => {
    const db = new SqliteD1();
    const store = await conCuenta(new D1RelayStore(db), "a");
    const uno = grande("uno");
    await store.putDocument("a", "p1", uno, 1, LUNES, 0);
    const foto = () => JSON.stringify([db.filas("SELECT * FROM account_documents"), db.filas("SELECT * FROM account_document_parts"), db.filas("SELECT * FROM account_document_copies")]);
    const antes = foto();
    expect(await store.putDocument("a", "p1", grande("tarde"), 2, LUNES + DIA, 7)).toBeNull();
    expect(await store.putDocument("a", "p1", grande("tarde"), 2, LUNES + DIA, 0)).toBeNull();
    expect(foto()).toBe(antes);
    // Sin revisión (un cliente viejo): lo más nuevo entra, lo más viejo no.
    expect(await store.putDocument("a", "p1", grande("dos"), 2, LUNES + 1)).toBe(2);
    expect(await store.putDocument("a", "p1", grande("cero"), 1, LUNES + 2)).toBeNull();
    expect(await leer(store)).toBe(grande("dos"));
  });

  it("si vuelve a publicarse el Worker anterior y escribe, manda lo que él escribió", async () => {
    const db = new SqliteD1();
    const store = await conCuenta(new D1RelayStore(db), "a");
    await store.putDocument("a", "p1", grande("nuevo"), 1, LUNES, 0);
    db.database.prepare("UPDATE account_documents SET payload = ?, document_updated_at = 2, revision = 2").run('{"marca":"del anterior"}');
    expect(await leer(store)).toBe('{"marca":"del anterior"}');
    expect(await store.putDocument("a", "p1", '{"marca":"al volver"}', 3, LUNES + 1, 2)).toBe(3);
    expect(await leer(store)).toBe('{"marca":"al volver"}');
  });

  it("borrar la cuenta se lleva trozos y copias, y sólo los suyos", async () => {
    const db = new SqliteD1();
    const store = await conCuenta(new D1RelayStore(db), "a", "b");
    for (const id of ["a", "b"]) for (const i of [0, 1]) await store.putDocument(id, "p1", grande(`${id}${i}`), i, LUNES + i * DIA, i);
    await store.deleteAccount("a");
    for (const t of ["account_document_parts", "account_document_copies", "account_documents"]) {
      expect(db.filas(`SELECT DISTINCT account_id FROM ${t}`)).toEqual([{ account_id: "b" }]);
    }
    expect(await leer(store, "b")).toBe(grande("b1"));
  });
});

for (const [nombre, crear] of [["memoria", async () => new MemoryRelayStore()], ["D1", async () => await conCuenta(new D1RelayStore(new SqliteD1()), "a")]]) {
  describe(`copias de días anteriores (${nombre})`, () => {
    it("guarda cómo terminó el día anterior, una vez por día", async () => {
      const store = await crear();
      let rev = 0;
      const guardar = async (marca, cuando) => { rev = await store.putDocument("a", "p1", marca, cuando, cuando, rev); };
      await guardar('"lunes 1"', LUNES);
      await guardar('"lunes 2"', LUNES + 60_000);
      expect(await store.copiesOf("a", "p1")).toEqual([]);
      // Las 23:30 de Lima ya son martes en UTC, y siguen siendo lunes.
      await guardar(grande("lunes de noche"), Date.parse("2026-12-08T04:30:00Z"));
      expect(await store.copiesOf("a", "p1")).toEqual([]);
      await guardar('"martes 1"', LUNES + DIA);
      await guardar('"martes 2"', LUNES + DIA + 1);
      const copias = await store.copiesOf("a", "p1");
      expect(copias.map((c) => c.dia)).toEqual(["2026-12-08"]);
      expect((await store.copyOf("a", "p1", "2026-12-08")).payload).toBe(grande("lunes de noche"));
      expect(await store.copyOf("a", "p1", "2026-12-09")).toBeNull();
    });

    it("la limpieza deja lo mismo que dice la regla, y lo que queda se sigue leyendo", async () => {
      const store = await crear();
      // Días salteados, con una siembra fija para que un fallo se repita igual.
      let azar = 7;
      const alAzar = () => (azar = (azar * 16_807) % 2_147_483_647) / 2_147_483_647;
      let rev = 0;
      const esperados = new Map();
      let ultimo;
      for (let i = 0; i < 80; i += 1) {
        if (alAzar() < 0.35) continue;
        const cuando = LUNES + i * DIA;
        const payload = alAzar() < 0.15 ? grande(i, 32_000) : `"${i}"`;
        if (ultimo) esperados.set(diaDe(cuando), ultimo);
        rev = await store.putDocument("a", "p1", payload, i, cuando, rev);
        ultimo = payload;
        if (alAzar() < 0.3) continue; // hay noches en que la limpieza no corre
        await store.purgeCopies(cuando);
        const quedan = copiasQueQuedan(esperados.keys(), cuando);
        for (const dia of [...esperados.keys()]) if (!quedan.includes(dia)) esperados.delete(dia);
        expect((await store.copiesOf("a", "p1")).map((c) => c.dia).reverse()).toEqual(quedan);
        expect(quedan.length).toBeLessThanOrEqual(14);
      }
      for (const [dia, payload] of esperados) expect((await store.copyOf("a", "p1", dia)).payload).toBe(payload);
      expect(await leer(store)).toBe(ultimo);
    });

    it("un perfil sin tocar en meses conserva su última copia", async () => {
      const store = await crear();
      await store.putDocument("a", "p1", '"uno"', 1, LUNES, 0);
      await store.putDocument("a", "p1", '"dos"', 2, LUNES + DIA, 1);
      await store.purgeCopies(LUNES + 200 * DIA);
      expect((await store.copyOf("a", "p1", "2026-12-08")).payload).toBe('"uno"');
    });
  });
}

const origin = "https://flowtracker.example";
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };
const pedir = async (store, metodo, ruta, token, body) => {
  const r = await handleSyncRequest(new Request(`${origin}/api/sync/v1/accounts${ruta}`, { method: metodo, headers: { Origin: origin, ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, store);
  return { status: r.status, body: await r.json() };
};
const alta = async (store, email) => {
  const creada = await pedir(store, "POST", "/register", null, { email, password: "clave-inventada-77" });
  return (await pedir(store, "POST", "/verify", null, { email, code: creada.body.devCode })).body.token;
};

for (const [nombre, crear] of [["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new SqliteD1())]]) {
  describe(`copias por la API (${nombre})`, () => {
    afterEach(() => vi.useRealTimers());

    it("las ve quien está en la casa, desde que entró; nadie más", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(LUNES);
      const store = crear();
      const [ana, beto, otro] = [await alta(store, "ana@prueba.pe"), await alta(store, "beto@prueba.pe"), await alta(store, "otro@prueba.pe")];
      const subir = async (marca, baseRevision) => pedir(store, "POST", "/data", ana, { documents: [{ profileId: "casa", document: { profileId: "casa", marca }, updatedAt: Date.now(), baseRevision }] });
      await subir("lunes", 0);
      vi.setSystemTime(LUNES + DIA);
      await subir("martes", 1);
      const invitacion = (await pedir(store, "POST", "/invitations", ana, { profileId: "casa", label: "Casa", origin })).body.token;
      vi.setSystemTime(LUNES + DIA + 1_000);
      expect((await pedir(store, "POST", "/invitations/accept", beto, { token: invitacion, localProfileId: "p-beto", localName: "Beto" })).status).toBe(200);
      vi.setSystemTime(LUNES + DIA + 2_000);
      await subir("martes de noche", 2);
      vi.setSystemTime(LUNES + 2 * DIA);
      await subir("miércoles", 3);

      const dias = async (token) => (await pedir(store, "GET", "/copies/casa", token)).body.copies.map((c) => c.dia);
      expect(await dias(ana)).toEqual(["2026-12-09", "2026-12-08"]);
      expect(await dias(beto)).toEqual(["2026-12-09"]);
      expect(await dias(otro)).toEqual([]);
      const copia = await pedir(store, "GET", "/copies/casa/2026-12-09", beto);
      expect(copia.body).toEqual({ storedAt: LUNES + DIA + 2_000, document: { profileId: "casa", marca: "martes de noche" } });
      expect((await pedir(store, "GET", "/copies/casa/2026-12-08", ana)).body.document.marca).toBe("lunes");
      expect((await pedir(store, "GET", "/copies/casa/2026-12-08", beto)).status).toBe(404);
      expect((await pedir(store, "GET", "/copies/casa/2026-12-09", otro)).status).toBe(404);
      expect((await pedir(store, "GET", "/copies/casa/hoy", ana)).status).toBe(404);
      expect((await pedir(store, "GET", "/copies/casa", null)).status).toBe(401);
    });

    it("un perfil de 9 mil gastos sube y baja entero; uno que no cabe se rechaza y los otros no", async () => {
      const store = crear();
      const ana = await alta(store, "ana@prueba.pe");
      const gastos = (n) => Array.from({ length: n }, (_, i) => ({ kind: "expense", id: `mov-${i}-abcdef`, amountMinor: 1_250 + i, date: "2026-12-20", paymentMethod: "debit", accountId: "acc-principal", categoryId: "cat-mercado", behavior: "flexible", instrumentId: "ins-yape", note: "Bodega de la esquina ñ 🧾", createdAt: LUNES, updatedAt: LUNES }));
      const documento = { profileId: "p1", movements: gastos(9_000) };
      expect((await pedir(store, "POST", "/data", ana, { documents: [{ profileId: "p1", document: documento, updatedAt: 1, baseRevision: 0 }] })).body.saved).toEqual([{ profileId: "p1", revision: 1 }]);
      expect((await pedir(store, "GET", "/data", ana)).body.documents[0].document).toEqual(documento);
      const enorme = await pedir(store, "POST", "/data", ana, { documents: [{ profileId: "p2", document: { movements: gastos(12_500) }, updatedAt: 1, baseRevision: 0 }] });
      expect(enorme.status).toBe(413);
      expect(enorme.body.error.code).toBe("document-too-large");
    });
  });
}

describe("el día de las copias", () => {
  it("es el de Lima", () => {
    expect(diaDe(Date.parse("2026-12-08T04:59:59Z"))).toBe("2026-12-07");
    expect(diaDe(Date.parse("2026-12-08T05:00:00Z"))).toBe("2026-12-08");
    expect(inicioDelDia(LUNES)).toBe(Date.parse("2026-12-07T05:00:00Z"));
  });
});
