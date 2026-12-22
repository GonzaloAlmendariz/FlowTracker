/* El buzón de Atajos (ADR-0012).
 *
 * Lo que se cuida aquí: que la clave del buzón sólo sirva para dejar gastos y
 * leer la lista del atajo (nunca para leer la cuenta), que cambiarla deje sin
 * efecto la anterior, que un monto sin sentido se rechace en el momento, y
 * que el mismo contrato valga en memoria y en D1.
 */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { D1RelayStore } from "../d1-store.js";
import { handleSyncRequest } from "../protocol.js";
import { CAPTURE_BURST, CAPTURE_MAX_PENDING, CATEGORIA_PARA_DESPUES, fechaEn, fraseDelTotal, leerConstancia, leerMonto, leerResumen, montoEnCentimos, normalizarCaptura, periodoDe, totalDelPeriodo } from "../capture.js";

const origin = "https://flowtracker.example";
/** «Hoy» para las pruebas que leen fechas: la constancia de ejemplo es de este día. */
const HOY = Date.UTC(2026, 11, 20, 15);
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };

const pedir = (path, init = {}) => new Request(`${origin}/api/sync/v1${path}`, {
  ...init,
  headers: { ...(init.origin === false ? {} : { Origin: origin }), ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }
});
const conToken = (token) => ({ Authorization: `Bearer ${token}` });

/* El atajo no manda Origin: Atajos no es un navegador. */
const desdeElAtajo = (path, init = {}) => pedir(path, { ...init, origin: false });

async function alta(store, email = "gonzalo@ejemplo.pe") {
  const r = await handleSyncRequest(pedir("/accounts/register", { method: "POST", body: JSON.stringify({ email, password: "una-clave-larga" }) }), env, store);
  const { devCode } = await r.json();
  const v = await handleSyncRequest(pedir("/accounts/verify", { method: "POST", body: JSON.stringify({ email, code: devCode }) }), env, store);
  return (await v.json()).token;
}

async function crearClave(store, sesion) {
  const r = await handleSyncRequest(pedir("/accounts/capture-key", { method: "POST", headers: conToken(sesion) }), env, store);
  expect(r.status).toBe(201);
  return (await r.json()).key;
}

const dejar = (store, clave, body) => handleSyncRequest(desdeElAtajo("/capture", { method: "POST", body: JSON.stringify(body), headers: conToken(clave) }), env, store);
const pendientes = async (store, sesion) => (await (await handleSyncRequest(pedir("/accounts/captures", { headers: conToken(sesion) }), env, store)).json()).items;

class SqliteStatement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.parameters = []; }
  bind(...parameters) { this.parameters = parameters; return this; }
  async first() { return this.database.prepare(this.sql).get(...this.parameters) ?? null; }
  async run() { const result = this.database.prepare(this.sql).run(...this.parameters); return { meta: { changes: Number(result.changes) } }; }
  async all() { return { results: this.database.prepare(this.sql).all(...this.parameters) }; }
}
class SqliteD1 {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    for (const archivo of ["0001_initial_sync_relay.sql", "0002_accounts.sql", "0003_shared_profiles.sql", "0004_verificacion_y_miembros.sql", "0005_recovery_vaults.sql", "0006_buzon_atajos.sql", "0007_aparatos_conectados.sql", "0008_documentos_grandes_y_copias.sql", "0009_total_del_atajo.sql"]) {
      this.database.exec(readFileSync(new URL(`../../migrations/${archivo}`, import.meta.url), "utf8"));
    }
  }
  prepare(sql) { return new SqliteStatement(this.database, sql); }
  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try { const out = []; for (const s of statements) out.push(await s.run()); this.database.exec("COMMIT"); return out; }
    catch (error) { this.database.exec("ROLLBACK"); throw error; }
  }
}

