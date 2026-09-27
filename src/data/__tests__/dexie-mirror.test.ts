/* El espejo en IndexedDB repone lo que falte en localStorage al arrancar: es
 * lo que salva el libro si el navegador vacía localStorage. Pero la sesión de
 * la cuenta y los códigos de un solo uso no son datos del libro: si el espejo
 * los guarda, cerrar sesión o canjear una invitación se deshacía en la
 * siguiente recarga, y el token quedaba en disco aunque se pidiera «no
 * recordar». */
import { beforeEach, describe, expect, it, vi } from "vitest";

const filas = new Map<string, { key: string; value?: string; deleted?: boolean }>();
vi.mock("dexie", () => {
  const tabla = {
    put: async (fila: { key: string }) => { filas.set(fila.key, fila as never); },
    delete: async (key: string) => { filas.delete(key); },
    bulkDelete: async (keys: string[]) => { keys.forEach((k) => filas.delete(k)); },
    toArray: async () => [...filas.values()]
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
  beforeEach(() => { filas.clear(); local.clear(); });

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
    expect(filas.has(SESION)).toBe(false);
  });
});
