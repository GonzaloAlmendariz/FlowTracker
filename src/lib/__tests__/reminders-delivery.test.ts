/* La entrega de avisos en el navegador (E11a):
 * - abría una conexión nueva a IndexedDB en cada lectura y escritura y nunca
 *   la cerraba;
 * - esperaba `navigator.serviceWorker.ready` sin límite: sin service worker
 *   registrado, la promesa no se resuelve nunca y la agenda no terminaba de
 *   guardarse. */
import { describe, expect, it, vi } from "vitest";

let aperturas = 0;
const datos = new Map<string, unknown>();
const pedido = <T>(valor: T) => {
  const r: { result?: T; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } = {};
  queueMicrotask(() => { r.result = valor; r.onsuccess?.(); });
  return r;
};
const almacen = { get: (k: string) => pedido(datos.get(k)), put: (v: unknown, k: string) => { datos.set(k, v); return pedido(undefined); } };
const db = { transaction: () => ({ objectStore: () => almacen }), createObjectStore: () => almacen, close: () => {} };
vi.stubGlobal("indexedDB", { open: () => { aperturas += 1; return pedido(db); } });
class Almacen { [k: string]: unknown; getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; } setItem(k: string, v: string) { this[k] = String(v); } removeItem(k: string) { delete this[k]; } }
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("window", { Notification: {} });
vi.stubGlobal("Notification", { permission: "granted" });
// Un service worker que nunca queda listo.
vi.stubGlobal("navigator", { serviceWorker: { ready: new Promise(() => {}) } });

describe("entregar avisos", () => {
  it("guarda la agenda aunque no haya service worker, y reutiliza una sola conexión", async () => {
    const { syncReminders } = await import("../reminders");
    localStorage.setItem("flowtracker.device.reminders", "on");
    const aviso = { id: "a1", date: "2026-09-27", title: "Luz", body: "Hoy vence" } as never;

    const primera = syncReminders([aviso], "2026-09-27");
    const resultado = await Promise.race([primera.then(() => "terminó"), new Promise((r) => setTimeout(() => r("colgada"), 8_000))]);
    expect(resultado).toBe("terminó");
    expect(datos.get("agenda")).toEqual([aviso]);
    expect(datos.get("shown")).toEqual(["a1"]);

    await syncReminders([aviso], "2026-09-28");
    expect(aperturas).toBe(1);
  }, 15_000);
});
