/* X4 · Concurrencia contra SQL de verdad (informe §7.9): MemoryRelayStore es
 * atómico por construcción y D1 no. Este binding de SQLite CEDE el turno antes
 * de cada sentencia, así que dos operaciones lanzadas a la vez se intercalan
 * entre sus lecturas y sus escrituras —el caso en que una comprobación
 * «leer y luego escribir» deja pasar a los dos—. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { D1RelayStore } from "../d1-store.js";
import { bytesToBase64Url, sha256Base64Url } from "../util.js";

/* La cuenta debe existir: los documentos cuelgan de ella por clave foránea. */
const conCuenta = (db, id = "cuenta-1") => {
  db.database.prepare("INSERT INTO accounts (account_id, email, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES (?, ?, 'h', 's', 100000, 1, 1)").run(id, `${id}@x.pe`);
  return db;
};

const ceder = () => new Promise((resolve) => setImmediate(resolve));

class SqliteIntercalado {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    const carpeta = new URL("../../migrations/", import.meta.url);
    for (const f of readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort()) this.database.exec(readFileSync(new URL(f, carpeta), "utf8"));
  }
  prepare(sql) {
    const db = this.database;
    return {
      sql, args: [],
      bind(...a) { this.args = a; return this; },
      async first() { await ceder(); return db.prepare(sql).get(...this.args) ?? null; },
      async all() { await ceder(); return { results: db.prepare(sql).all(...this.args) }; },
      async run() { await ceder(); const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; },
      runSync() { const r = db.prepare(sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; }
    };
  }
  /* Como D1: el lote es atómico (todo o nada). */
  async batch(stmts) {
    await ceder();
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const out = stmts.map((s) => s.runSync());
      this.database.exec("COMMIT");
      return out;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

const workspace = { workspaceId: "workspace_1234567890", readTokenHash: "r".repeat(43), writeTokenHash: "w".repeat(43), adminTokenHash: "a".repeat(43), currentKeyVersion: 1, createdAt: 1_784_480_000_000 };
const evento = async (id, sequence, texto = id) => {
  const bytes = new TextEncoder().encode(`cifrado-${texto}`);
  return {
    eventId: id, deviceId: "device_123456789012",
    stamp: { wallTime: workspace.createdAt + sequence, counter: 0, deviceId: "device_123456789012" },
    deviceSequence: sequence, keyVersion: 1,
    ciphertext: bytesToBase64Url(bytes), contentHash: await sha256Base64Url(bytes), signature: "s".repeat(86)
  };
};

describe("dos escrituras a la vez contra D1 (SQLite intercalado)", () => {
  it("dos eventos distintos con la MISMA secuencia del mismo aparato: entra uno, el otro es bifurcación", async () => {
    const store = new D1RelayStore(new SqliteIntercalado());
    await store.createWorkspace(workspace);
    const [a, b] = await Promise.all([
      store.pushEvents(workspace.workspaceId, [await evento("event_aaaaaaaaaaaaaaaa", 1)], workspace.createdAt + 10),
      store.pushEvents(workspace.workspaceId, [await evento("event_bbbbbbbbbbbbbbbb", 1)], workspace.createdAt + 10)
    ]);
    expect(a.accepted.length + b.accepted.length).toBe(1);
    expect([...a.rejected, ...b.rejected].map((r) => r.code)).toEqual(["device-sequence-fork"]);
    const page = await store.pullEvents(workspace.workspaceId, 0, 10);
    expect(page.events).toHaveLength(1);
  });

  it("el MISMO evento enviado dos veces a la vez: uno aceptado, el otro duplicado", async () => {
    const store = new D1RelayStore(new SqliteIntercalado());
    await store.createWorkspace(workspace);
    const e = await evento("event_cccccccccccccccc", 1);
    const [a, b] = await Promise.all([
      store.pushEvents(workspace.workspaceId, [e], workspace.createdAt + 10),
      store.pushEvents(workspace.workspaceId, [e], workspace.createdAt + 10)
    ]);
    expect(a.accepted.length + b.accepted.length).toBe(1);
    expect(a.duplicates.length + b.duplicates.length).toBe(1);
    expect([...a.rejected, ...b.rejected]).toEqual([]);
  });

  it("dos subidas de cuenta sobre la MISMA revisión: guarda una, la otra es conflicto (Y4)", async () => {
    const store = new D1RelayStore(conCuenta(new SqliteIntercalado()));
    const cuenta = "cuenta-1";
    await store.putDocument(cuenta, "p1", '{"v":0}', 1, 1, 0);
    const [a, b] = await Promise.all([
      store.putDocument(cuenta, "p1", '{"v":"telefono"}', 2, 2, 1),
      store.putDocument(cuenta, "p1", '{"v":"laptop"}', 3, 3, 1)
    ]);
    expect([a, b].filter((r) => r != null)).toEqual([2]);
    expect([a, b].filter((r) => r == null)).toHaveLength(1);
  });

  it("dos altas del mismo documento a la vez (revisión 0): entra una", async () => {
    const store = new D1RelayStore(conCuenta(new SqliteIntercalado()));
    const [a, b] = await Promise.all([
      store.putDocument("cuenta-1", "p1", '{"v":"a"}', 1, 1, 0),
      store.putDocument("cuenta-1", "p1", '{"v":"b"}', 1, 1, 0)
    ]);
    expect([a, b].filter((r) => r === 1)).toHaveLength(1);
    expect([a, b].filter((r) => r == null)).toHaveLength(1);
  });

  it("cada subida recibe la revisión que ELLA escribió, no la de otra que entró en medio", async () => {
    const store = new D1RelayStore(conCuenta(new SqliteIntercalado()));
    await store.putDocument("cuenta-1", "p1", '{"v":0}', 1, 1, 0);
    // El teléfono sube sobre la 1 y, en el mismo instante, la laptop (que ya vio la 2) sube sobre la 2.
    const [telefono, laptop] = await Promise.all([
      store.putDocument("cuenta-1", "p1", '{"v":"telefono"}', 2, 2, 1),
      store.putDocument("cuenta-1", "p1", '{"v":"laptop"}', 3, 3, 2)
    ]);
    expect(telefono).toBe(2);
    expect(laptop).toBe(3);
    // Con la revisión equivocada (3), el teléfono pisaría a la laptop sin conflicto.
    expect(await store.putDocument("cuenta-1", "p1", '{"v":"pisa"}', 4, 4, telefono)).toBeNull();
  });
});
