/* El espejo en IndexedDB repone lo que falte en localStorage al arrancar: es
 * lo que salva el libro si el navegador vacía localStorage. Pero la sesión de
 * la cuenta y los códigos de un solo uso no son datos del libro: si el espejo
 * los guarda, cerrar sesión o canjear una invitación se deshacía en la
 * siguiente recarga, y el token quedaba en disco aunque se pidiera «no
 * recordar». */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* Como el motor de Safari al recargar: el pedido no contesta ni falla. */
let escrituraColgada = false;
let lecturaColgada = false;
const soltar: (() => void)[] = [];
const filas = new Map<string, { key: string; value?: string; deleted?: boolean }>();
vi.mock("dexie", () => {
  const tabla = {
    put: async (fila: { key: string }) => { if (escrituraColgada) await new Promise(() => {}); filas.set(fila.key, fila as never); },
    delete: async (key: string) => { filas.delete(key); },
    bulkDelete: async (keys: string[]) => { keys.forEach((k) => filas.delete(k)); },
    toArray: async () => {
      const leidas = [...filas.values()];
      if (lecturaColgada) { await new Promise<void>((r) => { soltar.push(r); }); }
      return leidas;
    }
  };
  /* Como el de verdad, las tablas aparecen al declarar el esquema, después
     de que la subclase inicializa sus campos. */
  class Dexie {
    constructor(_nombre: string) {}
    version() { return { stores: (esquema: Record<string, string>) => { for (const t of Object.keys(esquema)) (this as Record<string, unknown>)[t] = tabla; } }; }
  }
  return { default: Dexie };
});

/* Como el de verdad: cada clave es una propiedad propia, así que
   `Object.keys(localStorage)` las lista y los métodos no. */
class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
const local = new Almacen();
vi.stubGlobal("localStorage", local);
vi.stubGlobal("sessionStorage", new Almacen());

const SESION = "flowtracker.v3.account";
const INVITACION = "flowtracker.v3.account.invitation";

