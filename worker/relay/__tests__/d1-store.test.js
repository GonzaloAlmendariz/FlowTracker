import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { D1RelayStore } from "../d1-store.js";
import { bytesToBase64Url, sha256Base64Url } from "../util.js";
import { handleSyncRequest } from "../protocol.js";

class SqliteStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.parameters = [];
  }

  bind(...parameters) {
    this.parameters = parameters;
    return this;
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.parameters) ?? null;
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.parameters);
    return { meta: { changes: Number(result.changes) } };
  }

  async all() {
    return { results: this.database.prepare(this.sql).all(...this.parameters) };
  }
}

const MIGRACIONES = ["0001_initial_sync_relay.sql", "0002_accounts.sql", "0003_shared_profiles.sql", "0004_verificacion_y_miembros.sql", "0005_recovery_vaults.sql", "0006_buzon_atajos.sql", "0007_aparatos_conectados.sql", "0008_documentos_grandes_y_copias.sql", "0009_total_del_atajo.sql", "0010_avisos.sql"];

class SqliteD1TestBinding {
  constructor(migraciones = MIGRACIONES) {
    this.database = new DatabaseSync(":memory:");
    for (const archivo of migraciones) this.database.exec(readFileSync(new URL(`../../migrations/${archivo}`, import.meta.url), "utf8"));
  }

  prepare(sql) {
    return new SqliteStatement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

const workspace = {
  workspaceId: "workspace_1234567890",
  readTokenHash: "r".repeat(43),
  writeTokenHash: "w".repeat(43),
  adminTokenHash: "a".repeat(43),
  currentKeyVersion: 1,
  createdAt: 1_784_480_000_000
};

async function event(sequence = 1) {
  const bytes = new TextEncoder().encode(`ciphertext-${sequence}`);
  return {
    eventId: `event_${String(sequence).padStart(16, "0")}`,
    deviceId: "device_123456789012",
    stamp: { wallTime: workspace.createdAt + sequence, counter: 0, deviceId: "device_123456789012" },
    deviceSequence: sequence,
    ...(sequence > 1 ? { previousDeviceEventId: `event_${String(sequence - 1).padStart(16, "0")}` } : {}),
    keyVersion: 1,
    ciphertext: bytesToBase64Url(bytes),
    contentHash: await sha256Base64Url(bytes),
    signature: "s".repeat(86)
  };
}

describe("D1 relay store against SQLite", () => {
  it("persists idempotent chains, cursors, monotonic acks and rotations", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    expect(await store.createWorkspace(workspace)).toBe(true);
    expect(await store.createWorkspace(workspace)).toBe(false);

    const first = await event(1);
    const second = await event(2);
    expect(await store.pushEvents(workspace.workspaceId, [second, first], workspace.createdAt + 100)).toEqual({
      accepted: [first.eventId, second.eventId], duplicates: [], rejected: []
    });
    expect(await store.pushEvents(workspace.workspaceId, [first], workspace.createdAt + 200)).toEqual({
      accepted: [], duplicates: [first.eventId], rejected: []
    });

    const page = await store.pullEvents(workspace.workspaceId, 0, 1);
    expect(page.events).toHaveLength(1);
    expect(page).toMatchObject({ nextCursor: 1, hasMore: true });
    expect(page.events[0]).toMatchObject({ eventId: first.eventId, relaySequence: 1 });

    await store.acknowledge(workspace.workspaceId, first.deviceId, 9, workspace.createdAt + 300);
    await store.acknowledge(workspace.workspaceId, first.deviceId, 4, workspace.createdAt + 400);
    const ack = binding.database.prepare("SELECT cursor FROM sync_acks").get();
    expect(ack.cursor).toBe(9);

    expect(await store.rotateCapabilities(workspace.workspaceId, 1, {
      readTokenHash: "n".repeat(43), writeTokenHash: "m".repeat(43), adminTokenHash: "z".repeat(43),
      currentKeyVersion: 2, updatedAt: workspace.createdAt + 500
    })).toBe(2);
    expect(await store.rotateCapabilities(workspace.workspaceId, 1, {
      readTokenHash: "q".repeat(43), writeTokenHash: "p".repeat(43), adminTokenHash: "o".repeat(43),
      currentKeyVersion: 3, updatedAt: workspace.createdAt + 600
    })).toBeNull();

    await store.deleteWorkspace(workspace.workspaceId);
    expect(await store.workspace(workspace.workspaceId)).toBeNull();
    expect(binding.database.prepare("SELECT COUNT(*) AS count FROM sync_events").get().count).toBe(0);
  });

  it("propagates a real D1 batch failure instead of inventing a sequence fork", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    await store.createWorkspace(workspace);
    binding.batch = async () => { throw new Error("D1 unavailable"); };

    await expect(store.pushEvents(workspace.workspaceId, [await event()], workspace.createdAt + 1))
      .rejects.toThrow("D1 unavailable");
  });
});