describe("el monto que manda el atajo", () => {
  it("entiende los formatos de Wallet y de quien escribe", () => {
    expect(leerMonto("S/ 12.50")).toEqual({ monto: "12.50", moneda: "PEN" });
    expect(leerMonto("S/\u00a01,234.90")).toEqual({ monto: "1,234.90", moneda: "PEN" });
    expect(leerMonto("US$ 8.99")).toEqual({ monto: "8.99", moneda: "USD" });
    expect(leerMonto("25,90")).toEqual({ monto: "25,90", moneda: null });
    expect(leerMonto("40 soles")).toEqual({ monto: "40", moneda: "PEN" });
    expect(leerMonto(15.5)).toEqual({ monto: "15.50", moneda: null });
    expect(leerMonto("12.345,67")).toEqual({ monto: "12.345,67", moneda: null });
    expect(leerMonto("1,500")).toEqual({ monto: "1,500", moneda: null });
  });

  it("rechaza lo que no es un monto mayor que cero", () => {
    for (const malo of ["", "abc", "-12", "0", "0,00", "12e3", "S/ -5", "1.2.3", "0.001", "12,345,67", "999999999999", -3, 0, 0.0000001, Number.NaN]) {
      expect(() => leerMonto(malo), String(malo)).toThrow();
    }
  });

  it("la moneda escrita gana al símbolo, y una moneda desconocida es un error", () => {
    expect(normalizarCaptura({ monto: "$ 10", moneda: "PEN" }).moneda).toBe("PEN");
    expect(() => normalizarCaptura({ monto: "10", moneda: "BTC" })).toThrow();
  });

  it("limpia textos, rechaza los demasiado largos y valida la fecha", () => {
    const c = normalizarCaptura({ monto: "10", comercio: "  Tambo\n Larco ", nota: "", fecha: "2026-12-20" }, HOY);
    expect(c).toEqual({ monto: "10", comercio: "Tambo Larco", fecha: "2026-12-20" });
    expect(() => normalizarCaptura({ monto: "10", comercio: "x".repeat(121) })).toThrow();
    expect(() => normalizarCaptura({ monto: "10", fecha: "2026-02-30" })).toThrow();
    expect(() => normalizarCaptura({ monto: "10", comercio: { a: 1 } })).toThrow();
  });
});

/* Textos de constancias escritos a mano con el formato habitual de Yape y Plin,
   como los devuelve «Extraer texto de la imagen». No son constancias reales. */
const YAPE = `¡Yapeaste!
S/ 25
Juan Carlos Pérez R.
20 dic. 2026 | 09:41 a. m.
CÓDIGO DE SEGURIDAD
4 1 7
Datos de la transacción
Nro. de celular
*** *** 123
Destino
Yape
Nro. de operación
03512345`;
const PLIN = `¡Pago exitoso!
S/
18.50
Enviado a
María López
Fecha y hora
19/12/2026 08:15 p.m.
Código de operación: PL98765432
Plin`;

describe("la constancia leída de una captura", () => {
  it("saca monto, a quién, fecha, operación y medio de Yape", () => {
    expect(leerConstancia(YAPE, HOY)).toEqual({ medio: "Yape", monto: "25", moneda: "PEN", comercio: "Juan Carlos Pérez R.", fecha: "2026-12-20", operacion: "03512345" });
  });

  it("y de Plin, aunque el símbolo quede en otra línea", () => {
    expect(leerConstancia(PLIN, HOY)).toEqual({ medio: "Plin", monto: "18.50", moneda: "PEN", comercio: "María López", fecha: "2026-12-19", operacion: "PL98765432" });
  });

  it("salta la comisión en cero y no toma un celular por nombre", () => {
    const c = leerConstancia("Comisión S/ 0.00\nS/ 40.00\n987 654 321\nDestino Plin");
    expect(c).toMatchObject({ monto: "40.00", medio: "Plin" });
    expect(c.comercio).toBeUndefined();
  });

  it("lo explícito gana al texto, y el texto no se guarda", () => {
    const c = normalizarCaptura({ texto: YAPE, categoria: "Taxi", comercio: "Taxi de Juan" });
    expect(c).toMatchObject({ monto: "25", comercio: "Taxi de Juan", categoria: "Taxi", operacion: "03512345", medio: "Yape" });
    expect(c).not.toHaveProperty("texto");
  });

  it("sin monto en el texto, lo dice", () => {
    expect(() => normalizarCaptura({ texto: "una foto de mi gato" })).toThrow(/monto/);
  });
});