describe("el espejo de IndexedDB", () => {
  beforeEach(() => { filas.clear(); local.clear(); escrituraColgada = false; lecturaColgada = false; soltar.length = 0; });
  afterEach(() => { vi.useRealTimers(); });

  it("repone el libro si localStorage se vació", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    localStorage.setItem("flowtracker.v3.profile.p1", "{\"libro\":1}");
    await hydrateFromDexie();
    local.clear();

    await hydrateFromDexie();

    expect(localStorage.getItem("flowtracker.v3.profile.p1")).toBe("{\"libro\":1}");
  });

  it("no guarda la sesión: cerrar sesión no se deshace al recargar", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    const { clearSession } = await import("../../account/session");
    localStorage.setItem(SESION, JSON.stringify({ token: "T", email: "a@b.pe", expiresAt: Date.now() + 1e9 }));
    await hydrateFromDexie();

    clearSession();
    await hydrateFromDexie();

    expect(localStorage.getItem(SESION)).toBeNull();
    expect([...filas.keys()].some((k) => k.startsWith(SESION))).toBe(false);
  });

  it("no guarda el código de una invitación ya canjeada", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    const { clearInvitationToken, takeInvitationToken } = await import("../../account/session");
    localStorage.setItem(INVITACION, "codigo");
    await hydrateFromDexie();

    clearInvitationToken();
    await hydrateFromDexie();

    expect(takeInvitationToken()).toBe("");
  });

  it("no guarda el registro a medio escribir: guardarlo o descartarlo no se deshace al recargar", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    const { guardarPendiente, olvidarPendiente, leerPendiente } = await import("../../lib/registroPendiente");
    guardarPendiente("ana", { type: "expense", amount: "35" });
    await hydrateFromDexie();

    olvidarPendiente();
    await hydrateFromDexie();

    expect(leerPendiente("ana")).toBeUndefined();
  });

  /* E5 · «localStorage manda» no puede valer para un valor que ni siquiera
     se lee: copiaba el libro corrupto sobre la copia buena del espejo, y la
     única copia sana se perdía. */
  it("un libro corrupto en localStorage no pisa la copia buena: se repara desde el espejo", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    const clave = "flowtracker.v3.profile.p1";
    filas.set(clave, { key: clave, value: "{\"libro\":\"bueno\"}", deleted: false });
    localStorage.setItem(clave, "{roto");

    await hydrateFromDexie();

    expect(filas.get(clave)?.value).toBe("{\"libro\":\"bueno\"}");
    expect(localStorage.getItem(clave)).toBe("{\"libro\":\"bueno\"}");
  });

  it("y borra del espejo la sesión que una versión anterior dejó guardada", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    filas.set(SESION, { key: SESION, value: "{\"token\":\"viejo\"}", deleted: false });

    await hydrateFromDexie();

    expect(localStorage.getItem(SESION)).toBeNull();
    await vi.waitFor(() => expect(filas.has(SESION)).toBe(false));
  });

  const REGISTRO = "flowtracker.v3.registry";
  const LIBRO = "flowtracker.v3.profile.p1";
  const conLibros = () => {
    localStorage.setItem(REGISTRO, JSON.stringify({ profiles: [{ id: "p1" }] }));
    localStorage.setItem(LIBRO, "{\"libro\":\"de hoy\"}");
  };
  /** Avanza el reloj y dice si la app ya abrió. */
  const abre = async (arranque: Promise<void>, ms: number) => {
    let listo = false;
    void arranque.then(() => { listo = true; });
    await vi.advanceTimersByTimeAsync(ms);
    return listo;
  };

  it("si la copia no contesta, la app abre con los libros de localStorage, y lo que llegue tarde no los toca", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    vi.useFakeTimers();
    conLibros();
    filas.set(LIBRO, { key: LIBRO, value: "{\"libro\":\"viejo\"}" });
    filas.set("flowtracker.v3.profile.p2", { key: "flowtracker.v3.profile.p2", value: "{}" });
    lecturaColgada = true;

    expect(await abre(hydrateFromDexie(), 1_500)).toBe(true);
    soltar.forEach((r) => r());
    await vi.advanceTimersByTimeAsync(5_000);

    expect(localStorage.getItem(LIBRO)).toBe("{\"libro\":\"de hoy\"}");
    expect(localStorage.getItem("flowtracker.v3.profile.p2")).toBeNull();
    expect(filas.get(LIBRO)?.value).toBe("{\"libro\":\"viejo\"}");
  });

  it.each([
    ["localStorage está vacío", () => {}],
    ["solo queda una preferencia", () => localStorage.setItem("flowtracker.tema", "dark")],
    ["falta el libro de un perfil", () => { conLibros(); localStorage.removeItem(LIBRO); }],
    ["el libro no se lee", () => { conLibros(); localStorage.setItem(LIBRO, "{roto"); }]
  ])("si %s, espera a la copia y la repone", async (_caso, dejar) => {
    const { hydrateFromDexie } = await import("../dexie");
    vi.useFakeTimers();
    dejar();
    filas.set(REGISTRO, { key: REGISTRO, value: "{\"profiles\":[{\"id\":\"p1\"}]}" });
    filas.set(LIBRO, { key: LIBRO, value: "{\"libro\":\"bueno\"}" });
    lecturaColgada = true;

    const arranque = hydrateFromDexie();
    expect(await abre(arranque, 60_000)).toBe(false);
    soltar.forEach((r) => r());
    expect(await abre(arranque, 0)).toBe(true);
    expect(localStorage.getItem(LIBRO)).toBe("{\"libro\":\"bueno\"}");
    expect(filas.get(LIBRO)?.value).toBe("{\"libro\":\"bueno\"}");
  });

  // Va al final: esa escritura no termina nunca y deja ocupada la cola de su clave.
  it("una escritura que no termina no detiene la apertura", async () => {
    const { hydrateFromDexie } = await import("../dexie");
    conLibros();
    escrituraColgada = true;
    await expect(hydrateFromDexie()).resolves.toBeUndefined();
  });
});
