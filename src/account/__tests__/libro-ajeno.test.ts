/* El libro de una persona no llega a la cuenta de la siguiente: tiene dueño
 * desde que se empieza a bajar, y borrado del aparato no vuelve del espejo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
}
const local = new Almacen();
vi.stubGlobal("localStorage", local);
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true, userAgent: "" });
vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("sin red"); }));

const filas = new Map<string, { key: string; value?: string; deleted?: boolean }>();
vi.mock("dexie", () => {
  const kv = {
    put: async (fila: { key: string }) => { filas.set(fila.key, fila); },
    delete: async (key: string) => { filas.delete(key); },
    clear: async () => { filas.clear(); },
    toArray: async () => [...filas.values()]
  };
  class Dexie { version() { return { stores: () => { (this as Record<string, unknown>).kv = kv; } }; } }
  return { default: Dexie };
});

describe("el libro de otra persona en este aparato", () => {
  beforeEach(() => { for (const k of Object.keys(local)) local.removeItem(k); filas.clear(); });

  it("tiene dueño aunque la primera sincronización se corte", async () => {
    const { account } = await import("../controller");
    const { esDeOtraCuenta } = await import("../localWipe");
    await account.adoptar({ token: "tok", email: "Rocco@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });
    expect(account.getSnapshot().phase).not.toBe("ready");
    expect(esDeOtraCuenta("ana@ejemplo.pe")).toBe(true);
    expect(esDeOtraCuenta("rocco@ejemplo.pe")).toBe(false);
  });

  it("borrado del aparato, el espejo no lo devuelve aunque su base siga ahí", async () => {
    const { borrarDatosLocales } = await import("../localWipe");
    const { CLAVE_ESPEJO_POR_VACIAR, hydrateFromDexie } = await import("../../data/dexie");
    const libro = "flowtracker.v3.profile.p1";
    local.setItem(libro, "{\"de\":\"Rocco\"}");
    await hydrateFromDexie();
    await vi.waitFor(() => expect(filas.has(libro)).toBe(true));

    await borrarDatosLocales();
    await hydrateFromDexie();
    expect(local.getItem(libro)).toBeNull();
    await vi.waitFor(() => expect(local.getItem(CLAVE_ESPEJO_POR_VACIAR)).toBeNull());
    expect(filas.size).toBe(0);

    // Desde aquí el espejo vuelve a servir: repone lo que se guarde después.
    local.setItem(libro, "{\"de\":\"Ana\"}");
    await hydrateFromDexie();
    await vi.waitFor(() => expect(filas.has(libro)).toBe(true));
    local.removeItem(libro);
    await hydrateFromDexie();
    expect(local.getItem(libro)).toContain("Ana");
  });
});