for (const [nombre, nuevoStore] of [["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new SqliteD1())]]) {
  describe(`el buzón (${nombre})`, () => {
    it("recorre el camino entero: clave, gasto, lista y borrado", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      expect(clave).toMatch(/^fta_[A-Za-z0-9_-]{43}$/);

      const r = await dejar(store, clave, { monto: "S/ 12.50", comercio: "Tambo", tarjeta: "BCP Visa" });
      expect(r.status).toBe(201);
      expect((await r.json()).mensaje).toBe("Listo: S/ 12.50 en Tambo. Revísalo en FlowTracker.");

      const items = await pendientes(store, sesion);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ monto: "12.50", moneda: "PEN", comercio: "Tambo", tarjeta: "BCP Visa" });

      const estado = await (await handleSyncRequest(pedir("/accounts/capture-key", { headers: conToken(sesion) }), env, store)).json();
      expect(estado.active).toBe(true);
      expect(estado.lastUsedAt).toBeTruthy();

      const borrar = await handleSyncRequest(pedir(`/accounts/captures/${items[0].id}`, { method: "DELETE", headers: conToken(sesion) }), env, store);
      expect(borrar.status).toBe(204);
      expect(await pendientes(store, sesion)).toEqual([]);
    });

    it("frena los envíos seguidos aunque la app vacíe el buzón entre uno y otro", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      for (let i = 0; i < CAPTURE_BURST.max; i += 1) {
        expect((await dejar(store, clave, { monto: String(i + 1) })).status).toBe(201);
        if (i % 10 === 0) {
          for (const item of await pendientes(store, sesion)) {
            await handleSyncRequest(pedir(`/accounts/captures/${item.id}/delete`, { method: "POST", headers: conToken(sesion) }), env, store);
          }
        }
      }
      const de_mas = await dejar(store, clave, { monto: "1" });
      expect(de_mas.status).toBe(429);
      expect((await de_mas.json()).mensaje).toMatch(/demasiados gastos seguidos/);
    });

    it("rechaza con un mensaje claro una fecha en el futuro o de hace años", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const futura = await dejar(store, clave, { monto: "5", fecha: "2099-01-01" });
      expect(futura.status).toBe(400);
      expect((await futura.json()).mensaje).toMatch(/futuro/);
      const vieja = await dejar(store, clave, { monto: "5", fecha: "2001-01-01" });
      expect((await vieja.json()).mensaje).toMatch(/más de un año/);
    });

    it("sólo el primero que lo saca del buzón recibe el visto bueno para anotarlo", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      await dejar(store, clave, { monto: "9" });
      const [item] = await pendientes(store, sesion);
      const sacar = () => handleSyncRequest(pedir(`/accounts/captures/${item.id}/delete`, { method: "POST", headers: conToken(sesion) }), env, store);
      expect((await sacar()).status).toBe(204);
      const segunda = await sacar();
      expect(segunda.status).toBe(404);
      expect((await segunda.json()).error.code).toBe("capture-gone");
    });

    it("el mismo pago dos veces seguidas queda una sola vez", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const primera = await (await dejar(store, clave, { monto: "S/ 12.50", comercio: "Tambo", tarjeta: "BCP Visa" })).json();
      const segunda = await dejar(store, clave, { monto: "S/ 12.50", comercio: "Tambo", tarjeta: "BCP Visa" });
      expect(segunda.status).toBe(200);
      const cuerpo = await segunda.json();
      expect(cuerpo).toMatchObject({ id: primera.id, repetido: true });
      // Otro comercio u otro monto sí es otro gasto.
      expect((await dejar(store, clave, { monto: "S/ 12.50", comercio: "Oxxo", tarjeta: "BCP Visa" })).status).toBe(201);
      // Sin tarjeta (Gasto rápido), dos cafés iguales seguidos son dos gastos.
      expect((await dejar(store, clave, { monto: "8", categoria: "Comida" })).status).toBe(201);
      expect((await dejar(store, clave, { monto: "8", categoria: "Comida" })).status).toBe(201);
      expect(await pendientes(store, sesion)).toHaveLength(4);
    });

    it("la misma constancia compartida otra vez no entra de nuevo", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const primera = await (await dejar(store, clave, { texto: YAPE })).json();
      // Otra lectura del texto, con la hora distinta: misma operación.
      const otra = await dejar(store, clave, { texto: YAPE.replace("09:41", "09:42"), categoria: "Taxi" });
      expect(otra.status).toBe(200);
      expect((await otra.json()).id).toBe(primera.id);
      const [item] = await pendientes(store, sesion);
      expect(item).toMatchObject({ monto: "25", comercio: "Juan Carlos Pérez R.", operacion: "03512345", medio: "Yape" });
      expect(item).not.toHaveProperty("texto");
    });

    it("la dirección personal lleva la clave dentro: sin encabezados", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const r = await handleSyncRequest(desdeElAtajo(`/capture/${clave}`, { method: "POST", body: JSON.stringify({ monto: "3.50" }) }), env, store);
      expect(r.status).toBe(201);
      const lista = await handleSyncRequest(desdeElAtajo(`/capture/${clave}/categories`), env, store);
      expect(lista.status).toBe(200);
      const falsa = `fta_${"A".repeat(43)}`;
      expect((await handleSyncRequest(desdeElAtajo(`/capture/${falsa}`, { method: "POST", body: JSON.stringify({ monto: "1" }) }), env, store)).status).toBe(401);
    });

    it("la clave del buzón no abre la cuenta", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      for (const ruta of ["/accounts/data", "/accounts/me", "/accounts/captures"]) {
        const r = await handleSyncRequest(pedir(ruta, { headers: conToken(clave) }), env, store);
        expect(r.status, ruta).toBe(401);
      }
    });

    it("cambiar la clave deja sin efecto la anterior, y apagarla también", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const vieja = await crearClave(store, sesion);
      const nueva = await crearClave(store, sesion);
      expect((await dejar(store, vieja, { monto: "5" })).status).toBe(401);
      expect((await dejar(store, nueva, { monto: "5" })).status).toBe(201);

      await handleSyncRequest(pedir("/accounts/capture-key", { method: "DELETE", headers: conToken(sesion) }), env, store);
      expect((await dejar(store, nueva, { monto: "5" })).status).toBe(401);
    });

    it("los errores traen `mensaje` en palabras simples, para el aviso del atajo", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      await crearClave(store, sesion);
      const vieja = `fta_${"B".repeat(43)}`;
      const r = await handleSyncRequest(desdeElAtajo(`/capture/${vieja}`, { method: "POST", body: JSON.stringify({ monto: "5" }) }), env, store);
      expect(r.status).toBe(401);
      const cuerpo = await r.json();
      expect(cuerpo.mensaje).toMatch(/ya no está conectado/);
      expect(cuerpo.mensaje).not.toMatch(/clave|buzón/);
    });

    it("un ingreso y un traslado llegan por su ruta, marcados, y no suman al total de gastos", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const mandar = (ruta, monto) => handleSyncRequest(desdeElAtajo(`/capture/${clave}/${ruta}`, { method: "POST", body: JSON.stringify({ monto, medio: "Yape" }) }), env, store);
      const ingreso = await mandar("ingreso", 50);
      expect(ingreso.status).toBe(201);
      expect((await ingreso.json()).mensaje).toBe("Listo: ingreso de S/ 50.00. Revísalo en FlowTracker.");
      expect((await (await mandar("traslado", 80)).json()).mensaje).toBe("Listo: S/ 80.00 entre tus cuentas. Revísalo en FlowTracker.");
      expect((await mandar("otra", 10)).status).toBe(404);
      const items = await pendientes(store, sesion);
      expect(items.map((i) => i.tipo).sort()).toEqual(["ingreso", "traslado"]);
      const total = totalDelPeriodo({ desde: "2000-01-01", hasta: "2999-12-31", diaDeInicio: 1, base: "PEN", gastado: { PEN: 100 } }, items.map((i) => ({ id: i.id, receivedAt: i.receivedAt, payload: JSON.stringify(i) })), Date.now());
      expect(total.totales).toEqual({ PEN: 100 });
    });

    it("un monto sin sentido vuelve con un motivo que el atajo puede mostrar", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const r = await dejar(store, clave, { monto: "hola" });
      expect(r.status).toBe(400);
      expect((await r.json()).error.message).toMatch(/monto/);
      expect(await pendientes(store, sesion)).toEqual([]);
    });

    it("cada cuenta ve sólo su buzón", async () => {
      const store = nuevoStore();
      const gonzalo = await alta(store, "gonzalo@ejemplo.pe");
      const otra = await alta(store, "otra@ejemplo.pe");
      const clave = await crearClave(store, gonzalo);
      await dejar(store, clave, { monto: "7" });
      expect(await pendientes(store, otra)).toEqual([]);
      const [item] = await pendientes(store, gonzalo);
      await handleSyncRequest(pedir(`/accounts/captures/${item.id}`, { method: "DELETE", headers: conToken(otra) }), env, store);
      expect(await pendientes(store, gonzalo)).toHaveLength(1);
    });

    it("la lista de un toque: la app la sube y el atajo la lee", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const subir = await handleSyncRequest(pedir("/accounts/capture-key/categories", {
        method: "POST", headers: conToken(sesion), body: JSON.stringify({ categories: ["🍔 Comida", "🚕 Taxi", "🍔 Comida", ""] })
      }), env, store);
      expect(subir.status).toBe(204);
      const leer = await handleSyncRequest(desdeElAtajo("/capture/categories", { headers: conToken(clave) }), env, store);
      expect(await leer.json()).toEqual({ categorias: ["🍔 Comida", "🚕 Taxi"] });
      // Cambiar la clave no borra la lista.
      const nueva = await crearClave(store, sesion);
      expect(await (await handleSyncRequest(desdeElAtajo("/capture/categories", { headers: conToken(nueva) }), env, store)).json()).toEqual({ categorias: ["🍔 Comida", "🚕 Taxi"] });
    });

    it("la misma constancia mandada dos veces a la vez entra una sola vez", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      /* Los dos miran «¿ya está?» antes de que cualquiera guarde: el peor caso. */
      const mirar = store.captureIdByOperation.bind(store);
      let miraron = 0;
      let soltar;
      const barrera = new Promise((r) => { soltar = r; });
      store.captureIdByOperation = async (...args) => {
        const visto = await mirar(...args);
        if (++miraron === 2) soltar();
        await barrera;
        return visto;
      };
      const [a, b] = await Promise.all([dejar(store, clave, { texto: YAPE }), dejar(store, clave, { texto: YAPE })]);
      expect([a.status, b.status].sort()).toEqual([200, 201]);
      expect(await pendientes(store, sesion)).toHaveLength(1);
    });

    it("la lista del atajo nunca llega vacía ni como error que Atajos no sepa mostrar", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      // Sin categorías subidas todavía: una opción para elegir después.
      const sinLista = await (await handleSyncRequest(desdeElAtajo(`/capture/${clave}/categories`), env, store)).json();
      expect(sinLista).toEqual({ categorias: [CATEGORIA_PARA_DESPUES] });
      // Elegirla manda el gasto sin categoría.
      await dejar(store, clave, { monto: "4", categoria: CATEGORIA_PARA_DESPUES });
      const [item] = await pendientes(store, sesion);
      expect(item).not.toHaveProperty("categoria");
      // Con el atajo desconectado, la única opción dice el problema y el envío lo repite.
      const falsa = `fta_${"B".repeat(43)}`;
      const r = await handleSyncRequest(desdeElAtajo(`/capture/${falsa}/categories`), env, store);
      expect(r.status).toBe(200);
      const cuerpo = await r.json();
      expect(cuerpo.categorias).toHaveLength(1);
      expect(cuerpo.categorias[0]).toMatch(/ya no está conectado/);
    });

    it("lleno, el buzón lo dice en vez de seguir guardando", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const { accountId } = await store.captureKeyByHash(await (await import("../accounts.js")).hashToken(clave));
      for (let i = 0; i < CAPTURE_MAX_PENDING; i += 1) {
        await store.addCaptureItem(accountId, { id: `item${String(i).padStart(12, "0")}`, payload: "{\"monto\":\"1\"}", receivedAt: i }, CAPTURE_MAX_PENDING);
      }
      const r = await dejar(store, clave, { monto: "5" });
      expect(r.status).toBe(429);
    });

    it("el total del mes empieza apagado y sólo se enciende a pedido", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      const total = () => handleSyncRequest(desdeElAtajo("/capture/total", { headers: conToken(clave) }), env, store);

      // Apagado: el aviso no dice nada del mes, y «¿Cuánto llevo?» dice que está apagado.
      expect((await (await dejar(store, clave, { monto: "12.50" })).json()).mensaje).toBe("Listo: S/ 12.50. Revísalo en FlowTracker.");
      expect((await (await total()).json()).mensaje).toMatch(/está apagado/);
      const estado = async () => (await (await handleSyncRequest(pedir("/accounts/capture-key", { headers: conToken(sesion) }), env, store)).json()).total;
      expect(await estado()).toBe(false);

      // Lo que sube la app con el total apagado no se guarda.
      const hoy = fechaEn("America/Lima", Date.now());
      const { desde, hasta } = periodoDe(hoy, 1);
      const resumen = { desde, hasta, diaDeInicio: 1, base: "PEN", gastado: { PEN: 100_000 }, zona: "America/Lima" };
      const subir = (r) => handleSyncRequest(pedir("/accounts/capture-key/summary", { method: "POST", headers: conToken(sesion), body: JSON.stringify({ resumen: r }) }), env, store);
      expect((await subir(resumen)).status).toBe(204);
      expect((await (await total()).json()).mensaje).toMatch(/está apagado/);

      // Encendido: suma el libro y lo que espera en el buzón.
      const encender = (activo, r) => handleSyncRequest(pedir("/accounts/capture-key/total", { method: "POST", headers: conToken(sesion), body: JSON.stringify({ activo, resumen: r }) }), env, store);
      expect((await encender(true, resumen)).status).toBe(204);
      expect(await estado()).toBe(true);
      expect((await (await total()).json()).mensaje).toBe("Este mes llevas S/ 1,012.50.");
      expect((await (await dejar(store, clave, { monto: "7", categoria: "Taxi" })).json()).mensaje).toBe("Listo: S/ 7 en Taxi. Este mes llevas S/ 1,019.50.");

      // Con el total encendido, lo que sube la app sí se guarda.
      await subir({ ...resumen, gastado: { PEN: 200_000 } });
      expect((await (await total()).json()).mensaje).toBe("Este mes llevas S/ 2,019.50.");

      // Un enlace nuevo lo vuelve a apagar: puede ser que el viejo lo tuviera alguien más.
      const otra = await crearClave(store, sesion);
      expect(await estado()).toBe(false);
      const conOtra = await handleSyncRequest(desdeElAtajo("/capture/total", { headers: conToken(otra) }), env, store);
      expect((await conOtra.json()).mensaje).toMatch(/está apagado/);
    });

    it("encendido sin datos todavía pide abrir la app, y con un enlace viejo dice por qué", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      await handleSyncRequest(pedir("/accounts/capture-key/total", { method: "POST", headers: conToken(sesion), body: JSON.stringify({ activo: true }) }), env, store);
      const r = await handleSyncRequest(desdeElAtajo("/capture/total", { headers: conToken(clave) }), env, store);
      expect((await r.json()).mensaje).toMatch(/Abre FlowTracker una vez/);
      // El gasto entra igual, sin total en el aviso.
      expect((await (await dejar(store, clave, { monto: "3" })).json()).mensaje).toBe("Listo: S/ 3. Revísalo en FlowTracker.");

      const vieja = "fta_" + "A".repeat(43);
      const sinClave = await handleSyncRequest(desdeElAtajo(`/capture/${vieja}/total`), env, store);
      expect(sinClave.status).toBe(200);
      expect((await sinClave.json()).mensaje).toMatch(/ya no está conectado/);
    });

    it("un resumen mal armado no se guarda", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      await crearClave(store, sesion);
      const r = await handleSyncRequest(pedir("/accounts/capture-key/summary", { method: "POST", headers: conToken(sesion), body: JSON.stringify({ resumen: { desde: "2026-02-30" } }) }), env, store);
      expect(r.status).toBe(400);
    });

    it("la limpieza se lleva lo viejo y borrar la cuenta se lleva el buzón", async () => {
      const store = nuevoStore();
      const sesion = await alta(store);
      const clave = await crearClave(store, sesion);
      await dejar(store, clave, { monto: "5" });
      await store.purgeExpired(Date.now() + 61 * 86_400_000);
      expect(await pendientes(store, sesion)).toEqual([]);

      await dejar(store, clave, { monto: "6" });
      await handleSyncRequest(pedir("/accounts/me/delete", { method: "POST", headers: conToken(sesion), body: JSON.stringify({ password: "una-clave-larga" }) }), env, store);
      expect((await dejar(store, clave, { monto: "5" })).status).toBe(401);
    });
  });
}

