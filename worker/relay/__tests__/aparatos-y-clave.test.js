/* Contraseña más exigente, freno adentro y aparatos conectados. Contra el
 * almacén en memoria y contra SQL de verdad: las dos versiones del contrato. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deviceLabel, passwordProblem } from "../accounts.js";
import { D1RelayStore } from "../d1-store.js";
import { MemoryRelayStore } from "../memory-store.js";
import { handleSyncRequest } from "../protocol.js";

const origin = "https://flowtracker.example";
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const APP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) FlowTracker/3.3.12 Chrome/143.0.0.0 Electron/43.1.1 Safari/537.36";
const CLAVE = "tres-palabras-sueltas";

const d1 = () => {
  const db = new DatabaseSync(":memory:");
  const carpeta = new URL("../../migrations/", import.meta.url);
  for (const f of readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, carpeta), "utf8"));
  const prep = (sql, args = []) => ({
    bind: (...a) => prep(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } })
  });
  return new D1RelayStore({ prepare: prep, batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } });
};

const cliente = (store) => async (metodo, ruta, { cuerpo, token, ua } = {}) => {
  const r = await handleSyncRequest(new Request(`${origin}/api/sync/v1/accounts${ruta}`, {
    method: metodo,
    headers: { Origin: origin, ...(cuerpo ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ua ? { "User-Agent": ua } : {}) },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {})
  }), env, store);
  return { status: r.status, cuerpo: r.status === 204 ? null : await r.json() };
};
const alta = async (pedir, email, ua) => {
  const { cuerpo } = await pedir("POST", "/register", { cuerpo: { email, password: CLAVE } });
  return (await pedir("POST", "/verify", { cuerpo: { email, code: cuerpo.devCode }, ua })).cuerpo.token;
};

describe("qué contraseña se acepta", () => {
  it.each(["corta", "12345678", "123456789012", "20261221", "aaaaaaaa", "abcdefgh", "98765432", "password", "Contraseña123!", "Peru2026", "FlowTracker1", "qwertyuiop", "abababab"])("rechaza %s", (clave) => {
    expect(passwordProblem(clave, "ana@prueba.pe")).toBeTruthy();
  });
  it("rechaza el propio correo", () => {
    expect(passwordProblem("gonzalo@prueba.pe", "gonzalo@prueba.pe")).toMatch(/correo/);
    expect(passwordProblem("Gonzalo99", "gonzalo@prueba.pe")).toMatch(/correo/);
  });
  it.each([CLAVE, "una-clave-larga", "mesa roja viento", "Kx7#pLq2", "gatopardo88"])("acepta %s", (clave) => {
    expect(passwordProblem(clave, "ana@prueba.pe")).toBeNull();
  });
});

describe("de qué aparato es una sesión", () => {
  it("lo dice sin más detalle que el necesario", () => {
    expect([IPHONE, MAC, APP, "", "curl/8"].map(deviceLabel)).toEqual(["iPhone, Safari", "Mac, Chrome", "App de Mac", null, null]);
  });
});

describe.each([["en memoria", () => new MemoryRelayStore()], ["en SQL", d1]])("aparatos y freno, %s", (_n, crear) => {
  it("lista los aparatos y cierra sólo el elegido", async () => {
    const pedir = cliente(crear());
    const mac = await alta(pedir, "ana@prueba.pe", MAC);
    const tel = (await pedir("POST", "/login", { cuerpo: { email: "ana@prueba.pe", password: CLAVE }, ua: IPHONE })).cuerpo.token;
    const app = (await pedir("POST", "/login", { cuerpo: { email: "ana@prueba.pe", password: CLAVE }, ua: APP })).cuerpo.token;
    const { cuerpo } = await pedir("GET", "/sessions", { token: mac, ua: MAC });
    expect(cuerpo.sessions.map((s) => s.device).sort()).toEqual(["App de Mac", "Mac, Chrome", "iPhone, Safari"]);
    expect(cuerpo.sessions.filter((s) => s.current).map((s) => s.device)).toEqual(["Mac, Chrome"]);
    expect(JSON.stringify(cuerpo)).not.toContain(tel);

    const perdido = cuerpo.sessions.find((s) => s.device === "iPhone, Safari").id;
    // El id de la lista no abre nada.
    expect((await pedir("GET", "/me", { token: perdido })).status).toBe(401);
    expect((await pedir("DELETE", `/sessions/${perdido}`, { token: mac })).status).toBe(200);
    expect((await pedir("GET", "/data", { token: tel })).status).toBe(401);
    expect((await pedir("GET", "/data", { token: app })).status).toBe(200);
    expect((await pedir("DELETE", `/sessions/${perdido}`, { token: mac })).status).toBe(404);
  });

  it("nadie ve ni cierra los aparatos de otra cuenta", async () => {
    const pedir = cliente(crear());
    const ana = await alta(pedir, "ana@prueba.pe", MAC);
    const beto = await alta(pedir, "beto@prueba.pe", IPHONE);
    const idDeAna = (await pedir("GET", "/sessions", { token: ana })).cuerpo.sessions[0].id;
    expect((await pedir("GET", "/sessions", { token: beto })).cuerpo.sessions).toHaveLength(1);
    expect((await pedir("DELETE", `/sessions/${idDeAna}`, { token: beto })).status).toBe(404);
    expect((await pedir("GET", "/data", { token: ana })).status).toBe(200);
    expect((await pedir("GET", "/sessions")).status).toBe(401);
  });

  it("con la sesión abierta tampoco se prueban contraseñas sin límite, y la entrada sigue libre", async () => {
    const pedir = cliente(crear());
    const token = await alta(pedir, "ana@prueba.pe", MAC);
    const estados = [];
    for (let i = 0; i < 9; i += 1) estados.push((await pedir("POST", i % 2 ? "/me/delete" : "/password", { token, cuerpo: { current: `mala-${i}`, password: i % 2 ? `mala-${i}` : "otras-tres-palabras" } })).status);
    expect(estados).toEqual([...Array(8).fill(401), 429]);
    // Ni con la correcta mientras dura el freno.
    expect((await pedir("POST", "/password", { token, cuerpo: { current: CLAVE, password: "otras-tres-palabras" } })).status).toBe(429);
    expect((await pedir("POST", "/login", { cuerpo: { email: "ana@prueba.pe", password: CLAVE } })).status).toBe(200);
  }, 20_000);

  it("una contraseña fácil no se acepta al crear ni al cambiar, y quien ya la tenía sigue entrando", async () => {
    const store = crear();
    const pedir = cliente(store);
    expect((await pedir("POST", "/register", { cuerpo: { email: "z@prueba.pe", password: "12345678" } })).cuerpo.error.code).toBe("weak-password");
    const token = await alta(pedir, "ana@prueba.pe", MAC);
    const r = await pedir("POST", "/password", { token, cuerpo: { current: CLAVE, password: "contraseña1" } });
    expect([r.status, r.cuerpo.error.code]).toEqual([400, "weak-password"]);
    const { derivePassword } = await import("../accounts.js");
    const cuenta = await store.accountByEmail("ana@prueba.pe");
    await store.setPassword(cuenta.accountId, await derivePassword("12345678"), Date.now());
    expect((await pedir("POST", "/login", { cuerpo: { email: "ana@prueba.pe", password: "12345678" } })).status).toBe(200);
  });
});
