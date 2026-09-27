/* Y9 · Con cuenta: si en el servidor hay un documento de un esquema más nuevo
 * (otro aparato ya actualizado), esta app vieja no puede fundirlo —lo dejaba
 * pasar en silencio— y luego SUBÍA su versión encima, pisando lo del aparato
 * nuevo. Ahora no sube nada y dice que hay que actualizar. */
import { describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true });

let enServidor: unknown[] = [];
const posts: unknown[] = [];
const respuesta = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  if (!String(url).endsWith("/accounts/data")) return new Response(null, { status: 204 });
  if ((init?.method ?? "GET") === "GET") return respuesta({ registry: null, houses: [], documents: enServidor });
  posts.push(JSON.parse(String(init?.body)));
  return respuesta({ saved: [], conflicts: [] });
}));

describe("un documento de un esquema más nuevo en la cuenta", () => {
  it("no se pisa: no se sube nada y se pide actualizar", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    const { SCHEMA_VERSION } = await import("../../data/model");
    const actual = store.getSnapshot().document;
    enServidor = [{ profileId: actual.profileId, revision: 7, updatedAt: actual.meta.updatedAt + 1000,
      document: { ...actual, meta: { ...actual.meta, updatedAt: actual.meta.updatedAt + 1000, schemaVersion: SCHEMA_VERSION + 1 } } }];

    await account.adoptar({ token: "t", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });
    await account.syncNow();

    expect(posts.filter((p) => ((p as { documents: unknown[] }).documents ?? []).length > 0)).toEqual([]);
    expect(account.getSnapshot().phase).toBe("error");
    expect(account.getSnapshot().message).toMatch(/versión más nueva de FlowTracker/);
  });
});