describe("el total del mes", () => {
  const AHORA = Date.UTC(2026, 11, 20, 15); // 20 dic. 10:00 en Lima

  it("lee los montos como los guarda el buzón, en céntimos", () => {
    expect(montoEnCentimos("12.50")).toBe(1250);
    expect(montoEnCentimos("12,5")).toBe(1250);
    expect(montoEnCentimos("1,234.90")).toBe(123_490);
    expect(montoEnCentimos("1.234,90")).toBe(123_490);
    expect(montoEnCentimos("7")).toBe(700);
    expect(montoEnCentimos("1.2.3")).toBeNull();
  });

  it("sabe en qué periodo cae un día, también si el mes empieza el 15 o el 31", () => {
    expect(periodoDe("2026-12-20", 1)).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(periodoDe("2026-12-20", 15)).toEqual({ desde: "2026-12-15", hasta: "2027-01-14" });
    expect(periodoDe("2026-12-10", 15)).toEqual({ desde: "2026-11-15", hasta: "2026-12-14" });
    expect(periodoDe("2026-02-28", 31)).toEqual({ desde: "2026-02-28", hasta: "2026-03-30" });
    expect(periodoDe("2026-01-05", 15)).toEqual({ desde: "2025-12-15", hasta: "2026-01-14" });
  });

  it("dice el total en palabras, con cada moneda aparte", () => {
    expect(fraseDelTotal({ desde: "2026-12-01", diaDeInicio: 1, base: "PEN", totales: { PEN: 123_450 } })).toBe("Este mes llevas S/ 1,234.50.");
    expect(fraseDelTotal({ desde: "2026-12-15", diaDeInicio: 15, base: "PEN", totales: { USD: 2_000, PEN: 5_000 } })).toBe("Desde el 15 de diciembre llevas S/ 50.00 y US$ 20.00.");
    expect(fraseDelTotal({ desde: "2026-12-01", diaDeInicio: 1, base: "PEN", totales: {} })).toBe("Este mes llevas S/ 0.00.");
  });

  it("suma lo que espera en el buzón del mismo periodo y nada de otro", () => {
    const resumen = leerResumen({ desde: "2026-12-01", hasta: "2026-12-31", diaDeInicio: 1, base: "PEN", gastado: { PEN: 10_000 }, zona: "America/Lima" });
    const items = [
      { payload: JSON.stringify({ monto: "5" }), receivedAt: AHORA },
      { payload: JSON.stringify({ monto: "3", moneda: "USD" }), receivedAt: AHORA },
      { payload: JSON.stringify({ monto: "99", fecha: "2026-11-30" }), receivedAt: AHORA },
      { payload: "no es json", receivedAt: AHORA }
    ];
    expect(totalDelPeriodo(resumen, items, AHORA)?.totales).toEqual({ PEN: 10_500, USD: 300 });
  });

  it("no suma dos veces un gasto que el libro ya tiene y el buzón todavía no limpió", () => {
    const resumen = leerResumen({ desde: "2026-12-01", hasta: "2026-12-31", diaDeInicio: 1, base: "PEN", gastado: { PEN: 10_500 }, incluidos: ["ya"] });
    const items = [
      { id: "ya", payload: JSON.stringify({ monto: "5" }), receivedAt: AHORA },
      { id: "nuevo", payload: JSON.stringify({ monto: "2" }), receivedAt: AHORA }
    ];
    expect(totalDelPeriodo(resumen, items, AHORA)?.totales).toEqual({ PEN: 10_700 });
    expect(leerResumen({ desde: "2026-12-01", hasta: "2026-12-31", diaDeInicio: 1, base: "PEN", gastado: {}, incluidos: ["../x"] })).toBeNull();
  });

  it("si cambió el mes y la app no se abrió, cuenta sólo lo nuevo", () => {
    const resumen = leerResumen({ desde: "2026-11-01", hasta: "2026-11-30", diaDeInicio: 1, base: "PEN", gastado: { PEN: 999_999 } });
    const items = [{ payload: JSON.stringify({ monto: "4" }), receivedAt: AHORA }];
    expect(totalDelPeriodo(resumen, items, AHORA)).toMatchObject({ desde: "2026-12-01", totales: { PEN: 400 } });
  });

  it("no acepta un resumen con monedas, fechas o zonas raras", () => {
    const bueno = { desde: "2026-12-01", hasta: "2026-12-31", diaDeInicio: 1, base: "PEN", gastado: { PEN: 1 } };
    expect(leerResumen(bueno)?.zona).toBe("America/Lima");
    expect(leerResumen({ ...bueno, gastado: { BTC: 1 } })).toBeNull();
    expect(leerResumen({ ...bueno, gastado: { PEN: 1.5 } })).toBeNull();
    expect(leerResumen({ ...bueno, hasta: "2026-11-01" })).toBeNull();
    expect(leerResumen({ ...bueno, diaDeInicio: 0 })).toBeNull();
    expect(leerResumen({ ...bueno, zona: "../../etc" })?.zona).toBe("America/Lima");
  });
});
