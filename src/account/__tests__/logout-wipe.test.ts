/* Cerrar sesión borra lo de esa cuenta en este aparato (Gonzalo, 2026-09-27:
 * «estoy de acuerdo con tu propuesta de borrar al salir»). La nube es la
 * fuente: al volver a entrar se baja. Antes cerrar sesión dejaba el libro en
 * el aparato, legible por quien viniera después, y la siguiente cuenta que
 * entraba lo heredaba y lo SUBÍA como propio. */
import { beforeEach, describe, expect, it, vi } from "vitest";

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
vi.stubGlobal("window", globalThis);
const recargar = vi.fn();
vi.stubGlobal("location", { reload: recargar, origin: "https://flowtracker.example", protocol: "https:", hash: "" });

const subidas: unknown[] = [];
const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  const ruta = String(url);
  if (ruta.endsWith("/accounts/data") && (init?.method ?? "GET") === "GET") return respuesta({ registry: null, documents: [], houses: [] });
  if (ruta.endsWith("/accounts/data")) { subidas.push(JSON.parse(String(init?.body))); return respuesta({ saved: [] }); }
  if (ruta.endsWith("/accounts/logout")) return new Response(null, { status: 204 });
  return respuesta({ error: { message: "no" } }, 404);
}));

const clavesDelLibro = () => Object.keys(local).filter((k) => /^flowtracker\.v3\.(registry|profile\.)/.test(k));
const sesion = (email: string) => ({ token: "tok", email, expiresAt: Date.now() + 1e9, remember: true });

describe("cerrar sesión en este aparato", () => {
  beforeEach(() => { recargar.mockClear(); subidas.length = 0; vi.stubGlobal("navigator", { onLine: true }); });

  it("sube lo pendiente y después borra el libro del aparato", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    await account.adoptar(sesion("gonzalo@ejemplo.pe"));
    expect(clavesDelLibro().length).toBeGreaterThan(0);
    store.createProfile("Un perfil más", "personal");

    await account.logout();

    expect(subidas.length).toBeGreaterThan(0);
    expect(clavesDelLibro()).toEqual([]);
    expect(recargar).toHaveBeenCalled();
  });

  it("sin conexión no borra: avisa que hay cambios sin subir, salvo que se fuerce", async () => {
    const { account } = await import("../controller");
    await account.adoptar(sesion("gonzalo@ejemplo.pe"));
    localStorage.setItem("flowtracker.v3.profile.sin-subir", "{\"libro\":\"pendiente\"}");
    vi.stubGlobal("navigator", { onLine: false });

    await expect(account.logout()).rejects.toThrow(/sin subir/i);
    expect(clavesDelLibro().length).toBeGreaterThan(0);

    await account.logout({ force: true });
    expect(clavesDelLibro()).toEqual([]);
  });

  it("entrar con otra cuenta no hereda ni sube el libro de la anterior", async () => {
    const { account } = await import("../controller");
    await account.adoptar(sesion("gonzalo@ejemplo.pe"));
    // Quedó el libro de Gonzalo (por ejemplo, un borrado que no llegó a completarse).
    localStorage.setItem("flowtracker.v3.owner", "gonzalo@ejemplo.pe");
    localStorage.setItem("flowtracker.v3.profile.de-gonzalo", "{\"libro\":\"de Gonzalo\"}");
    subidas.length = 0;

    await account.adoptar(sesion("rocco@ejemplo.pe"), { borrarAjenos: true });

    expect(subidas).toEqual([]);
    expect(clavesDelLibro()).toEqual([]);
    expect(recargar).toHaveBeenCalled();
    expect(localStorage.getItem("flowtracker.v3.account")).toContain("rocco@ejemplo.pe");
  });

  it("si las bases del aparato no contestan, no se queda esperando", async () => {
    const { borrarDatosLocales } = await import("../localWipe");
    vi.stubGlobal("indexedDB", { deleteDatabase: () => ({}) });
    vi.useFakeTimers();
    try {
      const borrado = borrarDatosLocales();
      await vi.advanceTimersByTimeAsync(3_000);
      await expect(borrado).resolves.toBeUndefined();
    } finally { vi.useRealTimers(); vi.stubGlobal("indexedDB", undefined); }
  });
});