/* Las cuentas contra SQL de verdad. El relay en memoria no ejecuta ni una
 * sentencia, así que una columna mal escrita en la migración 0004 pasaría
 * todas las pruebas y reventaría en producción. */
describe("cuentas sobre D1: verificar el correo e invitar a la casa", () => {
  const origin = "https://flowtracker.example";
  const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };
  const post = (path, body, token) => new Request(`${origin}/api/sync/v1${path}`, {
    method: "POST", body: JSON.stringify(body),
    headers: { Origin: origin, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  });
  const get = (path, token) => new Request(`${origin}/api/sync/v1${path}`, { headers: { Origin: origin, Authorization: `Bearer ${token}` } });
  const pedir = async (store, request) => { const r = await handleSyncRequest(request, env, store); return { status: r.status, body: await r.json() }; };
  const alta = async (store, email) => {
    const creada = await pedir(store, post("/accounts/register", { email, password: "una-clave-larga" }));
    expect(creada.body.verify).toBe(true);
    const v = await pedir(store, post("/accounts/verify", { email, code: creada.body.devCode }));
    expect(v.status).toBe(200);
    return v.body.token;
  };

  /* Los frenos contra SQL de verdad: la sentencia condicional es la que
     impide que un intento se evalúe sin contar. */
  it("los intentos de entrada se reservan de uno en uno y frenan al tope", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const reservas = [];
    for (let i = 0; i < 5; i += 1) reservas.push(await store.claimLoginAttempt("a@ejemplo.pe", 1_000, 3, 60_000));
    expect(reservas).toEqual([true, true, true, false, false]);
    expect(await store.claimLoginAttempt("a@ejemplo.pe", 1_000 + 60_001, 3, 60_000)).toBe(true);
    await store.saveAttempt("a@ejemplo.pe", { failures: 0, blockedUntil: null });
    expect((await store.attempt("a@ejemplo.pe")).failures).toBe(0);
  });

  it("veinte contraseñas a la vez contra D1: a lo sumo ocho se prueban", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    await alta(store, "gonzalo@ejemplo.pe");
    const r = await Promise.all(Array.from({ length: 20 }, () =>
      pedir(store, post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "mala-clave-larga" }))));
    expect(r.filter((x) => x.status === 401).length).toBeLessThanOrEqual(8);
  });

  it("los intentos de un código se reservan hasta el tope", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    await pedir(store, post("/accounts/register", { email: "n@ejemplo.pe", password: "una-clave-larga" }));
    const cuenta = await store.accountByEmail("n@ejemplo.pe");
    const reservas = [];
    for (let i = 0; i < 7; i += 1) reservas.push(await store.claimVerificationAttempt(cuenta.accountId, 5));
    expect(reservas).toEqual([true, true, true, true, true, false, false]);
  });

  it("las esperas del correo se leen de la base: último enlace y invitaciones del día", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
    const cuenta = await store.accountByEmail("gonzalo@ejemplo.pe");
    expect(await store.latestResetAt(cuenta.accountId)).toBeNull();
    await store.createReset(cuenta.accountId, { tokenHash: "h1", createdAt: 100, expiresAt: 10_000 });
    await store.createReset(cuenta.accountId, { tokenHash: "h2", createdAt: 300, expiresAt: 10_000 });
    expect(await store.latestResetAt(cuenta.accountId)).toBe(300);

    await pedir(store, post("/accounts/data", { documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }] }, gonzalo));
    await pedir(store, post("/accounts/invitations", { profileId: "casa", label: "La casa", email: "rocco@ejemplo.pe" }, gonzalo));
    await pedir(store, post("/accounts/invitations", { profileId: "casa", label: "La casa" }, gonzalo));
    expect(await store.emailedInvitationsSince(cuenta.accountId, 0)).toBe(1);
  });

  /* Leer y marcar después dejaba que dos peticiones simultáneas con el mismo
     enlace lo usaran las dos: dos contraseñas nuevas, o dos cuentas en la
     casa con una sola invitación. */
  it("un enlace de reposición usado dos veces a la vez sirve una sola", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    await alta(store, "gonzalo@ejemplo.pe");
    const cuenta = await store.accountByEmail("gonzalo@ejemplo.pe");
    await store.createReset(cuenta.accountId, { tokenHash: "h", createdAt: 1, expiresAt: 10_000 });

    const [a, b] = await Promise.all([store.consumeReset("h", 5), store.consumeReset("h", 5)]);

    expect([a, b].filter(Boolean)).toHaveLength(1);
  });

  it("una invitación canjeada dos veces a la vez sirve una sola", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
    await pedir(store, post("/accounts/data", { documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }] }, gonzalo));
    const inv = await pedir(store, post("/accounts/invitations", { profileId: "casa", label: "La casa" }, gonzalo));
    const { hashToken } = await import("../accounts.js");
    const hash = await hashToken(inv.body.token);

    const [a, b] = await Promise.all([store.consumeInvitation(hash, Date.now()), store.consumeInvitation(hash, Date.now())]);

    expect([a, b].filter(Boolean)).toHaveLength(1);
  });

  /* Nada se borraba nunca: sesiones y enlaces vencidos, códigos viejos y
     cuentas que nadie confirmó se acumulaban para siempre. */
  it("la purga borra lo vencido y deja lo vigente", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    const DIA = 86_400_000;
    const ahora = 100 * DIA;
    const db = binding.database;
    db.exec(`INSERT INTO accounts (account_id, email, password_hash, password_salt, password_iterations, created_at, updated_at, email_verified_at) VALUES
      ('vieja-sin-confirmar', 'a@x.pe', 'h', 's', 210000, ${ahora - 10 * DIA}, 0, NULL),
      ('nueva-sin-confirmar', 'b@x.pe', 'h', 's', 210000, ${ahora - DIA}, 0, NULL),
      ('confirmada', 'c@x.pe', 'h', 's', 210000, ${ahora - 90 * DIA}, 0, 5)`);
    db.exec(`INSERT INTO account_sessions (token_hash, account_id, created_at, expires_at) VALUES
      ('s-vencida', 'confirmada', 0, ${ahora - 1}), ('s-viva', 'confirmada', 0, ${ahora + DIA})`);
    db.exec(`INSERT INTO account_resets (token_hash, account_id, created_at, expires_at) VALUES
      ('r-vencido', 'confirmada', 0, ${ahora - 1}), ('r-vivo', 'confirmada', 0, ${ahora + DIA})`);

    await store.purgeExpired(ahora);

    const ids = (tabla, col) => db.prepare(`SELECT ${col} AS id FROM ${tabla} ORDER BY 1`).all().map((r) => r.id);
    expect(ids("accounts", "account_id")).toEqual(["confirmada", "nueva-sin-confirmar"]);
    expect(ids("account_sessions", "token_hash")).toEqual(["s-viva"]);
    expect(ids("account_resets", "token_hash")).toEqual(["r-vivo"]);
  });

  it("cerrar las otras sesiones deja sólo la propia", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const propia = await alta(store, "gonzalo@ejemplo.pe");
    const otra = (await pedir(store, post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }))).body.token;

    expect((await pedir(store, post("/accounts/sessions/revoke-others", {}, propia))).status).toBe(200);
    expect((await pedir(store, get("/accounts/me", otra))).status).toBe(401);
    expect((await pedir(store, get("/accounts/me", propia))).status).toBe(200);
  });

  it("quitar una compartición la borra sólo a ella", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    await alta(store, "g@ejemplo.pe"); await alta(store, "r@ejemplo.pe");
    const g = (await store.accountByEmail("g@ejemplo.pe")).accountId;
    const r = (await store.accountByEmail("r@ejemplo.pe")).accountId;
    await store.addShare(g, "casa", r, 1, { houseProfileId: "r-casa" });
    await store.addShare(g, "otra", r, 1, {});

    expect(await store.removeShare(g, "casa", r)).toBe(true);
    expect(await store.shareOwnerOf(r, "casa")).toBeNull();
    expect(await store.shareOwnerOf(r, "otra")).toBe(g);
    expect(await store.removeShare(g, "casa", r)).toBe(false);
  });

  it("las invitaciones pendientes se listan y se anulan sólo por su dueño", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
    await pedir(store, post("/accounts/data", { documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }] }, gonzalo));
    await pedir(store, post("/accounts/invitations", { profileId: "casa", label: "La casa" }, gonzalo));
    const lista = await pedir(store, get("/accounts/invitations", gonzalo));
    expect(lista.body.invitations).toHaveLength(1);
    const id = lista.body.invitations[0].id;

    const g = (await store.accountByEmail("gonzalo@ejemplo.pe")).accountId;
    expect(await store.cancelInvitation("otra-cuenta", id)).toBe(false);
    expect(await store.cancelInvitation(g, id)).toBe(true);
    expect((await pedir(store, get("/accounts/invitations", gonzalo))).body.invitations).toHaveLength(0);
  });

  it("borrar la cuenta la quita con todo lo suyo, y nada de otros", async () => {
    const binding = new SqliteD1TestBinding();
    const store = new D1RelayStore(binding);
    const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
    await alta(store, "rocco@ejemplo.pe");
    await pedir(store, post("/accounts/data", { documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }], registry: { profiles: [] } }, gonzalo));
    const roccoId = (await store.accountByEmail("rocco@ejemplo.pe")).accountId;

    expect((await pedir(store, post("/accounts/me/delete", { password: "una-clave-larga" }, gonzalo))).status).toBe(200);

    const cuenta = (tabla) => binding.database.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n;
    expect(cuenta("account_documents")).toBe(0);
    expect(cuenta("account_registry")).toBe(0);
    expect(await store.accountByEmail("gonzalo@ejemplo.pe")).toBeNull();
    expect((await store.accountById(roccoId))?.email).toBe("rocco@ejemplo.pe");
  });

  it("las cuentas que ya existían antes de la 0004 se dan por verificadas", async () => {
    const binding = new SqliteD1TestBinding(MIGRACIONES.slice(0, 3));
    binding.database.exec("INSERT INTO accounts (account_id, email, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES ('a1', 'vieja@ejemplo.pe', 'h', 's', 210000, 5, 5)");
    binding.database.exec(readFileSync(new URL("../../migrations/0004_verificacion_y_miembros.sql", import.meta.url), "utf8"));
    const store = new D1RelayStore(binding);
    expect((await store.accountByEmail("vieja@ejemplo.pe")).emailVerifiedAt).toBe(5);
  });

  it("recorre alta, invitación, aceptación y casas", async () => {
    const store = new D1RelayStore(new SqliteD1TestBinding());
    const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
    await pedir(store, post("/accounts/data", {
      documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }],
      registry: { profiles: [{ id: "g", name: "Gonzalo", kind: "personal" }, { id: "casa", name: "La casa", kind: "shared", linkedProfileIds: ["g"] }] }
    }, gonzalo));
    const inv = await pedir(store, post("/accounts/invitations", { profileId: "casa", label: "La casa", email: "rocco@ejemplo.pe", inviteeName: "Rocco", inviterName: "Gonzalo" }, gonzalo));
    expect(inv.status).toBe(201);

    const vista = await pedir(store, post("/accounts/invitations/preview", { token: inv.body.token }));
    expect(vista.body).toMatchObject({ label: "La casa", inviterName: "Gonzalo", inviteeEmail: "rocco@ejemplo.pe" });

    const rocco = await alta(store, "rocco@ejemplo.pe");
    const aceptada = await pedir(store, post("/accounts/invitations/accept", { token: inv.body.token, localProfileId: "r", localName: "Personal" }, rocco));
    expect(aceptada.body).toMatchObject({ houseProfileId: "r", memberName: "Rocco" });

    const suyo = await pedir(store, get("/accounts/data", rocco));
    expect(suyo.body.houses).toEqual([{ profileId: "casa", me: "r", meLocal: "r", members: [{ id: "g", name: "Gonzalo" }, { id: "r", name: "Rocco" }] }]);
    const delDueno = await pedir(store, get("/accounts/data", gonzalo));
    expect(delDueno.body.houses).toEqual([{ profileId: "casa", owned: true, members: [{ id: "r", name: "Rocco", email: "rocco@ejemplo.pe" }] }]);
  });
});
