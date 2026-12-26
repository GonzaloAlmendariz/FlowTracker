import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clavesLocales } from "../../account/localWipe";
import { enOtraVentana, guardarPendiente, leerPendiente, olvidarPendiente } from "../registroPendiente";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
}
beforeEach(() => { vi.stubGlobal("localStorage", new Almacen()); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const pan = { type: "expense" as const, description: "Pan", amount: "12.50" };

it("devuelve lo escrito a su perfil, durante un día", () => {
  guardarPendiente("ana", pan);
  expect(leerPendiente("ana")).toEqual(pan);
  expect(leerPendiente("casa")).toBeUndefined();
  vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
  expect(leerPendiente("ana")).toBeUndefined();
});

it("guardado o descartado, no vuelve", () => {
  guardarPendiente("ana", pan);
  olvidarPendiente();
  expect(leerPendiente("ana")).toBeUndefined();
});

it("cerrar sesión lo borra con lo demás", () => {
  guardarPendiente("ana", pan);
  expect(clavesLocales(localStorage)).toHaveLength(1);
});

it("algo ilegible no detiene la app", () => {
  for (const roto of ["{", "null", "[]", '{"profileId":"ana","at":"x"}', `{"profileId":"ana","at":${Date.now()}}`]) {
    localStorage.setItem("flowtracker.v3.registro-pendiente", roto);
    expect(leerPendiente("ana")).toBeUndefined();
  }
});

it("lo que se escribe en otra ventana no se abre aquí", async () => {
  vi.stubGlobal("navigator", { locks: { query: async () => ({ held: [{ name: "flowtracker-registro-pendiente" }] }) } });
  expect(await enOtraVentana()).toBe(true);
  vi.stubGlobal("navigator", {});
  expect(await enOtraVentana()).toBe(false);
});
